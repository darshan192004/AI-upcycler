import { useState, type ReactElement, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  listDevices,
  type ClusterState,
  type DeviceRemovalCommand,
  type ModelCatalogState,
  type RuntimeController,
} from '@ai-upcycler/engine-client';
import {
  Button,
  DotMatrix,
  Meter,
  MetricRow,
  PacketMesh,
  SectionHeading,
  Surface,
  TensorLayerRack,
  TraceCanvas,
  V2Icon,
  V2Text,
  useFlash,
  v2Colors,
  v2Fonts,
  v2Motion,
  v2Radius,
  v2Space,
  withAlpha,
} from '@ai-upcycler/ui';
import ModelsScreen from '../screens/ModelsScreen';
import ImagesScreen from '../screens/ImagesScreen';
import MasterScreen from '../screens/MasterScreen';
import type { ImageSize } from '@ai-upcycler/ui';
import { formatBytes, formatRamLine, useLiveDeviceMetrics } from '../deviceMetrics';

export const DEMO_NOTE =
  'Host hardware (RAM/CPU) is live from this device where shown; engine-stream and hero throughput figures are illustrative design values, not measured.';

/* ------------------------------------------------------------ tensor */

const TOKEN_TRACE = [
  [8, 136],
  [64, 118],
  [120, 124],
  [176, 92],
  [232, 82],
  [288, 96],
  [344, 68],
  [400, 62],
  [456, 76],
  [512, 48],
  [568, 40],
  [624, 46],
  [680, 32],
  [712, 30],
] as const;

const PROMPT_TRACE = [
  [8, 152],
  [64, 148],
  [120, 150],
  [176, 144],
  [232, 142],
  [288, 143],
  [344, 138],
  [400, 135],
  [456, 138],
  [512, 132],
  [568, 130],
  [624, 131],
  [680, 126],
  [712, 125],
] as const;

function PulseFlash(): ReactElement {
  const flash = useFlash(520);
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.flash, { opacity: flash }]}
    />
  );
}

function LogLine({ prefix, tone, children }: { prefix: string; tone: string; children: ReactNode }): ReactElement {
  return (
    <View style={styles.logLine}>
      <V2Text variant="mono-sm" color={tone}>
        [{prefix}]
      </V2Text>
      <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant} style={styles.logText}>
        {children}
      </V2Text>
    </View>
  );
}

export interface TensorControlPanelProps {
  cluster: ClusterState;
  catalog: ModelCatalogState;
  roleLabel: string;
  oauthConnected?: boolean;
}

