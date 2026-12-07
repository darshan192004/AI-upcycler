use crate::telemetry::{NodeEventData, TelemetryBus, TelemetryEvent};
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tracing::{info, warn};

/// Service type advertised by AI Upcycler worker nodes over mDNS-SD.
pub const SERVICE_TYPE: &str = "_aiupcycler-worker._tcp.local.";

/// Service type advertised by a master running the opt-in LAN API.
/// Paired phones browse this exact type; it is a cross-language contract.
pub const MASTER_SERVICE_TYPE: &str = "_aiupcycler-master._tcp.local.";

/// The `node_id` the master assigns to a worker advertising `instance_name`
/// over DNS-SD: the instance fullname, matching
/// [`DiscoveredNode::from_service_info`]'s choice of `info.get_fullname()`.
///
/// The Android worker composes the same string from its NSD-registered
/// instance name before enrolling, so `EnrolledWorkerSource` finds its
/// credentials under the id discovery produces (spec 2026-10-20, D-B6). The
/// exact format is pinned by golden on both sides — it is a cross-language
/// contract, not an implementation detail.
pub fn worker_node_id(instance_name: &str) -> String {
    format!("{instance_name}.{SERVICE_TYPE}")
}

const TXT_VERSION: &str = "version";
const TXT_NODE_ID: &str = "node_id";
const TXT_API_PORT: &str = "api_port";
const TXT_FINGERPRINT: &str = "fingerprint";

/// Public metadata published for a paired phone over mDNS-SD.
///
/// No token, credential, or secret belongs here: discovery happens before the
/// phone has proved it holds the bearer token minted at pairing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MasterServiceInfo {
    pub instance_name: String,
    pub node_id: String,
    pub fingerprint: String,
    pub port: u16,
}

impl MasterServiceInfo {
    /// TXT records in the order they are advertised.
    pub fn txt_records(&self) -> Vec<(String, String)> {
        vec![
            (TXT_VERSION.to_string(), "1".to_string()),
            (TXT_NODE_ID.to_string(), self.node_id.clone()),
            (TXT_API_PORT.to_string(), self.port.to_string()),
            (TXT_FINGERPRINT.to_string(), self.fingerprint.clone()),
        ]
    }

    /// Builds the mDNS-SD record advertised on a concrete LAN address.
    ///
    /// The caller must pass a resolved private IPv4, never `0.0.0.0` or a
    /// loopback address: advertising a wildcard would point phones at a
    /// machine that is not the master.
    pub fn service_info(&self, host: Ipv4Addr) -> ServiceInfo {
        assert!(
            host.is_private(),
            "master advert requires a concrete LAN IPv4"
        );
        let instance = dns_label(&self.instance_name);
        let hostname = format!("{instance}.local.");
        let records = self.txt_records();
        ServiceInfo::new(
            MASTER_SERVICE_TYPE,
            &instance,
            &hostname,
            IpAddr::V4(host),
            self.port,
            records.as_slice(),
        )
        .expect("master service info has valid labels")
    }
}

/// Keeps every character DNS-SD accepts in an instance label, so a host id
/// with spaces or dots can never produce a malformed fullname.
fn dns_label(value: &str) -> String {
    let mut label: String = value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' {
                ch
            } else {
                '-'
            }
        })
        .take(63)
        .collect();
    while label.starts_with('-') {
        label.remove(0);
    }
    while label.ends_with('-') {
        label.pop();
    }
    if label.is_empty() {
        "aiupcycler-master".to_string()
    } else {
        label
    }
}

/// First RFC1918 IPv4 in the supplied order. Loopback, link-local, wildcard,
/// and public addresses are never suitable for the LAN listener.
pub fn resolve_lan_bind_addr(candidates: &[Ipv4Addr]) -> Option<Ipv4Addr> {
    candidates.iter().copied().find(|addr| addr.is_private())
}

/// Enumerates the local interfaces and resolves a stable LAN bind address.
/// Sorted so a machine with several NICs always chooses the same one.
pub fn resolve_lan_bind_addr_from_interfaces() -> Option<Ipv4Addr> {
    let networks = sysinfo::Networks::new_with_refreshed_list().ok()?;
    let mut candidates: Vec<Ipv4Addr> = networks
        .values()
        .flat_map(|network| network.ip_networks())
        .filter_map(|network| match network.addr {
            IpAddr::V4(addr) => Some(addr),
            IpAddr::V6(_) => None,
        })
        .collect();
    candidates.sort_unstable();
    resolve_lan_bind_addr(&candidates)
}

