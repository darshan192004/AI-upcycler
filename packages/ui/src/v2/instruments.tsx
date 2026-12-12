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

  const segmentsFor = (item: TraceSeries): ReactElement[] => {
    const segments: ReactElement[] = [];
    for (let index = 0; index < item.points.length - 1; index += 1) {
      const start = item.points[index]!;
      const end = item.points[index + 1]!;
      const x1 = scaleX(start[0]);
      const y1 = scaleY(start[1]);
      const x2 = scaleX(end[0]);
      const y2 = scaleY(end[1]);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      const thickness = item.width ?? 2;
      segments.push(
        <View
          key={`${index}-${item.color}`}
          style={{
            position: 'absolute',
            left: (x1 + x2) / 2 - length / 2,
            top: (y1 + y2) / 2 - thickness / 2,
            width: length,
            height: thickness,
            borderRadius: thickness / 2,
            backgroundColor: item.baseColor ?? item.color,
            opacity: item.baseColor !== undefined ? 1 : 0,
            transform: [{ rotate: `${angle}rad` }],
          }}
        />,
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
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);
      const thickness = item.width ?? 2;
      segments.push(
        <View
          key={`overlay-${index}-${item.color}`}
          style={{
            position: 'absolute',
            left: (x1 + x2) / 2 - length / 2,
            top: (y1 + y2) / 2 - thickness / 2,
            width: length,
            height: thickness,
            borderRadius: thickness / 2,
            backgroundColor: item.color,
            transform: [{ rotate: `${angle}rad` }],
          }}
        />,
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
        const angle = (index / GAUGE_TICKS) * Math.PI * 2;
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

type LayerTone = 'primary' | 'secondary' | 'warning';

const TONE_TEXT: Record<LayerTone, string> = {
  primary: v2Colors.onPrimary,
  secondary: v2Colors.onSecondary,
  warning: v2Colors.onWarning,
};

const TONE_SWATCH: Record<LayerTone, string> = {
  primary: v2Colors.primary,
  secondary: v2Colors.secondary,
  warning: v2Colors.warning,
};

const LAYER_OWNER: Record<LayerTone, string> = {
  primary: 'Host GPU',
  secondary: 'Pixel 7 Pro',
  warning: 'OnePlus 9 (41.8°C)',
};

function toneForLayer(index: number): LayerTone {
  if (index < 16) return 'primary';
  if (index < 26) return 'secondary';
  return 'warning';
}

export interface TensorLayerRackProps {
  columns?: number;
  initialInspector?: string;
}

/** 32 interactive layer cells with the design's hover inspector readout. */
export function TensorLayerRack({
  columns = 16,
  initialInspector = 'L00–L15: Host Vulkan',
}: TensorLayerRackProps): ReactElement {
  const reduced = useReducedMotion();
  const rise = useSweep(1, v2Motion.barRise);
  const [inspector, setInspector] = useState<string>(initialInspector);

  return (
    <View style={styles.rack}>
      <View style={styles.rackHeader}>
        <View style={{ flexShrink: 1, gap: v2Space.xs }}>
          <V2Text variant="headline-md">32-Layer Tensor Placement</V2Text>
          <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
            Live layer split across Desktop Host &amp; 2 paired Android RPC workers
          </V2Text>
        </View>
        <View style={styles.inspector}>
          <V2Text variant="mono-sm" color={v2Colors.primary}>
            {inspector}
          </V2Text>
        </View>
      </View>

      <Animated.View
        style={{
          opacity: reduced ? 1 : rise,
          transform: [
            {
              scaleY: reduced
                ? 1
                : rise.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }),
            },
          ],
        }}
      >
        <View style={styles.rackGrid}>
          {Array.from({ length: 32 }, (_unused, index) => {
            const tone = toneForLayer(index);
            const cellLabel = `${String(index).padStart(2, '0')}`;
            const cellName = `L${cellLabel} · ${LAYER_OWNER[tone]}`;
            return (
              <View key={index} style={{ padding: 2, width: `${100 / columns}%` }}>
                <Pressable
                  accessibilityLabel={`Layer ${index}, ${LAYER_OWNER[tone]}`}
                  accessibilityRole="button"
                  onPress={(): void => setInspector(cellName)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: withAlpha(TONE_SWATCH[tone], 0.8),
                    borderRadius: v2Radius.sm,
                    height: 32,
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

      <View style={styles.legend}>
        <LegendItem color={v2Colors.primary} label="Host Vulkan (16)" />
        <LegendItem color={v2Colors.secondary} label="Pixel 7 Pro · 36.4°C (10)" />
        <LegendItem color={v2Colors.warning} label="OnePlus 9 · 41.8°C (6)" />
      </View>
    </View>
  );
}

function LegendItem({ color, label }: { color: string; label: string }): ReactElement {
  return (
    <View style={styles.legendItem}>
      <View style={{ backgroundColor: color, borderRadius: 2, height: 10, width: 10 }} />
      <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
        {label}
      </V2Text>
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