export function TensorControlPanel({
  cluster,
  catalog,
  roleLabel,
}: TensorControlPanelProps): ReactElement {
  const [pulseKey, setPulseKey] = useState(0);
  const metrics = useLiveDeviceMetrics();
  const devices = listDevices(cluster);
  const plan = catalog.activePlan;

  return (
    <ScrollView
      accessibilityLabel="Tensor Control"
      contentContainerStyle={styles.page}
      nestedScrollEnabled
    >
      <View style={styles.bento}>
        <View style={styles.bentoMain}>
          <Surface padded={false}>
            <View style={styles.heroHeader}>
              <View style={styles.heroText}>
                <View style={styles.inlineRow}>
                  <V2Text variant="mono-sm" color={v2Colors.primary}>
                    ACTIVE WEIGHTS
                  </V2Text>
                  <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                    · Meta-Llama-3.1-8B-Q4_K_M.gguf
                  </V2Text>
                </View>
                <View style={styles.heroNumbers}>
                  <V2Text variant="display-lg" style={styles.mono}>
                    42.8
                  </V2Text>
                  <V2Text variant="mono-md" color={v2Colors.primary}>
                    tok/s
                  </V2Text>
                  <V2Text variant="mono-sm" color={v2Colors.secondary}>
                    184.2 tok/s prompt eval
                  </V2Text>
                </View>
              </View>
              <Button
                icon={<V2Icon color={v2Colors.primary} name="speed" size={16} />}
                label="Pulse Test"
                onPress={(): void => setPulseKey((value) => value + 1)}
                variant="secondary"
              />
            </View>

            <View style={styles.scope}>
              <DotMatrix spacing={18} />
              {pulseKey > 0 && <PulseFlash key={pulseKey} />}
              <TraceCanvas
                cursorDotY={30}
                cursorX={712}
                drawDurationMs={v2Motion.oscilloscopeDraw}
                gridY={[45, 90, 135]}
                height={176}
                series={[
                  { points: TOKEN_TRACE, color: v2Colors.primary, width: 2.5 },
                  { points: PROMPT_TRACE, color: v2Colors.secondary, width: 1.75 },
                ]}
                viewHeight={180}
                viewWidth={720}
              />
              <View style={styles.scopeFooter}>
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  KV CACHE: 2.14 GB / 8192 CTX
                </V2Text>
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  LATENCY: 23.4 ms/tok
                </V2Text>
              </View>
            </View>
          </Surface>

          <Surface>
            <TensorLayerRack />
          </Surface>
        </View>

        <View style={styles.bentoRail}>
          <Surface>
            <V2Text variant="title-lg">Host Hardware</V2Text>
            <View style={styles.bars}>
              <View style={styles.barBlock}>
                <MetricRow
                  label="RAM MAPPED"
                  value={formatRamLine(metrics.availMemBytes, metrics.totalMemBytes)}
                />
                <Meter color={v2Colors.secondary} value={metrics.memUsedFraction ?? 0} />
              </View>
              <View style={styles.barBlock}>
                <MetricRow
                  label="CPU UTILIZATION"
                  value={metrics.cpuPercent !== null ? `${Math.round(metrics.cpuPercent)}%` : '—'}
                />
                <Meter value={metrics.cpuPercent !== null ? metrics.cpuPercent / 100 : 0} />
              </View>
            </View>
          </Surface>

          <Surface>
            <V2Text variant="title-lg">Cluster State</V2Text>
            <View style={styles.metrics}>
              <MetricRow label="ROLE" value={roleLabel} valueColor={v2Colors.primary} />
              <MetricRow label="DEVICES" value={String(devices.length)} />
              <MetricRow label="ACTIVE PLAN" value={plan?.modelId ?? 'none'} />
              <MetricRow
                label="WORKERS"
                value={String(devices.filter((device) => device.role === 'worker').length)}
              />
            </View>
          </Surface>

          <Surface padded={false}>
            <View style={styles.logHeader}>
              <V2Text variant="mono-sm">ENGINE STREAM</V2Text>
              <V2Text variant="mono-sm" color={v2Colors.success}>
                TAIL -F
              </V2Text>
            </View>
            <View style={styles.logBody}>
              <LogLine prefix="OK" tone={v2Colors.success}>
                slot 0 eval 318 tok @ 42.8/s
              </LogLine>
              <LogLine prefix="RPC" tone={v2Colors.secondary}>
                192.168.1.42 ping 4.2ms
              </LogLine>
              <LogLine prefix="THM" tone={v2Colors.warning}>
                OnePlus 9 @ 41.8°C nominal
              </LogLine>
              <LogLine prefix="API" tone={v2Colors.primary}>
                POST /v1/chat/completions 200
              </LogLine>
            </View>
          </Surface>

          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            {DEMO_NOTE}
          </V2Text>
        </View>
      </View>
    </ScrollView>
  );
}

/* --------------------------------------------------------- workbench */

function ThreadItem({ title, time, active }: { title: string; time: string; active?: boolean }): ReactElement {
  return (
    <View style={[styles.thread, active === true && styles.threadActive]}>
      <V2Text
        numberOfLines={1}
        variant="body-sm"
        color={active === true ? v2Colors.onSurface : v2Colors.onSurfaceVariant}
        style={styles.threadTitle}
      >
        {title}
      </V2Text>
      <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
        {time}
      </V2Text>
    </View>
  );
}

function ParameterBar({ label, value, ratio, color }: { label: string; value: string; ratio: number; color: string }): ReactElement {
  return (
    <View style={styles.barBlock}>
      <MetricRow label={label} value={value} />
      <Meter color={color} height={6} value={ratio} />
    </View>
  );
}

