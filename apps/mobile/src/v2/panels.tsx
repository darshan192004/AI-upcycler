import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Gauge,
  LayerStrip,
  Meter,
  MetricRow,
  SectionHeading,
  Surface,
  TraceCanvas,
  V2Icon,
  V2Text,
  v2Colors,
  v2Motion,
  v2Radius,
  v2Space,
  withAlpha,
} from '@ai-upcycler/ui';
import ModelsScreen from '../screens/ModelsScreen';
import ImagesScreen from '../screens/ImagesScreen';
import type { ClusterState, ModelCatalogState } from '@ai-upcycler/engine-client';
import type { ImageSize } from '@ai-upcycler/ui';
import { formatBytes, useLiveDeviceMetrics } from '../deviceMetrics';

const DEMO_NOTE =
  'Demo telemetry — this shell runs on placeholder adapters and does not collect device sensors.';

/* ------------------------------------------------------------- worker */

export interface WorkerPanelProps {
  roleLabel: string;
  deviceName: string;
  active: boolean;
  onStop: () => void;
}

export function WorkerPanel({
  roleLabel,
  deviceName,
  active,
  onStop,
}: WorkerPanelProps): ReactElement {
  const metrics = useLiveDeviceMetrics();
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Surface dotMatrix style={styles.gaugeCard}>
        <Gauge
          caption={active ? 'NOMINAL' : 'IDLE'}
          label={metrics.thermalC !== null ? `${metrics.thermalC.toFixed(1)}°C` : '—'}
          value={active ? (metrics.memUsedFraction ?? 0) : 0}
        >
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            {active ? 'ACTIVE WEIGHTS' : 'NO ASSIGNMENT'}
          </V2Text>
        </Gauge>
        <View style={styles.gaugeFooter}>
          <MetricRow label="ASSIGNED" value={active ? 'L16–L25' : 'none'} />
          <MetricRow label="FREE RAM" value={formatBytes(metrics.availMemBytes)} />
          <MetricRow
            label="BATTERY"
            value={
              metrics.batteryPercent !== null
                ? `${Math.round(metrics.batteryPercent)}%${metrics.charging ? ' · charging' : ''}`
                : '—'
            }
          />
        </View>
      </Surface>

      <Surface>
        <LayerStrip start={16} count={10} tone={active ? 'secondary' : 'primary'} />
      </Surface>

      <Button
        disabled={!active}
        icon={<V2Icon color={active ? v2Colors.onErrorContainer : v2Colors.outline} name="stop" size={16} />}
        label={active ? 'Stop RPC Worker' : `${roleLabel} · no worker`}
        onPress={onStop}
        style={active ? styles.stopButton : undefined}
        variant={active ? 'danger' : 'secondary'}
      />

      <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
        {deviceName} · L16–L25 tensor slice
      </V2Text>
      <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
        {metrics.available
          ? `Live device metrics from the Android native bridge, polled every 2s.${
              metrics.thermalC === null ? ' Thermal sensor is not exposed by this device.' : ''
            }`
          : DEMO_NOTE}
      </V2Text>
    </ScrollView>
  );
}

/* ---------------------------------------------------------- telemetry */

export interface TelemetryPanelProps {
  coordinatorEndpoint: string;
  chat?: ReactNode;
}

