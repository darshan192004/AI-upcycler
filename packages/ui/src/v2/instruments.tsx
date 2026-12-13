import { useState, type ReactElement, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { usePulse, useReducedMotion, useSweep } from './motion';
import { V2Text } from './surfaces';
import { v2Colors, v2Motion, v2Radius, v2Space, withAlpha } from './tokens';

type Point = readonly [number, number];

export interface TraceSeries {
  points: readonly Point[];
  color: string;
  width?: number;
  baseColor?: string;
  /** Render each segment as dashes (topology mesh links). */
  dashed?: boolean;
}

export interface TraceCanvasProps {
  series: readonly TraceSeries[];
  viewWidth: number;
  viewHeight: number;
  height: number;
  gridY?: readonly number[];
  cursorX?: number;
  cursorDotY?: number;
  drawDurationMs?: number;
  flow?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Straight-segment line chart drawn with rotated Views (no SVG dependency).
 * Base lines are static, the coloured overlay plays the `drawTrace` fade-in.
 */
export function TraceCanvas({
  series,
  viewWidth,
  viewHeight,
  height,
  gridY = [],
  cursorX,
  cursorDotY,
  drawDurationMs = v2Motion.traceDraw,
  flow = false,
  style,
}: TraceCanvasProps): ReactElement {
  const [width, setWidth] = useState<number>(0);
  const reduced = useReducedMotion();
  const progress = useSweep(1, drawDurationMs);
  const pulse = usePulse(reduced);

  const handleLayout = (event: LayoutChangeEvent): void => {
    const next = event.nativeEvent.layout.width;
    if (next !== width) setWidth(next);
  };

  const scaleX = (x: number): number => (x / viewWidth) * width;
  const scaleY = (y: number): number => (y / viewHeight) * height;

  const strokeViews = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    color: string,
    dashed: boolean,
    keyPrefix: string,
  ): ReactElement[] => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx);
    const mk = (offset: number, w: number, key: string): ReactElement => (
      <View
        key={key}
        style={{
          position: 'absolute',
          left: x1 + dx * ((offset + w / 2) / length) - w / 2,
          top: y1 + dy * ((offset + w / 2) / length) - thickness / 2,
          width: w,
          height: thickness,
          borderRadius: thickness / 2,
          backgroundColor: color,
          transform: [{ rotate: `${angle}rad` }],
        }}
      />
    );
    if (!dashed || length < 18) {
      return [mk(0, length, `${keyPrefix}-0`)];
    }
    const period = 16;
    const dash = 9;
    const out: ReactElement[] = [];
    let offset = 0;
    let i = 0;
    while (offset < length) {
      out.push(mk(offset, Math.min(dash, length - offset), `${keyPrefix}-${i}`));
      offset += period;
      i += 1;
    }
    return out;
  };

  const segmentsFor = (item: TraceSeries): ReactElement[] => {
    const segments: ReactElement[] = [];
    for (let index = 0; index < item.points.length - 1; index += 1) {
      const start = item.points[index]!;
      const end = item.points[index + 1]!;
      const x1 = scaleX(start[0]);
      const y1 = scaleY(start[1]);
      const x2 = scaleX(end[0]);
      const y2 = scaleY(end[1]);
      const thickness = item.width ?? 2;
      segments.push(
        ...strokeViews(
          x1,
          y1,
          x2,
          y2,
          thickness,
          item.baseColor ?? item.color,
          item.dashed === true,
          `${index}-${item.color}`,
        ),
      );
    }
    return segments;
  };

  const overlayFor = (item: TraceSeries): ReactElement[] => {
    const segments: ReactElement[] = [];
    for (let index = 0; index < item.points.length - 1; index += 1) {
      const start = item.points[index]!;
      const end = item.points[index + 1]!;
      const x1 = scaleX(start[0]);
      const y1 = scaleY(start[1]);
      const x2 = scaleX(end[0]);
      const y2 = scaleY(end[1]);
      const thickness = item.width ?? 2;
      segments.push(
        ...strokeViews(
          x1,
          y1,
          x2,
          y2,
          thickness,
          item.color,
          item.dashed === true,
          `overlay-${index}-${item.color}`,
        ),
      );
    }
    return segments;
  };

  return (
    <View onLayout={handleLayout} style={[{ height, width: '100%' }, style]}>
      {gridY.map((y) => (
        <View
          key={`grid-${y}`}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: scaleY(y),
            borderTopColor: v2Colors.outlineVariant,
            borderTopWidth: 1,
            borderStyle: 'dashed',
          }}
        />
      ))}
      {width > 0 && (
        <>
          {series.map((item) => (
            <View key={`base-${item.color}`} style={StyleSheet.absoluteFill}>
              {item.baseColor !== undefined && segmentsFor(item)}
            </View>
          ))}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { opacity: flow ? pulse : progress },
            ]}
          >
            {series.map((item) => (
              <View key={`line-${item.color}`} style={StyleSheet.absoluteFill}>
                {overlayFor(item)}
              </View>
            ))}
          </Animated.View>
          {cursorX !== undefined && (
            <View
              style={{
                position: 'absolute',
                left: scaleX(cursorX),
                top: 0,
                bottom: 0,
                borderLeftColor: withAlpha(v2Colors.primary, 0.35),
                borderLeftWidth: 1,
                borderStyle: 'dashed',
              }}
            />
          )}
          {cursorX !== undefined && cursorDotY !== undefined && (
            <View
              style={{
                position: 'absolute',
                left: scaleX(cursorX) - 4,
                top: scaleY(cursorDotY) - 4,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: v2Colors.primary,
              }}
            />
          )}
        </>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- gauge */

