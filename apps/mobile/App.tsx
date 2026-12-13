import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  createClusterState,
  createFetchJoinTransport,
  createLanJoinHandler,
  createLiveMasterJoinEndpoint,
  listDevices,
  setNativeRandomHexProvider,
  type ClusterState,
  type ModelCatalogState,
} from '@ai-upcycler/engine-client';
import {
  LanListenerError,
  MobileShell,
  startLanListener,
  V2Text,
  v2Colors,
  v2Space,
  type LanListener,
  type MobileTab,
} from '@ai-upcycler/ui';
import {
  LOCAL_MASTER_DEVICE_ID,

  LOCAL_REQUEST_ID,
  createLlmChatChunks,
  createLocalImageGenerator,
  createLocalRuntimeController,
} from './src/localAdapters';
import ChatScreen from './src/screens/ChatScreen';
import MasterScreen from './src/screens/MasterScreen';
import PairingScreen from './src/screens/PairingScreen';
import {
  MobileSettingsPanel,
  ModelsImagesPanel,
  TelemetryPanel,
  WorkerPanel,
} from './src/v2/panels';
import { createInMemorySecureStore } from './src/worker/credentialStorage';
import { lanJoinNativeModule, useLiveDeviceMetrics } from './src/deviceMetrics';
import { createFallbackImageGenerator, createRemoteImageGenerator } from './src/imageTransport';

// Pairing tokens need cryptographically secure randomness. Hermes here has
// no WebCrypto, so prefer the Android SecureRandom-backed native method when
// the bridge (LanJoin, added with the metrics methods) provides it.
const lanNative = lanJoinNativeModule();
if (typeof lanNative?.randomHex === 'function') {
  setNativeRandomHexProvider((byteCount) => lanNative.randomHex!(byteCount));
}

type Role = 'off' | 'master' | 'worker';

type LanState =
  | { status: 'starting' }
  | { status: 'ready'; endpoint: string }
  | { status: 'unavailable'; message: string };

const ROLES: Role[] = ['off', 'master', 'worker'];

const ROLE_LABELS: Record<Role, string> = {
  off: 'OFF',
  master: 'MASTER',
  worker: 'WORKER',
};

const DEVICE_LABEL = `${Platform.OS.toUpperCase()} · RPC`;