/// Owns the mDNS responder. Dropping it shuts the daemon down, so the advert
/// lives exactly as long as the `serve_lan` future that created it.
pub struct MasterAdvertGuard {
    daemon: ServiceDaemon,
}

impl Drop for MasterAdvertGuard {
    fn drop(&mut self) {
        let _ = self.daemon.shutdown();
    }
}

/// Registers the master advert. Errors contain mDNS reason text only, never a
/// token or any other credential.
pub fn start_master_advert(
    info: &MasterServiceInfo,
    host: Ipv4Addr,
) -> Result<MasterAdvertGuard, String> {
    let guard = MasterAdvertGuard {
        daemon: ServiceDaemon::new()
            .map_err(|error| format!("failed to start mDNS daemon: {error}"))?,
    };
    guard
        .daemon
        .register(info.service_info(host))
        .map_err(|error| format!("failed to register {MASTER_SERVICE_TYPE}: {error}"))?;
    Ok(guard)
}

#[allow(dead_code)]
const TXT_PROTOCOL_VERSION: &str = "protocol_version";
const TXT_TOTAL_RAM_BYTES: &str = "total_ram_bytes";
const TXT_FREE_RAM_BYTES: &str = "free_ram_bytes";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredNode {
    pub node_id: String,
    pub device_name: String,
    pub ip_address: String,
    pub port: u16,
    pub total_ram_bytes: u64,
    pub free_ram_bytes: u64,
    pub connection_type: String, // "USB_ADB" or "WIFI_MDNS"
    pub latency_ms: f32,
    pub last_seen_epoch_ms: u64,
}

impl DiscoveredNode {
    /// Projects an mDNS resolved service record onto a cluster node.
    ///
    /// The instance fullname is used as the stable `node_id`; RAM figures are
    /// read from the TXT records published alongside the service (missing or
    /// malformed values degrade to `0`).
    pub fn from_service_info(info: &ServiceInfo) -> Option<Self> {
        let ip_address = preferred_ip(info)?;
        Some(Self {
            node_id: info.get_fullname().to_string(),
            device_name: info.get_hostname().trim_end_matches('.').to_string(),
            ip_address,
            port: info.get_port(),
            total_ram_bytes: txt_u64(info, TXT_TOTAL_RAM_BYTES),
            free_ram_bytes: txt_u64(info, TXT_FREE_RAM_BYTES),
            connection_type: "WIFI_MDNS".to_string(),
            latency_ms: 0.0,
            last_seen_epoch_ms: now_epoch_ms(),
        })
    }
}

#[derive(Clone, Default)]
pub struct NodeRegistry {
    nodes: Arc<Mutex<HashMap<String, DiscoveredNode>>>,
    /// `alias node_id -> canonical node_id` for one physical worker reachable
    /// under more than one id.
    ///
    /// A paired phone appears twice: its mDNS fullname over Wi-Fi and
    /// `adb:<serial>` over USB. Enrolment learns that those are the same
    /// device, and [`NodeRegistry::list_nodes`] collapses them. Without this
    /// the dashboard shows a phantom third card and the planner assigns layers
    /// to the same phone twice, double-counting its RAM.
    aliases: Arc<Mutex<HashMap<String, String>>>,
    /// Optional telemetry fan-out; `None` keeps the registry headless (pure
    /// state container). Attached via [`NodeRegistry::with_events`].
    events: Option<TelemetryBus>,
    /// Whether the mDNS browser daemon is currently running. Surfaced on the
    /// topology endpoint so the UI can say discovery is offline instead of
    /// silently showing an empty cluster.
    mdns_active: Arc<AtomicBool>,
}