export interface GaugeProps {
  value?: number;
  label: string;
  caption?: string;
  captionColor?: string;
  size?: number;
  color?: string;
  children?: ReactNode;
}

const GAUGE_TICKS = 44;

/** Circular instrument built from radial ticks, replacing the SVG stroke arc. */
export function Gauge({
  value = 0.7,
  label,
  caption,
  captionColor = v2Colors.secondary,
  size = 160,
  color = v2Colors.primary,
  children,
}: GaugeProps): ReactElement {
  const reduced = useReducedMotion();
  const sweep = useSweep(1, v2Motion.gaugeSweep);
  const lit = Math.round(Math.max(0, Math.min(1, value)) * GAUGE_TICKS);
  const radius = size * 0.37;
  const tickWidth = Math.max(2, size * 0.019);
  const tickHeight = size * 0.07;

  return (
    <Animated.View
      accessibilityLabel={`${label}${caption !== undefined ? `, ${caption}` : ''}`}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={{
        alignItems: 'center',
        height: size,
        justifyContent: 'center',
        opacity: reduced ? 1 : sweep.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
        width: size,
      }}
    >
      {Array.from({ length: GAUGE_TICKS }, (_unused, index) => {
        // 270-degree arc from bottom-left, through the top, to bottom-right.
        const angle = -Math.PI * 0.75 + (index / (GAUGE_TICKS - 1)) * Math.PI * 1.5;
        const on = index < lit;
        return (
          <View
            key={index}
            style={{
              position: 'absolute',
              left: size / 2 + Math.sin(angle) * radius - tickWidth / 2,
              top: size / 2 - Math.cos(angle) * radius - tickHeight / 2,
              width: tickWidth,
              height: tickHeight,
              borderRadius: tickWidth,
              backgroundColor: on ? color : v2Colors.outlineVariant,
              transform: [{ rotate: `${angle}rad` }],
            }}
          />
        );
      })}
      <View style={styles.gaugeCenter}>
        <V2Text variant="headline-lg-mobile">{label}</V2Text>
        {caption !== undefined && (
          <V2Text variant="mono-sm" color={captionColor}>
            {caption}
          </V2Text>
        )}
        {children}
      </View>
    </Animated.View>
  );
}