export function TelemetryPanel({ coordinatorEndpoint, chat }: TelemetryPanelProps): ReactElement {
  const [tab, setTab] = useState<'telemetry' | 'chat'>('telemetry');
  const metrics = useLiveDeviceMetrics();
  const [rttSamples, setRttSamples] = useState<readonly number[]>([]);

  // Real round-trip time to the coordinator endpoint, sampled every 2s.
  useEffect(() => {
    let cancelled = false;
    const probe = async (): Promise<void> => {
      const start = Date.now();
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1500);
        await fetch(coordinatorEndpoint, { signal: controller.signal });
        clearTimeout(timer);
        if (!cancelled) {
          const elapsed = Date.now() - start;
          setRttSamples((prev) => [...prev.slice(-23), elapsed]);
        }
      } catch {
        if (!cancelled) {
          setRttSamples((prev) => [...prev.slice(-23), -1]);
        }
      }
    };
    void probe();
    const timer = setInterval(() => void probe(), 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [coordinatorEndpoint]);

  const reachable = rttSamples.filter((ms) => ms >= 0);
  const lastRtt = reachable.length > 0 ? reachable[reachable.length - 1]! : null;
  const tracePoints = reachable.map(
    (ms, index) => [index * 12.5, 74 - (Math.min(ms, 60) / 60) * 64] as const,
  );
  const updatedText =
    metrics.updatedAt !== null
      ? `Live · updated ${new Date(metrics.updatedAt).toLocaleTimeString()}`
      : 'Native metrics unavailable on this platform.';

  return (
    <ScrollView contentContainerStyle={styles.page}>
      {chat !== undefined && (
        <Segment
          options={[
            { id: 'telemetry', label: 'TELEMETRY' },
            { id: 'chat', label: 'CHAT' },
          ]}
          selected={tab}
          onSelect={setTab}
        />
      )}

      {tab === 'chat' && chat !== undefined ? (
        <View style={styles.chatHost}>{chat}</View>
      ) : (
        <>
          <Surface>
            <View style={styles.cardHeader}>
              <View style={styles.column}>
                <V2Text variant="mono-sm" color={v2Colors.secondary}>
                  PAIRED COORDINATOR
                </V2Text>
                <V2Text variant="title-lg">Desktop Host</V2Text>
              </View>
              <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                {coordinatorEndpoint}
              </V2Text>
            </View>
          </Surface>

          <Surface>
            <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
              LAN PING · RESPONSE TIME
            </V2Text>
            <View style={styles.trace}>
              <TraceCanvas
                cursorDotY={tracePoints.length > 0 ? tracePoints[tracePoints.length - 1]![1] : 74}
                cursorX={tracePoints.length > 0 ? tracePoints[tracePoints.length - 1]![0] : 0}
                drawDurationMs={v2Motion.oscilloscopeDraw}
                gridY={[24, 56]}
                height={84}
                series={[{ color: v2Colors.primary, points: tracePoints, width: 2 }]}
                viewHeight={84}
                viewWidth={300}
              />
            </View>
            <View style={styles.traceFooter}>
              <V2Text variant="mono-sm" color={v2Colors.primary}>
                {lastRtt !== null ? `${lastRtt} ms` : '— unreachable'}
              </V2Text>
              <V2Text variant="mono-sm" color={v2Colors.success}>
                {metrics.thermalC !== null
                  ? `${metrics.thermalC.toFixed(1)}°C NOMINAL`
                  : 'THERMAL UNAVAILABLE'}
              </V2Text>
            </View>
          </Surface>

          <Surface>
            <V2Text variant="title-md">THIS DEVICE · LIVE</V2Text>
            <View style={styles.cores}>
              <View style={styles.coreBlock}>
                <MetricRow
                  label="BATTERY"
                  value={
                    metrics.batteryPercent !== null
                      ? `${Math.round(metrics.batteryPercent)}%${metrics.charging ? ' · charging' : ''}`
                      : '—'
                  }
                />
                <Meter
                  color={v2Colors.primary}
                  height={6}
                  value={metrics.batteryPercent !== null ? metrics.batteryPercent / 100 : 0}
                />
              </View>
              <View style={styles.coreBlock}>
                <MetricRow
                  label="MEMORY USED"
                  value={
                    metrics.memUsedFraction !== null
                      ? `${Math.round(metrics.memUsedFraction * 100)}% · ${formatBytes(metrics.availMemBytes)} free`
                      : '—'
                  }
                />
                <Meter color={v2Colors.secondary} height={6} value={metrics.memUsedFraction ?? 0} />
              </View>
              <View style={styles.coreBlock}>
                <MetricRow
                  label="NETWORK RX"
                  value={metrics.rxMbps !== null ? `${metrics.rxMbps.toFixed(1)} Mbps` : '—'}
                />
                <Meter
                  color={v2Colors.onSurfaceVariant}
                  height={6}
                  value={metrics.rxMbps !== null ? Math.min(1, metrics.rxMbps / 100) : 0}
                />
              </View>
            </View>
            <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
              {updatedText}
            </V2Text>
          </Surface>
        </>
      )}
    </ScrollView>
  );
}

/* ------------------------------------------------- models and images */