impl NodeRegistry {
    pub fn new() -> Self {
        Self {
            nodes: Arc::new(Mutex::new(HashMap::new())),
            aliases: Arc::new(Mutex::new(HashMap::new())),
            events: None,
            mdns_active: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Creates a registry that publishes connect/disconnect events onto `bus`.
    pub fn with_events(bus: TelemetryBus) -> Self {
        Self {
            nodes: Arc::new(Mutex::new(HashMap::new())),
            aliases: Arc::new(Mutex::new(HashMap::new())),
            events: Some(bus),
            mdns_active: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Records that `alias` and `canonical` are the same physical worker.
    ///
    /// Learned at enrolment, which is the only place both ids are known at
    /// once. The mapping outlives a node leaving the registry: unplugging USB
    /// and plugging it back in must not resurrect the duplicate.
    pub fn link_alias(&self, alias: &str, canonical: &str) {
        if alias.is_empty() || canonical.is_empty() || alias == canonical {
            return;
        }
        self.aliases
            .lock()
            .unwrap()
            .insert(alias.to_string(), canonical.to_string());
    }

    /// The id this node is reported under: itself unless enrolment linked it to
    /// another.
    pub fn canonical_id(&self, node_id: &str) -> String {
        let aliases = self.aliases.lock().unwrap();
        resolve_alias(&aliases, node_id)
    }

    /// Every id known to belong to the same physical worker as `node_id`.
    ///
    /// Revocation uses this to remove credentials learned under an alias even
    /// when that alias later received a different token hash.
    pub fn aliases_for(&self, node_id: &str) -> Vec<String> {
        let aliases = self.aliases.lock().unwrap();
        let canonical = resolve_alias(&aliases, node_id);
        let mut ids = vec![canonical.clone()];
        for alias in aliases.keys() {
            if resolve_alias(&aliases, alias) == canonical {
                ids.push(alias.clone());
            }
        }
        ids.sort();
        ids.dedup();
        ids
    }

    /// Marks the mDNS browser as running (`true`) or stopped (`false`).
    pub fn set_mdns_active(&self, active: bool) {
        self.mdns_active.store(active, Ordering::Relaxed);
    }

    /// Whether the mDNS browser daemon is currently running.
    pub fn mdns_active(&self) -> bool {
        self.mdns_active.load(Ordering::Relaxed)
    }

    pub fn register_or_update(&self, node: DiscoveredNode) {
        {
            let mut map = self.nodes.lock().unwrap();
            info!(
                "mDNS Discovery: Registered node [{}] at {}:{}",
                node.device_name, node.ip_address, node.port
            );
            map.insert(node.node_id.clone(), node.clone());
        }
        self.publish_node_event(&node, true);
    }

    /// Inserts or replaces a node, publishing a connect event only when the
    /// node is new.
    ///
    /// The ADB poll refreshes a device's live capacity every few seconds; a
    /// "connected" event per cycle would make the dashboard refetch for no
    /// reason. The first sighting still announces the node.
    pub fn upsert(&self, node: DiscoveredNode) {
        let is_new = {
            let mut map = self.nodes.lock().unwrap();
            let is_new = !map.contains_key(&node.node_id);
            map.insert(node.node_id.clone(), node.clone());
            is_new
        };
        if is_new {
            self.publish_node_event(&node, true);
        }
    }

    /// Removes a node that has left the cluster (e.g. an mDNS `ServiceRemoved`
    /// event). Returns the removed entry if it was known.
    pub fn remove(&self, node_id: &str) -> Option<DiscoveredNode> {
        let removed = {
            let mut map = self.nodes.lock().unwrap();
            map.remove(node_id)
        };
        if let Some(node) = &removed {
            warn!(
                "mDNS Discovery: node [{}] at {}:{} left the cluster",
                node.device_name, node.ip_address, node.port
            );
            self.publish_node_event(node, false);
        }
        removed
    }

    /// Every known worker, with aliases of the same physical device collapsed.
    ///
    /// The single place that decides "how many workers are there": topology,
    /// the planner, the health poll and the dashboard all read this, so
    /// collapsing here keeps them consistent instead of each de-duplicating
    /// (or forgetting to) on its own.
    pub fn list_nodes(&self) -> Vec<DiscoveredNode> {
        let map = self.nodes.lock().unwrap();
        let aliases = self.aliases.lock().unwrap();

        let mut chosen: HashMap<String, &DiscoveredNode> = HashMap::new();
        for node in map.values() {
            let canonical = resolve_alias(&aliases, &node.node_id);
            match chosen.get(&canonical) {
                Some(current) if !preferred(node, current) => {}
                _ => {
                    chosen.insert(canonical, node);
                }
            }
        }
        chosen.into_values().cloned().collect()
    }

    pub fn get_node(&self, node_id: &str) -> Option<DiscoveredNode> {
        let map = self.nodes.lock().unwrap();
        map.get(node_id).cloned()
    }

    fn publish_node_event(&self, node: &DiscoveredNode, connected: bool) {
        let Some(bus) = &self.events else {
            return;
        };
        let data = NodeEventData {
            node_id: node.node_id.clone(),
            device_name: node.device_name.clone(),
            connection_type: node.connection_type.clone(),
            total_ram_bytes: node.total_ram_bytes,
            free_ram_bytes: node.free_ram_bytes,
        };
        let event = if connected {
            TelemetryEvent::node_connected(data)
        } else {
            TelemetryEvent::node_disconnected(data)
        };
        bus.publish(event);
    }
}

/// Follows an alias to the id its device is reported under.
///
/// Enrolment only ever creates one hop; the bounded walk keeps a hypothetical
/// alias-of-alias from looping forever.
fn resolve_alias(aliases: &HashMap<String, String>, node_id: &str) -> String {
    let mut current = node_id;
    for _ in 0..4 {
        match aliases.get(current) {
            Some(next) if next != current => current = next.as_str(),
            _ => break,
        }
    }
    current.to_string()
}

/// Which of two ids for the same device to report.
///
/// USB wins: the ADB forward is the transport pairing establishes, and it keeps
/// working when Wi-Fi drops off. Otherwise the freshest sighting wins, so a
/// stale entry cannot mask a live one.
fn preferred(candidate: &DiscoveredNode, current: &DiscoveredNode) -> bool {
    let usb = |node: &DiscoveredNode| node.connection_type == "USB_ADB";
    match (usb(candidate), usb(current)) {
        (true, false) => true,
        (false, true) => false,
        _ => candidate.last_seen_epoch_ms > current.last_seen_epoch_ms,
    }
}

/// Starts an mDNS browser that keeps `registry` in sync with the cluster.
///
/// The returned [`ServiceDaemon`] owns the background responder/querier; keep it
/// alive for as long as discovery should run and call [`ServiceDaemon::shutdown`]
/// to stop it.
pub fn spawn_mdns_browser(registry: Arc<NodeRegistry>) -> Result<ServiceDaemon, String> {
    let daemon = ServiceDaemon::new().map_err(|e| format!("failed to start mDNS daemon: {e}"))?;
    let receiver = daemon
        .browse(SERVICE_TYPE)
        .map_err(|e| format!("failed to browse {SERVICE_TYPE}: {e}"))?;

    registry.set_mdns_active(true);
    std::thread::spawn(move || {
        info!("mDNS Discovery: browsing for {SERVICE_TYPE}");
        while let Ok(event) = receiver.recv() {
            match event {
                ServiceEvent::ServiceResolved(info) => {
                    match DiscoveredNode::from_service_info(&info) {
                        Some(node) => registry.register_or_update(node),
                        None => warn!(
                            "mDNS Discovery: '{}' resolved without a usable address; ignoring",
                            info.get_fullname()
                        ),
                    }
                }
                ServiceEvent::ServiceRemoved(_service_type, fullname) => {
                    registry.remove(&fullname);
                }
                ServiceEvent::ServiceFound(_service_type, fullname) => {
                    info!("mDNS Discovery: found '{fullname}', resolving...");
                }
                ServiceEvent::SearchStarted(service_type) => {
                    info!("mDNS Discovery: search started for {service_type}");
                }
                ServiceEvent::SearchStopped(service_type) => {
                    info!("mDNS Discovery: search stopped for {service_type}");
                }
            }
        }
        registry.set_mdns_active(false);
        info!("mDNS Discovery: browser for {SERVICE_TYPE} stopped");
    });

    Ok(daemon)
}

fn preferred_ip(info: &ServiceInfo) -> Option<String> {
    let addresses = info.get_addresses();
    addresses
        .iter()
        .find(|addr| addr.is_ipv4())
        .or_else(|| addresses.iter().next())
        .map(|addr| addr.to_string())
}

fn txt_u64(info: &ServiceInfo, key: &str) -> u64 {
    info.get_property_val_str(key)
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(0)
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::IpAddr;

    fn sample_service_info() -> ServiceInfo {
        let mut properties = HashMap::new();
        properties.insert(TXT_PROTOCOL_VERSION.to_string(), "1".to_string());
        properties.insert(TXT_TOTAL_RAM_BYTES.to_string(), "8589934592".to_string());
        properties.insert(TXT_FREE_RAM_BYTES.to_string(), "4294967296".to_string());

        let ip: IpAddr = "192.168.1.50".parse().unwrap();
        ServiceInfo::new(
            SERVICE_TYPE,
            "worker-1",
            "worker-1.local.",
            ip,
            50052,
            properties,
        )
        .expect("valid service info")
    }

    #[test]
    fn builds_node_from_resolved_service_info() {
        let info = sample_service_info();

        let node = DiscoveredNode::from_service_info(&info).expect("node built");

        assert_eq!(node.ip_address, "192.168.1.50");
        assert_eq!(node.port, 50052);
        assert_eq!(node.total_ram_bytes, 8_589_934_592);
        assert_eq!(node.free_ram_bytes, 4_294_967_296);
        assert_eq!(node.connection_type, "WIFI_MDNS");
        assert!(node.device_name.starts_with("worker-1"));
    }

    #[test]
    fn worker_node_id_matches_the_discovered_id_format() {
        // Cross-language contract (spec 2026-10-20, D-B6): the string a
        // worker composes from its registered instance name must equal the
        // `node_id` the master's browser assigns — checked against the real
        // mdns-sd fullname, not a hand-copied constant.
        let info = sample_service_info();
        assert_eq!(worker_node_id("worker-1"), info.get_fullname());
        assert_eq!(
            worker_node_id("worker-1"),
            "worker-1._aiupcycler-worker._tcp.local."
        );
    }

    #[test]
    fn missing_txt_records_degrade_to_zero() {
        let ip: IpAddr = "10.0.0.9".parse().unwrap();
        let info = ServiceInfo::new(
            SERVICE_TYPE,
            "worker-2",
            "worker-2.local.",
            ip,
            50052,
            HashMap::<String, String>::new(),
        )
        .expect("valid service info");

        let node = DiscoveredNode::from_service_info(&info).expect("node built");
        assert_eq!(node.total_ram_bytes, 0);
        assert_eq!(node.free_ram_bytes, 0);
    }

    #[test]
    fn registry_tracks_mdns_browser_status() {
        let registry = NodeRegistry::new();
        assert!(!registry.mdns_active(), "no browser has been spawned");

        registry.set_mdns_active(true);
        assert!(registry.mdns_active());
        assert!(
            registry.clone().mdns_active(),
            "status is shared across clones"
        );

        registry.set_mdns_active(false);
        assert!(!registry.mdns_active());
    }

    #[test]
    fn registry_add_update_and_remove() {
        let registry = NodeRegistry::new();
        let info = sample_service_info();
        let node = DiscoveredNode::from_service_info(&info).expect("node built");
        let node_id = node.node_id.clone();

        registry.register_or_update(node.clone());
        assert_eq!(registry.list_nodes().len(), 1);
        assert_eq!(registry.get_node(&node_id).unwrap().port, 50052);

        let mut updated = node;
        updated.port = 60000;
        registry.register_or_update(updated);
        assert_eq!(registry.list_nodes().len(), 1, "update must not duplicate");
        assert_eq!(registry.get_node(&node_id).unwrap().port, 60000);

        assert!(registry.remove(&node_id).is_some());
        assert!(registry.get_node(&node_id).is_none());
        assert!(
            registry.remove(&node_id).is_none(),
            "second remove is a no-op"
        );
    }

    #[test]
    fn publishes_connect_and_disconnect_telemetry() {
        let bus = crate::telemetry::TelemetryBus::new(8);
        let mut rx = bus.subscribe();
        let registry = NodeRegistry::with_events(bus);

        let node = DiscoveredNode::from_service_info(&sample_service_info()).expect("node built");
        let node_id = node.node_id.clone();

        registry.register_or_update(node);
        assert!(matches!(
            rx.try_recv().expect("connect event"),
            crate::telemetry::TelemetryEvent::NodeConnected { .. }
        ));

        registry.remove(&node_id);
        assert!(matches!(
            rx.try_recv().expect("disconnect event"),
            crate::telemetry::TelemetryEvent::NodeDisconnected { .. }
        ));
    }

    #[test]
    fn upsert_announces_only_the_first_sighting() {
        let bus = crate::telemetry::TelemetryBus::new(8);
        let mut rx = bus.subscribe();
        let registry = NodeRegistry::with_events(bus);
        let mut node =
            DiscoveredNode::from_service_info(&sample_service_info()).expect("node built");

        registry.upsert(node.clone());
        assert!(matches!(
            rx.try_recv().expect("first sighting event"),
            crate::telemetry::TelemetryEvent::NodeConnected { .. }
        ));

        node.free_ram_bytes = 1;
        registry.upsert(node);
        assert!(
            rx.try_recv().is_err(),
            "a capacity refresh is not a new connection"
        );
        assert_eq!(
            registry
                .get_node("worker-1._aiupcycler-worker._tcp.local.")
                .unwrap()
                .free_ram_bytes,
            1
        );
    }

    #[test]
    fn registry_without_events_publishes_nothing() {
        let registry = NodeRegistry::new();
        let node = DiscoveredNode::from_service_info(&sample_service_info()).expect("node built");
        let node_id = node.node_id.clone();
        registry.register_or_update(node);
        registry.remove(&node_id);
    }

    fn sighting(node_id: &str, connection_type: &str, last_seen_epoch_ms: u64) -> DiscoveredNode {
        DiscoveredNode {
            node_id: node_id.to_string(),
            device_name: "Redmi Note 9 Pro Max".to_string(),
            ip_address: "192.168.1.13".to_string(),
            port: 50062,
            total_ram_bytes: 6_000_000_000,
            free_ram_bytes: 2_300_000_000,
            connection_type: connection_type.to_string(),
            latency_ms: 1.0,
            last_seen_epoch_ms,
        }
    }

    #[test]
    fn aliases_of_one_worker_are_reported_once() {
        let registry = NodeRegistry::new();
        let wifi = "Redmi._aiupcycler-worker._tcp.local.";
        registry.register_or_update(sighting(wifi, "WIFI_MDNS", 10));
        registry.register_or_update(sighting("adb:16284c49", "USB_ADB", 20));
        assert_eq!(
            registry.list_nodes().len(),
            2,
            "unlinked ids are still two sightings"
        );

        registry.link_alias("adb:16284c49", wifi);

        let nodes = registry.list_nodes();
        assert_eq!(nodes.len(), 1, "one phone must not be counted twice");
        assert_eq!(
            nodes[0].node_id, "adb:16284c49",
            "the USB sighting is the one reported, because the ADB forward survives Wi-Fi loss"
        );
        assert_eq!(registry.canonical_id("adb:16284c49"), wifi);
        assert_eq!(
            registry.canonical_id(wifi),
            wifi,
            "the canonical id resolves to itself"
        );
        let mut linked = vec![wifi.to_string(), "adb:16284c49".to_string()];
        linked.sort();
        assert_eq!(registry.aliases_for("adb:16284c49"), linked);
        assert_eq!(registry.aliases_for(wifi), linked);
    }

    #[test]
    fn an_alias_stays_linked_across_a_usb_replug() {
        let registry = NodeRegistry::new();
        let wifi = "Redmi._aiupcycler-worker._tcp.local.";
        registry.register_or_update(sighting(wifi, "WIFI_MDNS", 10));
        registry.link_alias("adb:16284c49", wifi);
        registry.register_or_update(sighting("adb:16284c49", "USB_ADB", 20));

        // USB unplugged: only the Wi-Fi sighting remains, still one device.
        registry.remove("adb:16284c49");
        assert_eq!(registry.list_nodes().len(), 1);
        assert_eq!(registry.list_nodes()[0].node_id, wifi);

        // Plugged back in: the link must survive, or the phantom card returns.
        registry.register_or_update(sighting("adb:16284c49", "USB_ADB", 30));
        let nodes = registry.list_nodes();
        assert_eq!(nodes.len(), 1, "a replug must not resurrect the duplicate");
        assert_eq!(nodes[0].node_id, "adb:16284c49");
    }

    #[test]
    fn usb_sighting_wins_over_a_fresher_wifi_one() {
        let registry = NodeRegistry::new();
        let wifi = "Redmi._aiupcycler-worker._tcp.local.";
        registry.register_or_update(sighting(wifi, "WIFI_MDNS", 50));
        registry.link_alias("adb:16284c49", wifi);
        registry.register_or_update(sighting("adb:16284c49", "USB_ADB", 10));

        // USB is preferred on transport, not recency, so a stale USB entry still
        // wins over a fresh Wi-Fi one - that is the transport we can dial.
        assert_eq!(registry.list_nodes()[0].node_id, "adb:16284c49");
    }
}
