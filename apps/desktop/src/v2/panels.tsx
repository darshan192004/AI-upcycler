import { useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import {
  listDevices,
  type ClusterState,
  type DeviceRemovalCommand,
  type LoadLayerCommand,
  type ModelCatalogState,
  type RuntimeController,
  type UnloadLayerCommand,
} from '@ai-upcycler/engine-client';
import {
  Button,
  DotMatrix,
  Meter,
  MetricRow,
  PacketMesh,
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
import { LOCAL_LLM_ENDPOINT, type LlmPerfStats } from '../localAdapters';
import {
  filterEvents,
  formatDiagnostics,
  formatTimestamp,
  type EventLogEntry,
  type LogFilter,
  type LogLevel,
} from '../eventLog';
import ModelsScreen from '../screens/ModelsScreen';
import ImagesScreen from '../screens/ImagesScreen';
import MasterScreen from '../screens/MasterScreen';
import type { ImageSize } from '@ai-upcycler/ui';
import { formatBytes, formatRamLine, lanJoinNativeModule, useLiveDeviceMetrics } from '../deviceMetrics';

/** Clipboard write via the LanJoin native bridge; best-effort when absent (Jest). */
function copyText(text: string): void {
  const native = lanJoinNativeModule();
  void native?.setClipboardText?.(text).catch(() => undefined);
}

export const DEMO_NOTE =
  'Host hardware, traces and engine stream are live from this device; hero throughput shows your last measured chat reply.';

/* ------------------------------------------------------------ tensor */

function engineTone(level: LogLevel): string {
  switch (level) {
    case 'SYNC':
      return v2Colors.secondary;
    case 'WARN':
      return v2Colors.warning;
    case 'ERROR':
      return v2Colors.error;
    default:
      return v2Colors.success;
  }
}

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
  perf?: LlmPerfStats | null;
  events?: readonly EventLogEntry[];
  masterDeviceId?: string;
}

export function TensorControlPanel({
  catalog,
  events = [],
  masterDeviceId,
  perf = null,
}: TensorControlPanelProps): ReactElement {
  const [pulseKey, setPulseKey] = useState(0);
  const metrics = useLiveDeviceMetrics();
  const cpuHistory = useRef<number[]>([]);
  const memHistory = useRef<number[]>([]);
  const [, setTraceTick] = useState(0);

  useEffect(() => {
    if (metrics.cpuPercent !== null) {
      cpuHistory.current = [...cpuHistory.current.slice(-47), metrics.cpuPercent];
    }
    if (metrics.memUsedFraction !== null) {
      memHistory.current = [...memHistory.current.slice(-47), metrics.memUsedFraction * 100];
    }
    setTraceTick((tick) => tick + 1);
  }, [metrics.updatedAt]);

  const toTracePoints = (history: readonly number[]) =>
    history.length >= 2
      ? history.map(
          (value, index) =>
            [index * (720 / 47), 165 - (Math.min(100, Math.max(0, value)) / 100) * 140] as const,
        )
      : ([[0, 165], [720, 165]] as const);
  const predictedPerSecond = perf?.predictedPerSecond ?? null;
  const promptPerSecond = perf?.promptPerSecond ?? null;
  const msPerToken =
    perf?.msPerToken ?? (predictedPerSecond !== null && predictedPerSecond > 0 ? 1000 / predictedPerSecond : null);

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
                  <V2Icon color={v2Colors.onSurfaceVariant} name="box" size={11} />
                  <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                    qwen2.5-0.5b-instruct-q4_k_m.gguf
                  </V2Text>
                </View>
                <View style={styles.heroNumbers}>
                  <V2Text variant="display-lg" style={styles.mono}>
                    {predictedPerSecond !== null ? predictedPerSecond.toFixed(1) : '—'}
                  </V2Text>
                  <V2Text variant="mono-md" color={v2Colors.primary}>
                    tok/s
                  </V2Text>
                  <V2Text variant="mono-sm" color={v2Colors.secondary}>
                    {promptPerSecond !== null
                      ? `${promptPerSecond.toFixed(1)} tok/s prompt eval`
                      : 'prompt eval —'}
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
                drawDurationMs={v2Motion.oscilloscopeDraw}
                gridY={[45, 90, 135]}
                height={176}
                series={[
                  { points: toTracePoints(cpuHistory.current), color: v2Colors.primary, width: 2.5 },
                  { points: toTracePoints(memHistory.current), color: v2Colors.secondary, width: 1.75 },
                ]}
                viewHeight={180}
                viewWidth={720}
              />
              <View style={styles.scopeFooter}>
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  CONTEXT: 4096 TOKENS
                </V2Text>
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  LATENCY: {msPerToken !== null ? `${msPerToken.toFixed(1)} ms/tok` : '—'}
                </V2Text>
              </View>
            </View>
          </Surface>

          <Surface>
            <TensorLayerRack plan={catalog.activePlan} masterDeviceId={masterDeviceId} />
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

          <Surface padded={false}>
            <View style={styles.logHeader}>
              <V2Text variant="mono-sm">ENGINE STREAM</V2Text>
              <V2Text variant="mono-sm" color={v2Colors.success}>
                TAIL -F
              </V2Text>
            </View>
            <View style={styles.logBody}>
              {events.length === 0 ? (
                <LogLine prefix="INFO" tone={v2Colors.onSurfaceVariant}>
                  No engine events yet — actions will stream here.
                </LogLine>
              ) : (
                events
                  .slice(-4)
                  .map((entry) => (
                    <LogLine key={entry.id} prefix={entry.level} tone={engineTone(entry.level)}>
                      {entry.detail}
                    </LogLine>
                  ))
              )}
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
  const clamped = Math.min(1, Math.max(0, ratio));
  return (
    <View style={styles.barBlock}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
          {label}:{' '}
        </V2Text>
        <V2Text variant="mono-sm">{value}</V2Text>
      </View>
      <View
        style={{
          backgroundColor: v2Colors.outlineVariant,
          borderRadius: 2,
          height: 4,
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            backgroundColor: color,
            borderRadius: 2,
            height: 4,
            width: `${clamped * 100}%`,
          }}
        />
        <View
          style={{
            backgroundColor: color,
            borderRadius: 6,
            height: 12,
            left: `${clamped * 100}%`,
            marginLeft: -6,
            position: 'absolute',
            width: 12,
          }}
        />
      </View>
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
  onCommands?: (commands: LoadLayerCommand[] | UnloadLayerCommand[]) => Promise<void>;
  generateImage: (request: { prompt: string; size: ImageSize }) => Promise<unknown>;
  hasKey: boolean;
  testMode?: boolean;
}

export function ModelsImagesPanel({
  catalog,
  cluster,
  masterDeviceId,
  onCatalogChange,
  onCommands,
  generateImage,
  hasKey,
  testMode = false,
}: ModelsImagesPanelProps): ReactElement {
  const [tab, setTab] = useState<'models' | 'images'>('models');

  return (
    <View accessibilityLabel="GGUF Models" style={styles.modelsPage}>
      <View style={styles.modelsHeader}>
        <View style={{ flex: 1 }} />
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
            onCommands={onCommands}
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

const LLAMA_BASE_URL = `${LOCAL_LLM_ENDPOINT.replace(/\/$/, '')}/v1`;

type ApiSnippetLang = 'curl' | 'python' | 'javascript';

const API_FIELDS: readonly { label: string; value: string }[] = [
  { label: 'Context Window', value: '4096' },
  { label: 'CPU Threads', value: '8' },
  { label: 'GPU Offload Layers', value: '0' },
  { label: 'Batch Size', value: '512' },
];

function apiSnippet(lang: ApiSnippetLang, baseUrl: string): string {
  const url = `${baseUrl}/chat/completions`;
  const model = 'qwen2.5-0.5b-instruct-q4_k_m';
  if (lang === 'python') {
    return [
      'import requests',
      '',
      'resp = requests.post(',
      `    "${url}",`,
      '    json={',
      `        "model": "${model}",`,
      '        "messages": [{"role": "user", "content": "Hello local AI"}],',
      '        "stream": True,',
      '    },',
      ')',
      'print(resp.json()["choices"][0]["message"]["content"])',
    ].join('\n');
  }
  if (lang === 'javascript') {
    return [
      `const resp = await fetch("${url}", {`,
      '  method: "POST",',
      '  headers: { "Content-Type": "application/json" },',
      '  body: JSON.stringify({',
      `    model: "${model}",`,
      '    messages: [{ role: "user", content: "Hello local AI" }],',
      '    stream: true,',
      '  }),',
      '});',
      'console.log((await resp.json()).choices[0].message.content);',
    ].join('\n');
  }
  return [
    `curl ${url} \\`,
    '  -H "Content-Type: application/json" \\',
    "  -d '{",
    `    "model": "${model}",`,
    '    "messages": [{"role": "user", "content": "Hello local AI"}],',
    '    "stream": true',
    "  }'",
  ].join('\n');
}

export function LoopbackApiPanel({ endpoint, children }: LoopbackApiPanelProps): ReactElement {
  const [lang, setLang] = useState<ApiSnippetLang>('curl');
  const [copied, setCopied] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [health, setHealth] = useState<{ state: 'unknown' | 'checking' | 'up' | 'down'; ms: number | null }>({
    state: 'unknown',
    ms: null,
  });
  const baseUrl = `${(endpoint || LLAMA_BASE_URL).replace(/\/$/, '').replace(/\/v1$/, '')}/v1`;
  const snippet = apiSnippet(lang, baseUrl);

  const probeHealth = useCallback(async (): Promise<void> => {
    setHealth({ state: 'checking', ms: null });
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(`${LOCAL_LLM_ENDPOINT}/health`, { signal: controller.signal });
      setHealth(response.ok ? { state: 'up', ms: Date.now() - started } : { state: 'down', ms: null });
    } catch {
      setHealth({ state: 'down', ms: null });
    } finally {
      clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    void probeHealth();
    return () => {
      if (copyTimer.current !== null) {
        clearTimeout(copyTimer.current);
      }
    };
  }, [probeHealth]);

  const markCopied = (kind: string): void => {
    setCopied(kind);
    if (copyTimer.current !== null) {
      clearTimeout(copyTimer.current);
    }
    copyTimer.current = setTimeout(() => setCopied(null), 1500);
  };
  return (
    <ScrollView accessibilityLabel="Loopback API" contentContainerStyle={styles.page}>
      <View style={styles.apiGrid}>
        <View style={styles.apiCard}>
          <View style={styles.apiCardHeader}>
            <View style={styles.inlineBetween}>
              <V2Text variant="headline-md">llama-server Control</V2Text>
              <Pressable
                accessibilityLabel="llama-server health. Activate to re-check."
                onPress={(): void => {
                  void probeHealth();
                }}
                style={({ pressed }) => [styles.healthPill, pressed && styles.pressed]}
              >
                <View
                  style={[
                    styles.healthDot,
                    {
                      backgroundColor:
                        health.state === 'up'
                          ? v2Colors.success
                          : health.state === 'down'
                            ? v2Colors.error
                            : v2Colors.warning,
                    },
                  ]}
                />
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  {health.state === 'up'
                    ? `Running · ${health.ms}ms`
                    : health.state === 'down'
                      ? 'Unreachable'
                      : health.state === 'checking'
                        ? 'Checking…'
                        : 'Check health'}
                </V2Text>
              </Pressable>
            </View>
            <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
              Host inference runtime &amp; hardware allocation
            </V2Text>
          </View>
          <View style={styles.fieldGrid}>
            {API_FIELDS.map((field) => (
              <View key={field.label} style={styles.fieldCell}>
                <V2Text variant="label-md" color={v2Colors.onSurface}>
                  {field.label}
                </V2Text>
                <View style={styles.fieldBox}>
                  <V2Text variant="mono-md">{field.value}</V2Text>
                </View>
              </View>
            ))}
          </View>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            Launch configuration (read-only — restart llama-server with new flags to change).
          </V2Text>
          <View style={styles.capabilityBox}>
            <V2Text variant="label-sm" color={v2Colors.onSurfaceVariant}>
              Capability Boundary
            </V2Text>
            <V2Text variant="body-sm">
              Host engine serves plain-chat completions. Distributed Android cluster runs in plain-chat mode.
            </V2Text>
          </View>
        </View>

        <View style={styles.apiCard}>
          <View style={styles.apiCardHeader}>
            <View style={styles.inlineBetween}>
              <V2Text variant="headline-md">OpenAI-Compatible API</V2Text>
              <View style={styles.loopbackPill}>
                <V2Text variant="label-sm" color={v2Colors.onWarningContainer}>
                  Loopback Only
                </V2Text>
              </View>
            </View>
            <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
              Strictly bound to loopback (127.0.0.1)
            </V2Text>
          </View>
          <V2Text variant="label-md">Base URL</V2Text>
          <View style={styles.apiUrlRow}>
            <View style={[styles.fieldBox, styles.fieldGrow]}>
              <V2Text variant="mono-md">{baseUrl}</V2Text>
            </View>
            <Pressable
              accessibilityLabel="Copy base URL"
              onPress={(): void => {
                copyText(baseUrl);
                markCopied('url');
              }}
              style={({ pressed }) => [styles.copyBtn, pressed && styles.pressed]}
            >
              <V2Icon color={v2Colors.onSurfaceVariant} name="copy" size={16} />
            </Pressable>
          </View>
          <View style={styles.codeBox}>
            <View style={styles.codeHeader}>
              {(['curl', 'python', 'javascript'] as const).map((option) => {
                const selected = option === lang;
                return (
                  <Pressable
                    accessibilityLabel={`${option} example`}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    key={option}
                    onPress={(): void => setLang(option)}
                    style={styles.codeTab}
                  >
                    <V2Text
                      variant="mono-sm"
                      color={selected ? v2Colors.primary : v2Colors.onSurfaceVariant}
                    >
                      {option === 'curl' ? 'cURL' : option === 'python' ? 'Python' : 'JavaScript'}
                    </V2Text>
                    {selected && <View style={styles.codeTabUnderline} />}
                  </Pressable>
                );
              })}
              <View style={{ flex: 1 }} />
              <Pressable
                accessibilityLabel="Copy code example"
                onPress={(): void => {
                  copyText(snippet);
                  markCopied('code');
                }}
                style={styles.copyInline}
              >
                <V2Icon color={v2Colors.onSurfaceVariant} name="copy" size={13} />
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  {copied === 'code' ? 'Copied' : 'Copy'}
                </V2Text>
              </Pressable>
            </View>
            <View style={styles.codeBody}>
              <V2Text variant="mono-sm">{snippet}</V2Text>
            </View>
          </View>
        </View>
      </View>
      {children !== undefined && <View>{children}</View>}
    </ScrollView>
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

const DEFAULT_MODELS_DIR = 'D:\\ai-upcycler-target\\models';
const THROTTLE_THRESHOLD_C = 42;

export function SettingsPanel({
  roleLabel,
  onCycleRole,
  deviceId,
  platform,
  deviceCount,
  children,
}: SettingsPanelProps): ReactElement {
  const [autoStart, setAutoStart] = useState<boolean>(true);
  const [modelsDir, setModelsDir] = useState<string>(DEFAULT_MODELS_DIR);
  const [savedMessage, setSavedMessage] = useState<string>('');

  return (
    <ScrollView
      accessibilityLabel="Settings"
      contentContainerStyle={[styles.page, styles.settingsPage]}
    >
      <Surface padded={false}>
        <View style={styles.settingsCardBody}>
          <V2Text variant="headline-md">Model Storage &amp; Runtime</V2Text>
          <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
            Local GGUF directory and runtime preferences
          </V2Text>
          <View style={styles.settingsBlock}>
            <V2Text variant="label-md">GGUF Models Directory</V2Text>
            <TextInput
              accessibilityLabel="GGUF models directory"
              onChangeText={setModelsDir}
              style={[styles.fieldBox, styles.fieldInputText]}
              value={modelsDir}
            />
            <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
              Managed externally — place .gguf files there, then import by path in Models.
            </V2Text>
          </View>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <V2Text variant="title-md">Auto-start llama-server on launch</V2Text>
              <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
                Loads the last active GGUF model automatically (session only — not persisted)
              </V2Text>
            </View>
            <Pressable
              accessibilityLabel="Auto-start llama-server"
              accessibilityRole="checkbox"
              accessibilityState={{ checked: autoStart }}
              onPress={(): void => setAutoStart((value) => !value)}
              style={[styles.checkbox, autoStart && styles.checkboxOn]}
            >
              {autoStart && (
                <>
                  <View style={styles.checkShort} />
                  <View style={styles.checkLong} />
                </>
              )}
            </Pressable>
          </View>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            Chat: local llama-server (127.0.0.1:18080) · Images: local diffusion server
            (127.0.0.1:18081) with labelled placeholder fallback · Secrets: in-memory only. No
            provider key is persisted.
          </V2Text>
        </View>
      </Surface>

      <Surface padded={false}>
        <View style={styles.settingsCardBody}>
          <V2Text variant="headline-md">Cluster Thermal Guard</V2Text>
          <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
            Protect paired Android devices from sustained overheating
          </V2Text>
          <View style={styles.inlineBetween}>
            <View style={styles.toggleText}>
              <V2Text variant="title-md">Throttle Threshold</V2Text>
              <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
                Reduce layer batching when any worker exceeds {THROTTLE_THRESHOLD_C}°C
              </V2Text>
            </View>
            <V2Text variant="mono-md" color={v2Colors.warning}>
              {THROTTLE_THRESHOLD_C}.0°C
            </V2Text>
          </View>
          <View style={styles.settingsFooter}>
            {savedMessage.length > 0 && (
              <V2Text variant="mono-sm" color={v2Colors.success}>
                {savedMessage}
              </V2Text>
            )}
            <View style={{ flex: 1 }} />
            <Button
              label="Reset Defaults"
              onPress={(): void => {
                setModelsDir(DEFAULT_MODELS_DIR);
                setAutoStart(true);
                setSavedMessage('');
              }}
              variant="secondary"
            />
            <Button
              label="Save Settings"
              onPress={(): void => setSavedMessage('Settings applied for this session.')}
              variant="primary"
            />
          </View>
        </View>
      </Surface>

      <Surface padded={false}>
        <View style={styles.settingsCardBody}>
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
          {children}
        </View>
      </Surface>
    </ScrollView>
  );
}

/* ---------------------------------------------------------- activity logs */

export interface LogsPanelProps {
  events: readonly EventLogEntry[];
  onClear: () => void;
}

const LOG_FILTERS: readonly { key: LogFilter; label: string }[] = [
  { key: 'all', label: 'All Events' },
  { key: 'engine', label: 'Engine' },
  { key: 'workers', label: 'Workers' },
  { key: 'warnings', label: 'Warnings' },
];

function levelColor(level: LogLevel): string {
  switch (level) {
    case 'SYNC':
      return v2Colors.secondary;
    case 'WARN':
      return v2Colors.warning;
    case 'ERROR':
      return v2Colors.error;
    default:
      return v2Colors.success;
  }
}

export function LogsPanel({ events, onClear }: LogsPanelProps): ReactElement {
  const [filter, setFilter] = useState<LogFilter>('all');
  const visible = filterEvents(events, filter);

  return (
    <ScrollView accessibilityLabel="Activity Logs" contentContainerStyle={styles.page}>
      <View style={styles.logsToolbar}>
        <View style={styles.chipRow}>
          {LOG_FILTERS.map((option) => {
            const selected = filter === option.key;
            return (
              <Pressable
                accessibilityLabel={`${option.label} filter`}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                key={option.key}
                onPress={(): void => setFilter(option.key)}
                style={[styles.logChip, selected && styles.logChipActive]}
              >
                <V2Text
                  variant="label-md"
                  color={selected ? v2Colors.primary : v2Colors.onSurfaceVariant}
                >
                  {option.key === 'all' ? `All Events (${events.length})` : option.label}
                </V2Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.logsActions}>
          <Button
            label="Copy Diagnostics"
            onPress={(): void => {
              copyText(formatDiagnostics(visible));
            }}
            variant="secondary"
          />
          <Button label="Clear" onPress={onClear} variant="danger" />
        </View>
      </View>

      <Surface>
        <View style={styles.logHeaderRow}>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant} style={styles.logColTime}>
            Timestamp
          </V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant} style={styles.logColSource}>
            Source
          </V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant} style={styles.logColLevel}>
            Level
          </V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant} style={styles.logColDetail}>
            Event Detail
          </V2Text>
        </View>
        {visible.map((entry) => (
          <View key={entry.id} style={styles.logRow}>
            <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant} style={styles.logColTime}>
              {formatTimestamp(entry.at)}
            </V2Text>
            <V2Text variant="mono-sm" style={styles.logColSource}>
              {entry.source}
            </V2Text>
            <V2Text variant="mono-sm" color={levelColor(entry.level)} style={styles.logColLevel}>
              {entry.level}
            </V2Text>
            <V2Text variant="mono-sm" style={styles.logColDetail}>
              {entry.detail}
            </V2Text>
          </View>
        ))}
        {visible.length === 0 && (
          <V2Text variant="body-md" color={v2Colors.onSurfaceVariant} style={styles.logsEmpty}>
            No events yet. Role changes, joins, chat and image completions will appear here.
          </V2Text>
        )}
      </Surface>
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
  apiCard: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    flexBasis: 380,
    flexGrow: 1,
    gap: v2Space.md,
    minWidth: 300,
    padding: v2Space.xl,
  },
  apiCardHeader: {
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    gap: v2Space.xs,
    paddingBottom: v2Space.sm,
  },
  apiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.xl,
  },
  apiUrlRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.sm,
  },
  capabilityBox: {
    backgroundColor: v2Colors.surfaceSidebar,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    gap: v2Space.xs,
    padding: v2Space.md,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
  },
  codeBody: {
    padding: v2Space.md,
  },
  codeBox: {
    backgroundColor: v2Colors.surface,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    overflow: 'hidden',
  },
  codeHeader: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceCard,
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: v2Space.md,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.sm,
  },
  codeTab: {
    gap: 4,
    paddingBottom: 4,
  },
  codeTabUnderline: {
    backgroundColor: v2Colors.primary,
    borderRadius: 1,
    height: 2,
  },
  codeTabs: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.md,
  },
  copyBtn: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    minWidth: 40,
  },
  copyInline: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  fieldBox: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.sm,
  },
  fieldCell: {
    flexBasis: 150,
    flexGrow: 1,
    gap: v2Space.xs,
  },
  fieldGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
  },
  fieldGrow: {
    flex: 1,
  },
  knobOff: {
    alignSelf: 'flex-start',
    backgroundColor: v2Colors.onSurfaceVariant,
  },
  knobOn: {
    alignSelf: 'flex-end',
    backgroundColor: v2Colors.onPrimary,
  },
  logChip: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    paddingHorizontal: v2Space.md,
    paddingVertical: 6,
  },
  logChipActive: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: withAlpha(v2Colors.primary, 0.5),
  },
  logColDetail: {
    flex: 1,
  },
  logColLevel: {
    width: 56,
  },
  logColSource: {
    width: 132,
  },
  logColTime: {
    width: 104,
  },
  logHeaderRow: {
    backgroundColor: v2Colors.surfaceSidebar,
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: v2Space.md,
    marginHorizontal: -v2Space.lg,
    marginTop: -v2Space.lg,
    paddingHorizontal: v2Space.lg,
    paddingVertical: v2Space.md,
  },
  logRow: {
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: v2Space.md,
    paddingVertical: v2Space.md,
  },
  logsActions: {
    flexDirection: 'row',
    gap: v2Space.sm,
  },
  logsEmpty: {
    paddingVertical: v2Space.lg,
  },
  logsToolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
    justifyContent: 'space-between',
  },
  settingsBlock: {
    gap: v2Space.xs,
    marginTop: v2Space.md,
  },
  settingsFooter: {
    alignItems: 'center',
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    marginTop: v2Space.md,
    paddingTop: v2Space.md,
  },
  stepper: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.sm,
  },
  stepperBtn: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 32,
    minWidth: 32,
  },
  switchKnob: {
    borderRadius: 10,
    height: 20,
    width: 20,
  },
  switchOff: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderWidth: 1,
  },
  switchOn: {
    backgroundColor: v2Colors.primary,
  },
  switchTrack: {
    borderRadius: 13,
    height: 26,
    justifyContent: 'center',
    paddingHorizontal: 3,
    width: 48,
  },
  toggleRow: {
    alignItems: 'center',
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: v2Space.md,
    marginTop: v2Space.md,
    paddingTop: v2Space.md,
  },
  toggleText: {
    flex: 1,
    gap: 2,
  },
  healthDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  healthPill: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: v2Space.sm,
    paddingVertical: 4,
  },
  checkbox: {
    alignItems: 'center',
    borderColor: v2Colors.outline,
    borderRadius: v2Radius.sm,
    borderWidth: 1,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  checkboxOn: {
    backgroundColor: v2Colors.primary,
    borderColor: v2Colors.primary,
  },
  checkLong: {
    backgroundColor: v2Colors.onPrimary,
    borderRadius: 1,
    height: 2,
    left: 7,
    position: 'absolute',
    top: 9,
    transform: [{ rotate: '-45deg' }],
    width: 12,
  },
  checkShort: {
    backgroundColor: v2Colors.onPrimary,
    borderRadius: 1,
    height: 2,
    left: 3,
    position: 'absolute',
    top: 11,
    transform: [{ rotate: '45deg' }],
    width: 7,
  },
  fieldInputText: {
    color: v2Colors.onSurface,
    fontFamily: v2Fonts.mono,
    fontSize: 13,
  },
  settingsCardBody: {
    gap: v2Space.md,
    padding: v2Space.xl,
  },
  settingsPage: {
    alignSelf: 'center',
    maxWidth: 920,
    width: '100%',
  },
  loopbackPill: {
    backgroundColor: v2Colors.warningContainer,
    borderColor: withAlpha(v2Colors.warning, 0.3),
    borderRadius: v2Radius.full,
    borderWidth: 1,
    paddingHorizontal: v2Space.sm,
    paddingVertical: 3,
  },
});