export interface ModelsImagesPanelProps {
  catalog: ModelCatalogState;
  cluster: ClusterState;
  masterDeviceId: string;
  onCatalogChange: (state: ModelCatalogState) => void;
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
    <View style={styles.modelsPage}>
      <View style={styles.modelsHeader}>
        <SectionHeading
          subtitle={
            tab === 'models'
              ? 'Plan a layer split and dispatch it to paired workers.'
              : 'Generate a cloud image from a stored provider key.'
          }
          title={tab === 'models' ? 'GGUF Models' : 'Cloud Images'}
        />
        <Segment
          options={[
            { id: 'models', label: 'MODELS' },
            { id: 'images', label: 'IMAGES' },
          ]}
          selected={tab}
          onSelect={setTab}
        />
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

/* ------------------------------------------------------------ settings */

export interface MobileSettingsPanelProps {
  roleLabel: string;
  onCycleRole: () => void;
  deviceId: string;
  platform: string;
  deviceCount: number;
  children?: ReactNode;
}

const ROLE_HELP: Record<string, string> = {
  OFF: 'No cluster role. Pairing and generation are idle.',
  MASTER: 'This device coordinates the cluster and pairs workers.',
  WORKER: 'This device joins a master and executes an assigned layer range.',
};

export function MobileSettingsPanel({
  roleLabel,
  onCycleRole,
  deviceId,
  platform,
  deviceCount,
  children,
}: MobileSettingsPanelProps): ReactElement {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Surface>
        <View style={styles.cardHeader}>
          <V2Text variant="title-lg">Device Role</V2Text>
          <Button label="Change role" onPress={onCycleRole} variant="secondary" />
        </View>
        <View style={styles.roleCard}>
          <MetricRow label="CURRENT ROLE" value={roleLabel} valueColor={v2Colors.primary} />
          <MetricRow label="PLATFORM" value={platform} />
          <MetricRow label="DEVICE ID" value={deviceId} />
          <MetricRow label="CLUSTER DEVICES" value={String(deviceCount)} />
        </View>
        <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
          {ROLE_HELP[roleLabel] ?? ROLE_HELP.OFF}
        </V2Text>
      </Surface>

      <Surface>
        <V2Text variant="title-lg">Local demo shell</V2Text>
        <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
          Screens run on device-free placeholder adapters. No provider key is persisted and no
          device evidence is produced.
        </V2Text>
      </Surface>

      {children}
    </ScrollView>
  );
}

/* -------------------------------------------------------------- shared */

interface SegmentOption<T extends string> {
  id: T;
  label: string;
}

function Segment<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: readonly SegmentOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
}): ReactElement {
  return (
    <View style={styles.segment}>
      {options.map((option) => {
        const active = option.id === selected;
        return (
          <Pressable
            accessibilityLabel={`${option.label} tab`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            key={option.id}
            onPress={(): void => onSelect(option.id)}
            style={[styles.segmentItem, active && styles.segmentItemActive]}
          >
            <V2Text variant="label-md" color={active ? v2Colors.primary : v2Colors.onSurfaceVariant}>
              {option.label}
            </V2Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
    justifyContent: 'space-between',
  },
  chatHost: {
    flex: 1,
    minHeight: 320,
  },
  column: {
    gap: 2,
  },
  coreBlock: {
    gap: v2Space.xs,
  },
  cores: {
    gap: v2Space.md,
    marginVertical: v2Space.md,
  },
  gaugeCard: {
    alignItems: 'center',
    gap: v2Space.lg,
    paddingVertical: v2Space.xl,
  },
  gaugeFooter: {
    alignSelf: 'stretch',
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    gap: v2Space.sm,
    paddingTop: v2Space.md,
  },
  modelsBody: {
    flex: 1,
    minHeight: 0,
  },
  modelsHeader: {
    gap: v2Space.md,
  },
  modelsPage: {
    flex: 1,
    gap: v2Space.lg,
    padding: v2Space.lg,
  },
  page: {
    gap: v2Space.lg,
    padding: v2Space.lg,
  },
  roleCard: {
    gap: v2Space.sm,
    marginVertical: v2Space.md,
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
    flex: 1,
    justifyContent: 'center',
    minHeight: 32,
  },
  segmentItemActive: {
    backgroundColor: v2Colors.surfaceElevated,
  },
  stopButton: {
    borderColor: withAlpha(v2Colors.error, 0.4),
  },
  trace: {
    marginVertical: v2Space.md,
  },
  traceFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