export default function App() {
  const [role, setRole] = useState<Role>('off');
  const [tab, setTab] = useState<MobileTab>('worker');
  const [cluster, setCluster] = useState<ClusterState>(createClusterState);
  const [catalog, setCatalog] = useState<ModelCatalogState>(() => ({
    models: [],
    activePlan: null,
  }));
  const [lanState, setLanState] = useState<LanState>({ status: 'starting' });

  const clusterRef = useRef<ClusterState>(cluster);
  const setClusterState = useCallback((next: ClusterState): void => {
    clusterRef.current = next;
    setCluster(next);
  }, []);
  const joinHandler = useMemo(
    () =>
      createLanJoinHandler(
        createLiveMasterJoinEndpoint({
          getState: (): ClusterState => clusterRef.current,
          commitState: setClusterState,
        }),
      ),
    [setClusterState],
  );

  useEffect(() => {
    if (role !== 'master') return;
    let cancelled = false;
    let started: LanListener | null = null;
    setLanState({ status: 'starting' });
    void (async (): Promise<void> => {
      try {
        const listener = await startLanListener(joinHandler);
        if (cancelled) {
          await listener.stop();
          return;
        }
        started = listener;
        setLanState({
          status: 'ready',
          endpoint: `http://${listener.status.address}:${listener.status.port}`,
        });
      } catch (error) {
        if (cancelled) return;
        setLanState({
          status: 'unavailable',
          message:
            error instanceof LanListenerError
              ? error.message
              : 'The LAN join listener is unavailable.',
        });
      }
    })();
    return () => {
      cancelled = true;
      void started?.stop();
    };
  }, [joinHandler, role]);

  const runtime = useMemo(createLocalRuntimeController, []);
  const transport = useMemo(createFetchJoinTransport, []);
  const secureStore = useMemo(createInMemorySecureStore, []);
  const generateImage = useMemo(
    () =>
      createFallbackImageGenerator(createRemoteImageGenerator(), createLocalImageGenerator()),
    [],
  );
  // Real device info for pairing heartbeats, from the native metrics bridge
  // (falls back to 0/unknown until the first sample — never fabricated numbers).
  const liveMetrics = useLiveDeviceMetrics();
  const workerDevice = useMemo(
    () => ({
      deviceId: 'local-phone',
      name: `${Platform.OS} worker`,
      ramBytes: liveMetrics.totalMemBytes ?? liveMetrics.availMemBytes ?? 0,
      bandwidthMbps: liveMetrics.rxMbps !== null ? Math.round(liveMetrics.rxMbps * 10) / 10 : 0,
    }),
    [liveMetrics.totalMemBytes, liveMetrics.availMemBytes, liveMetrics.rxMbps],
  );
  const chunksFor = useCallback(
    (prompt: string) => createLlmChatChunks(prompt, LOCAL_REQUEST_ID),
    [],
  );

  const advanceRole = useCallback(() => {
    setRole((current) => ROLES[(ROLES.indexOf(current) + 1) % ROLES.length] ?? 'off');
  }, []);

  const roleLabel = ROLE_LABELS[role];
  const coordinatorEndpoint =
    lanState.status === 'ready' ? lanState.endpoint : 'No coordinator paired';
  const workerAssignment = ((): { startLayer: number; endLayer: number; totalLayers: number } | null => {
    const plan = catalog.activePlan;
    const found = plan?.assignments.find((assignment) => assignment.deviceId === workerDevice.deviceId);
    return found && plan
      ? { startLayer: found.startLayer, endLayer: found.endLayer, totalLayers: plan.totalLayers }
      : null;
  })();

  const headerStatus =
    role === 'master'
      ? lanState.status === 'ready'
        ? 'LAN READY'
        : lanState.status === 'starting'
          ? 'LAN STARTING'
          : 'LAN OFF'
      : role === 'worker'
        ? 'WORKER'
        : 'IDLE';

  const renderTab = (): ReactElement => {
    switch (tab) {
      case 'worker':
        return (
          <WorkerPanel
            active={role === 'worker'}
            assignment={workerAssignment}
            deviceName={workerDevice.name}
            onStop={(): void => setRole('off')}
            roleLabel={roleLabel}
          />
        );
      case 'models':
        return (
          <ModelsImagesPanel
            catalog={catalog}
            cluster={cluster}
            generateImage={generateImage}
            hasKey={false}
            masterDeviceId={LOCAL_MASTER_DEVICE_ID}
            onCatalogChange={setCatalog}
            testMode
          />
        );
      case 'telemetry':
        return (
          <TelemetryPanel
            chat={
              <ChatScreen
                chunksFor={chunksFor}
                plan={catalog.activePlan}
                requestId={LOCAL_REQUEST_ID}
              />
            }
            coordinatorEndpoint={coordinatorEndpoint}
          />
        );
      case 'settings':
        return (
          <MobileSettingsPanel
            deviceCount={listDevices(cluster).length}
            deviceId={workerDevice.deviceId}
            onCycleRole={advanceRole}
            platform={Platform.OS}
            roleLabel={roleLabel}
          >
            {role === 'master' && lanState.status === 'ready' && (
              <View style={styles.pairing}>
                <V2Text variant="title-lg">Pair a worker</V2Text>
                <MasterScreen
                  embedded
                  masterEndpoint={lanState.endpoint}
                  onStateChange={setClusterState}
                  runtime={runtime}
                  state={cluster}
                />
              </View>
            )}
            {role === 'master' && lanState.status !== 'ready' && (
              <V2Text accessibilityRole="alert" variant="body-sm" color={v2Colors.warning}>
                {lanState.status === 'starting'
                  ? 'Starting the LAN join listener…'
                  : lanState.message}
              </V2Text>
            )}
            {role === 'worker' && (
              <View style={styles.pairing}>
                <V2Text variant="title-lg">Join a cluster</V2Text>
                <PairingScreen
                  device={workerDevice}
                  secureStore={secureStore}
                  transport={transport}
                />
              </View>
            )}
            {role === 'off' && (
              <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
                Choose MASTER or WORKER to enable pairing.
              </V2Text>
            )}
          </MobileSettingsPanel>
        );
      default:
        return <View />;
    }
  };

  return (
    <MobileShell
      active={tab}
      headerLabel={DEVICE_LABEL}
      headerStatus={headerStatus}
      onSelect={setTab}
    >
      {renderTab()}
    </MobileShell>
  );
}

const styles = StyleSheet.create({
  pairing: {
    gap: v2Space.md,
  },
});