export interface WorkbenchPanelProps {
  children: ReactNode;
  onNewSession?: () => void;
}

export function WorkbenchPanel({ children, onNewSession }: WorkbenchPanelProps): ReactElement {
  return (
    <View accessibilityLabel="AI Workbench" style={styles.workbench}>
      <View style={styles.threadPane}>
        <Pressable
          accessibilityLabel="New session"
          accessibilityRole="button"
          onPress={onNewSession}
          style={({ pressed }) => [styles.newSession, pressed && styles.pressed]}
        >
          <V2Text variant="label-md" color={v2Colors.primary}>
            + New Session
          </V2Text>
        </Pressable>
        <ThreadItem active time="09:24" title="Tauri IPC Stream" />
        <ThreadItem time="07:12" title="RPC Layer Split" />
      </View>

      <View style={styles.streamPane}>
        <View style={styles.streamHeader}>
          <V2Text variant="mono-sm" color={v2Colors.secondary}>
            LLAMA-3.1-8B-Q4_K_M · HOST ENGINE
          </V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            43.1 tok/s · 184ms TTFT
          </V2Text>
        </View>
        <View style={styles.chatHost}>{children}</View>
      </View>

      <View style={styles.inspectorPane}>
        <V2Text variant="mono-md">INFERENCE INSPECTOR</V2Text>
        <Surface>
          <MetricRow label="CONTEXT FILL" value="1,420 / 8,192" valueColor={v2Colors.primary} />
          <Meter height={6} value={0.17} />
        </Surface>
        <ParameterBar
          color={v2Colors.primary}
          label="TEMPERATURE"
          ratio={0.2}
          value="0.20"
        />
        <ParameterBar
          color={v2Colors.secondary}
          label="MAX TOKENS"
          ratio={0.5}
          value="2048"
        />
        <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
          DISPLAY ONLY — parameters are not wired to the local engine.
        </V2Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------- topology */

function NodeCard({
  name,
  meta,
  tone = v2Colors.outline,
  empty = false,
}: {
  name: string;
  meta: string;
  tone?: string;
  empty?: boolean;
}): ReactElement {
  return (
    <View
      style={[
        styles.nodeCard,
        { borderColor: empty ? v2Colors.outlineVariant : withAlpha(tone, 0.5) },
      ]}
    >
      <View style={styles.nodeText}>
        <V2Text variant="title-md">{name}</V2Text>
        <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
          {meta}
        </V2Text>
      </View>
      <View style={[styles.nodeDot, { backgroundColor: empty ? v2Colors.outline : tone }]} />
    </View>
  );
}

export interface TopologyPanelProps {
  cluster: ClusterState;
  onStateChange: (state: ClusterState) => void;
  runtime: RuntimeController;
  masterEndpoint: string;
  onRemoval?: (command: DeviceRemovalCommand) => void;
}

export function TopologyPanel({
  cluster,
  onStateChange,
  runtime,
  masterEndpoint,
  onRemoval,
}: TopologyPanelProps): ReactElement {
  const [pairingOpen, setPairingOpen] = useState(false);
  const metrics = useLiveDeviceMetrics();
  const devices = listDevices(cluster);
  const workers = devices.filter((device) => device.role === 'worker');

  return (
    <ScrollView accessibilityLabel="Cluster Topology" contentContainerStyle={styles.page}>
      <Surface padded={false}>
        <View style={styles.meshHeader}>
          <View style={styles.meshTitle}>
            <V2Text variant="headline-md">Local LAN RPC Mesh</V2Text>
            <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
              Real-time orthogonal tensor routing across Desktop Host &amp; Android ARM64
              workers
            </V2Text>
          </View>
          <Button
            icon={<V2Icon color={v2Colors.onPrimary} name="qr" size={16} />}
            label={pairingOpen ? 'Hide Pairing' : 'Pair Worker'}
            onPress={(): void => setPairingOpen((open) => !open)}
          />
        </View>

        <View style={styles.meshCanvas}>
          <DotMatrix spacing={18} />
          <View style={styles.meshRow}>
            <View style={styles.coordinator}>
              <View style={styles.inlineBetween}>
                <V2Text variant="mono-sm" color={v2Colors.primary}>
                  COORDINATOR
                </V2Text>
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  {masterEndpoint}
                </V2Text>
              </View>
              <V2Text variant="title-lg">Desktop Host (x86_64)</V2Text>
              <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                {`L00–L15 · Vulkan · ${formatBytes(metrics.totalMemBytes)} RAM`}
              </V2Text>
            </View>

            <View style={styles.meshTrace}>
              <PacketMesh height={120} />
            </View>

            <View style={styles.nodeList}>
              {workers.length > 0 ? (
                workers.slice(0, 2).map((worker, index) => (
                  <NodeCard
                    key={worker.deviceId}
                    meta={`${worker.deviceId} · ${worker.bandwidthMbps} Mbps`}
                    name={worker.name}
                    tone={index === 0 ? v2Colors.secondary : v2Colors.warning}
                  />
                ))
              ) : (
                <>
                  <NodeCard empty meta="No worker connected" name="Awaiting Android node" />
                  <NodeCard empty meta="Use Pair Worker to add one" name="Second slot open" />
                </>
              )}
            </View>
          </View>
        </View>
      </Surface>

      {pairingOpen && (
        <Surface accessibilityLabel="Pair worker panel">
          <MasterScreen
            embedded
            masterEndpoint={masterEndpoint}
            onRemoval={onRemoval}
            onStateChange={onStateChange}
            runtime={runtime}
            state={cluster}
          />
        </Surface>
      )}
    </ScrollView>
  );
}

/* --------------------------------------------------- models / images */

export interface ModelsImagesPanelProps {
  catalog: ModelCatalogState;
  cluster: ClusterState;
  masterDeviceId: string;
  onCatalogChange: (state: ModelCatalogState) => void;
  onCommands?: (commands: never) => Promise<void>;
  generateImage: (request: { prompt: string; size: ImageSize }) => Promise<unknown>;
  hasKey: boolean;
  testMode?: boolean;
}

export function ModelsImagesPanel({
  catalog,
  cluster,
  masterDeviceId,
  onCatalogChange,
  generateImage,
  hasKey,
  testMode = false,
}: ModelsImagesPanelProps): ReactElement {
  const [tab, setTab] = useState<'models' | 'images'>('models');

  return (
    <View accessibilityLabel="GGUF Models" style={styles.modelsPage}>
      <View style={styles.modelsHeader}>
        <SectionHeading
          subtitle={
            tab === 'models'
              ? 'Plan a layer split and dispatch it to paired workers.'
              : 'Generate a cloud image from a stored provider key.'
          }
          title={tab === 'models' ? 'GGUF Models' : 'Cloud Images'}
        />
        <View style={styles.segment}>
          {(['models', 'images'] as const).map((option) => {
            const selected = option === tab;
            return (
              <Pressable
                accessibilityLabel={`${option} tab`}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                key={option}
                onPress={(): void => setTab(option)}
                style={[styles.segmentItem, selected && styles.segmentItemActive]}
              >
                <V2Text
                  variant="label-md"
                  color={selected ? v2Colors.primary : v2Colors.onSurfaceVariant}
                >
                  {option.toUpperCase()}
                </V2Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.modelsBody}>
        {tab === 'models' ? (
          <ModelsScreen
            catalog={catalog}
            cluster={cluster}
            masterDeviceId={masterDeviceId}
            onCatalogChange={onCatalogChange}
          />
        ) : (
          <ImagesScreen generate={generateImage} hasKey={hasKey} testMode={testMode} />
        )}
      </View>
    </View>
  );
}

/* -------------------------------------------------------- loopback API */

export interface LoopbackApiPanelProps {
  endpoint: string;
  roleLabel: string;
  children?: ReactNode;
}

const API_ROUTES: readonly { method: string; path: string }[] = [
  { method: 'GET', path: '/health' },
  { method: 'GET', path: '/v1/models' },
  { method: 'POST', path: '/v1/chat/completions' },
];

export function LoopbackApiPanel({ endpoint, roleLabel, children }: LoopbackApiPanelProps): ReactElement {
  return (
    <View accessibilityLabel="Loopback API" style={styles.modelsPage}>
      <SectionHeading
        subtitle="Loopback-only endpoints served by the local engine runtime."
        title="Loopback API"
      />
      <Surface>
        <View style={styles.apiHeader}>
          <V2Text variant="mono-sm" color={v2Colors.primary}>
            BASE URL
          </V2Text>
          <V2Text selectable variant="mono-md">
            {endpoint}
          </V2Text>
        </View>
        <View style={styles.metrics}>
          {API_ROUTES.map((route) => (
            <MetricRow
              key={route.path}
              label={`${route.method} ${route.path}`}
              value={roleLabel === 'MASTER' ? 'local' : 'worker'}
            />
          ))}
        </View>
      </Surface>
      {children !== undefined && <View style={styles.modelsBody}>{children}</View>}
    </View>
  );
}

/* ------------------------------------------------------------ settings */

export interface SettingsPanelProps {
  roleLabel: string;
  onCycleRole: () => void;
  deviceId: string;
  platform: string;
  deviceCount: number;
  children?: ReactNode;
}

const ROLE_HELP: Record<string, string> = {
  OFF: 'No cluster role. Pairing and generation are idle.',
  MASTER: 'This device coordinates the cluster, serves loopback inference and pairs workers.',
  WORKER: 'This device joins a master and executes an assigned layer range.',
};

export function SettingsPanel({
  roleLabel,
  onCycleRole,
  deviceId,
  platform,
  deviceCount,
  children,
}: SettingsPanelProps): ReactElement {
  return (
    <ScrollView accessibilityLabel="Settings" contentContainerStyle={styles.page}>
      <Surface>
        <View style={styles.inlineBetween}>
          <V2Text variant="headline-md">Device Role</V2Text>
          <Button label="Change role" onPress={onCycleRole} variant="secondary" />
        </View>
        <View style={styles.metrics}>
          <MetricRow label="CURRENT ROLE" value={roleLabel} valueColor={v2Colors.primary} />
          <MetricRow label="PLATFORM" value={platform} />
          <MetricRow label="DEVICE ID" value={deviceId} />
          <MetricRow label="CLUSTER DEVICES" value={String(deviceCount)} />
        </View>
        <V2Text variant="body-md" color={v2Colors.onSurfaceVariant}>
          {ROLE_HELP[roleLabel] ?? ROLE_HELP.OFF}
        </V2Text>
      </Surface>

      <Surface>
        <V2Text variant="headline-md">Local runtime</V2Text>
        <V2Text variant="body-md" color={v2Colors.onSurfaceVariant}>
          Chat streams from the local llama-server (127.0.0.1:18080). Images still use a
          labelled 1x1 placeholder and secrets stay in an in-memory store. No provider key
          is persisted.
        </V2Text>
      </Surface>

      {children}
    </ScrollView>
  );
}

/* -------------------------------------------------------------- styles */

const styles = StyleSheet.create({
  apiHeader: {
    gap: v2Space.sm,
  },
  barBlock: {
    gap: v2Space.xs,
  },
  bars: {
    gap: v2Space.lg,
    marginTop: v2Space.md,
  },
  bento: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.lg,
  },
  bentoMain: {
    flexBasis: 640,
    flexGrow: 8,
    gap: v2Space.lg,
    minWidth: 0,
  },
  bentoRail: {
    flexBasis: 300,
    flexGrow: 4,
    gap: v2Space.lg,
    minWidth: 0,
  },
  chatHost: {
    flex: 1,
    minHeight: 0,
  },
  coordinator: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: withAlpha(v2Colors.primary, 0.6),
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexBasis: 300,
    flexGrow: 4,
    gap: v2Space.sm,
    padding: v2Space.lg,
  },
  flash: {
    backgroundColor: withAlpha(v2Colors.primary, 0.14),
  },
  heroHeader: {
    alignItems: 'flex-start',
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
    justifyContent: 'space-between',
    paddingHorizontal: v2Space.xl,
    paddingVertical: v2Space.lg,
  },
  heroNumbers: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
  },
  heroText: {
    gap: v2Space.xs,
  },
  inlineBetween: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
    justifyContent: 'space-between',
  },
  inlineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
  },
  inspectorPane: {
    backgroundColor: v2Colors.surfaceSidebar,
    borderLeftColor: v2Colors.outlineVariant,
    borderLeftWidth: 1,
    gap: v2Space.lg,
    padding: v2Space.lg,
    width: 300,
  },
  logBody: {
    gap: v2Space.sm,
    padding: v2Space.lg,
  },
  logHeader: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceCard,
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: v2Space.lg,
    paddingVertical: v2Space.md,
  },
  logLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
  },
  logText: {
    flexShrink: 1,
  },
  meshCanvas: {
    backgroundColor: v2Colors.surfaceSidebar,
    padding: v2Space.xl,
  },
  meshHeader: {
    alignItems: 'flex-start',
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
    justifyContent: 'space-between',
    paddingHorizontal: v2Space.xl,
    paddingVertical: v2Space.lg,
  },
  meshRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.lg,
  },
  meshTitle: {
    flexShrink: 1,
    gap: v2Space.xs,
  },
  meshTrace: {
    flexBasis: 200,
    flexGrow: 2,
    minWidth: 180,
  },
  metrics: {
    gap: v2Space.sm,
    marginTop: v2Space.md,
  },
  modelsBody: {
    flex: 1,
    minHeight: 0,
  },
  modelsHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
    justifyContent: 'space-between',
  },
  modelsPage: {
    flex: 1,
    gap: v2Space.lg,
    padding: v2Space.xl,
  },
  mono: {
    fontFamily: v2Fonts.mono,
  },
  newSession: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: withAlpha(v2Colors.primary, 0.4),
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 32,
    paddingHorizontal: v2Space.sm,
  },
  nodeCard: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceCard,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: v2Space.md,
    justifyContent: 'space-between',
    padding: v2Space.lg,
  },
  nodeDot: {
    borderRadius: v2Radius.full,
    height: 10,
    width: 10,
  },
  nodeList: {
    flexBasis: 340,
    flexGrow: 5,
    gap: v2Space.md,
    minWidth: 280,
  },
  nodeText: {
    flexShrink: 1,
    gap: 2,
  },
  page: {
    gap: v2Space.lg,
    padding: v2Space.xl,
  },
  pressed: {
    opacity: 0.8,
  },
  scope: {
    backgroundColor: v2Colors.surfaceSidebar,
    padding: v2Space.lg,
  },
  scopeFooter: {
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
    justifyContent: 'space-between',
    paddingTop: v2Space.sm,
  },
  segment: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 2,
    padding: 2,
  },
  segmentItem: {
    alignItems: 'center',
    borderRadius: v2Radius.sm,
    justifyContent: 'center',
    minHeight: 30,
    paddingHorizontal: v2Space.md,
  },
  segmentItemActive: {
    backgroundColor: v2Colors.surfaceElevated,
  },
  streamHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
    justifyContent: 'space-between',
    paddingBottom: v2Space.sm,
  },
  streamPane: {
    flex: 1,
    gap: v2Space.sm,
    minWidth: 0,
    padding: v2Space.xl,
  },
  thread: {
    borderRadius: v2Radius.base,
    gap: 2,
    paddingHorizontal: v2Space.sm,
    paddingVertical: v2Space.sm,
  },
  threadActive: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderWidth: 1,
  },
  threadPane: {
    backgroundColor: v2Colors.surfaceSidebar,
    borderRightColor: v2Colors.outlineVariant,
    borderRightWidth: 1,
    gap: v2Space.md,
    padding: v2Space.md,
    width: 220,
  },
  threadTitle: {
    fontWeight: '500',
  },
  workbench: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
});