/* --------------------------------------------------------- vertical bar */

export interface VerticalMeterProps {
  value: number;
  height?: number;
  color?: string;
  width?: number;
}

export function VerticalMeter({
  value,
  height = 48,
  color = v2Colors.secondary,
  width = 8,
}: VerticalMeterProps): ReactElement {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View
      style={{
        alignItems: 'flex-end',
        backgroundColor: v2Colors.surfaceElevated,
        borderRadius: v2Radius.full,
        height,
        overflow: 'hidden',
        width,
      }}
    >
      <View
        style={{
          backgroundColor: color,
          borderRadius: v2Radius.full,
          height: Math.max(4, Math.round(height * clamped)),
          width: '100%',
        }}
      />
    </View>
  );
}

/* ------------------------------------------------------- layer strip */

export interface LayerStripProps {
  start?: number;
  count?: number;
  title?: string;
  trailing?: string;
  tone?: 'secondary' | 'primary';
}

/** The mobile 10-cell active tensor slice. */
export function LayerStrip({
  start = 16,
  count = 10,
  title = 'ACTIVE TENSOR SLICE',
  trailing,
  tone = 'secondary',
}: LayerStripProps): ReactElement {
  const background = tone === 'secondary' ? v2Colors.secondary : v2Colors.primary;
  const foreground = tone === 'secondary' ? v2Colors.onSecondary : v2Colors.onPrimary;
  return (
    <View style={styles.layerStrip}>
      <View style={styles.layerStripHeader}>
        <V2Text variant="mono-sm">{title}</V2Text>
        <V2Text variant="mono-sm" color={v2Colors.secondary}>
          {trailing ?? `${count} / 32 LAYERS`}
        </V2Text>
      </View>
      <View style={styles.layerStripRow}>
        {Array.from({ length: count }, (_unused, index) => (
          <View
            key={index}
            style={[styles.layerChip, { backgroundColor: background }]}
          >
            <V2Text variant="mono-sm" color={foreground}>
              {String(start + index).padStart(2, '0')}
            </V2Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/* --------------------------------------------------- tensor rack (desk) */

type LayerTone = 'primary' | 'secondary' | 'warning' | 'muted';

const TONE_TEXT: Record<LayerTone, string> = {
  primary: v2Colors.onPrimary,
  secondary: v2Colors.onSecondary,
  warning: v2Colors.onWarning,
  muted: v2Colors.onSurfaceVariant,
};

const TONE_SWATCH: Record<LayerTone, string> = {
  primary: v2Colors.primary,
  secondary: v2Colors.secondary,
  warning: v2Colors.warning,
  muted: v2Colors.surfaceElevated,
};

export interface TensorLayerRackProps {
  columns?: number;
  /** Active placement plan from the catalog; null renders the unassigned grid. */
  plan?: {
    modelId: string;
    totalLayers: number;
    assignments: readonly { deviceId: string; startLayer: number; endLayer: number }[];
  } | null;
  masterDeviceId?: string;
}

/** Interactive layer tiles (8-column grid) driven by the real active plan. */
export function TensorLayerRack({
  columns = 8,
  plan = null,
  masterDeviceId,
}: TensorLayerRackProps): ReactElement {
  const reduced = useReducedMotion();
  const rise = useSweep(1, v2Motion.barRise);
  const [selectedLayer, setSelectedLayer] = useState<number | null>(null);
  const totalLayers = plan?.totalLayers ?? 32;

  const workerOrder = new Map<string, number>();
  (plan?.assignments ?? [])
    .filter((assignment) => assignment.deviceId !== masterDeviceId)
    .forEach((assignment) => {
      if (!workerOrder.has(assignment.deviceId)) {
        workerOrder.set(assignment.deviceId, workerOrder.size);
      }
    });

  const assignmentFor = (index: number) =>
    plan?.assignments.find(
      (assignment) => index >= assignment.startLayer && index <= assignment.endLayer,
    ) ?? null;

  const toneFor = (index: number): LayerTone => {
    const assignment = assignmentFor(index);
    if (!plan || !assignment) {
      return 'muted';
    }
    if (assignment.deviceId === masterDeviceId) {
      return 'primary';
    }
    return (workerOrder.get(assignment.deviceId) ?? 0) % 2 === 0 ? 'secondary' : 'warning';
  };

  const ownerFor = (index: number): string => {
    if (!plan) {
      return 'Unassigned — no active split';
    }
    const assignment = assignmentFor(index);
    return assignment ? assignment.deviceId : 'Unassigned';
  };

  const inspectorText =
    selectedLayer !== null
      ? `L${String(selectedLayer).padStart(2, '0')} · ${ownerFor(selectedLayer)}`
      : plan
        ? `${plan.modelId} · ${plan.assignments.length} device(s)`
        : 'No active split — load a model to plan layers';

  return (
    <View style={styles.rack}>
      <View style={styles.rackHeader}>
        <View style={{ flexShrink: 1, gap: v2Space.xs }}>
          <V2Text variant="headline-md">
            {totalLayers}-Layer Tensor Placement
          </V2Text>
          <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
            {plan
              ? `Live split of ${plan.modelId} across ${plan.assignments.length} device(s)`
              : 'No active split — load a model and pair workers to plan layers'}
          </V2Text>
        </View>
        <View style={styles.inspector}>
          <V2Text variant="mono-sm" color={v2Colors.primary}>
            {inspectorText}
          </V2Text>
        </View>
      </View>

      <Animated.View style={{ opacity: reduced ? 1 : rise }}>
        <View style={styles.rackGrid}>
          {Array.from({ length: totalLayers }, (_unused, index) => {
            const tone = toneFor(index);
            const cellLabel = `${String(index).padStart(2, '0')}`;
            return (
              <View key={index} style={{ padding: 3, width: `${100 / columns}%` }}>
                <Pressable
                  accessibilityLabel={`Layer ${index}, ${ownerFor(index)}`}
                  accessibilityRole="button"
                  onPress={(): void => setSelectedLayer(index)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: TONE_SWATCH[tone],
                    borderRadius: v2Radius.sm,
                    height: 36,
                    justifyContent: 'center',
                  }}
                >
                  <V2Text variant="mono-sm" color={TONE_TEXT[tone]}>
                    {cellLabel}
                  </V2Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------- packet mesh */

export function PacketMesh({ height = 112 }: { height?: number }): ReactElement {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', width: '100%' }}>
      <TraceCanvas
        flow
        height={height}
        series={[
          {
            points: [
              [10, 60],
              [110, 60],
              [110, 25],
              [230, 25],
            ],
            color: v2Colors.secondary,
            width: 2.5,
            baseColor: v2Colors.outlineVariant,
            dashed: true,
          },
          {
            points: [
              [10, 60],
              [110, 60],
              [110, 95],
              [230, 95],
            ],
            color: v2Colors.warning,
            width: 2.5,
            baseColor: v2Colors.outlineVariant,
            dashed: true,
          },
        ]}
        viewHeight={120}
        viewWidth={240}
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
      >
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: v2Colors.primary,
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gaugeCenter: {
    alignItems: 'center',
    gap: 2,
  },
  inspector: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    paddingHorizontal: v2Space.md,
    paddingVertical: 2,
  },
  layerChip: {
    alignItems: 'center',
    borderRadius: v2Radius.sm,
    flex: 1,
    height: 24,
    justifyContent: 'center',
  },
  layerStrip: {
    gap: v2Space.sm,
  },
  layerStripHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  layerStripRow: {
    flexDirection: 'row',
    gap: 4,
  },
  legend: {
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.xl,
    paddingTop: v2Space.sm,
  },
  legendItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.sm,
  },
  rack: {
    gap: v2Space.lg,
  },
  rackGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -2,
  },
  rackHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
    justifyContent: 'space-between',
  },
});
