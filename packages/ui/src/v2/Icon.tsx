import type { ReactElement } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { v2Colors } from './tokens';

export type V2IconName =
  | 'monitoring'
  | 'terminal'
  | 'deployed_code'
  | 'hub'
  | 'api'
  | 'settings'
  | 'speed'
  | 'power'
  | 'lan'
  | 'qr'
  | 'plus'
  | 'image'
  | 'chat'
  | 'box'
  | 'openWindow'
  | 'receipt'
  | 'folder'
  | 'copy'
  | 'search'
  | 'refresh'
  | 'stop';

/** Absolute-positioned bar between two points — the stroke primitive for glyphs. */
export function iconEdge(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  color: string,
): ViewStyle {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return {
    position: 'absolute',
    width: len,
    height: thickness,
    borderRadius: thickness / 2,
    backgroundColor: color,
    left: (x1 + x2) / 2 - len / 2,
    top: (y1 + y2) / 2 - thickness / 2,
    transform: [{ rotate: `${angle}deg` }],
  };
}

export interface V2IconProps {
  name: V2IconName;
  size?: number;
  color?: string;
}

const GEAR_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * Geometric stand-in for Material Symbols, drawn with plain Views so the icons
 * render identically on React Native Windows and Android without a font asset.
 */
export default function V2Icon({
  name,
  size = 20,
  color = v2Colors.onSurfaceVariant,
}: V2IconProps): ReactElement {
  const stroke = Math.max(1.4, Math.round(size * 0.085));

  switch (name) {
    case 'monitoring': {
      // Ascending bars with a trend line over their tops (reference glyph).
      const barXs = [0.08, 0.32, 0.56, 0.8];
      const barHs = [0.34, 0.48, 0.62, 0.82];
      const topPoints = barXs.map((x, i) => [x + 0.065, 0.92 - barHs[i]! * 0.72 - 0.06] as const);
      return (
        <View style={{ width: size, height: size }}>
          {barXs.map((x, i) => (
            <View
              key={x}
              style={{
                position: 'absolute',
                left: size * x,
                bottom: size * 0.06,
                width: size * 0.13,
                height: size * 0.72 * barHs[i]!,
                borderRadius: 1,
                backgroundColor: color,
              }}
            />
          ))}
          {topPoints.slice(0, -1).map((point, i) => {
            const next = topPoints[i + 1]!;
            return (
              <View
                key={i}
                style={iconEdge(
                  point[0]! * size,
                  point[1]! * size,
                  next[0]! * size,
                  next[1]! * size,
                  stroke,
                  color,
                )}
              />
            );
          })}
        </View>
      );
    }
    case 'terminal':
      // Terminal window: `>_` strokes inside a rounded-rect frame (reference glyph).
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: size * 0.9,
              height: size * 0.68,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.14,
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.26,
              top: size * 0.38,
              width: size * 0.3,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: '45deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.26,
              top: size * 0.58,
              width: size * 0.3,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: '-45deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.54,
              top: size * 0.66,
              width: size * 0.28,
              height: stroke,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case 'deployed_code':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: size * 0.8,
              height: size * 0.8,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.12,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: size * 0.3,
                height: size * 0.3,
                borderWidth: stroke,
                borderColor: color,
                transform: [{ rotate: '45deg' }],
              }}
            />
          </View>
        </View>
      );
    case 'hub': {
      // Five-node pentagon hub with spokes (reference glyph).
      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.36;
      const nodes = Array.from({ length: 5 }, (_unused, i) => {
        const angle = ((-90 + i * 72) * Math.PI) / 180;
        return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r] as const;
      });
      return (
        <View style={{ width: size, height: size }}>
          {nodes.map(([x, y], i) => (
            <View key={i} style={iconEdge(cx, cy, x, y, Math.max(1, stroke * 0.7), color)} />
          ))}
          {nodes.map(([x, y], i) => (
            <View
              key={`n-${i}`}
              style={{
                position: 'absolute',
                left: x - size * 0.09,
                top: y - size * 0.09,
                width: size * 0.18,
                height: size * 0.18,
                borderRadius: size * 0.09,
                borderWidth: stroke,
                borderColor: color,
                backgroundColor: color,
              }}
            />
          ))}
          <View
            style={{
              position: 'absolute',
              left: cx - size * 0.1,
              top: cy - size * 0.1,
              width: size * 0.2,
              height: size * 0.2,
              borderRadius: size * 0.1,
              backgroundColor: color,
            }}
          />
        </View>
      );
    }
    case 'api': {
      // Four-diamond sparkle with centre dot (reference Loopback API glyph).
      const cx = size / 2;
      const cy = size / 2;
      const off = size * 0.3;
      const diamond = (x: number, y: number, d: number, fill: boolean, key: string) => (
        <View
          key={key}
          style={{
            position: 'absolute',
            left: x - d / 2,
            top: y - d / 2,
            width: d,
            height: d,
            backgroundColor: fill ? color : 'transparent',
            borderWidth: fill ? 0 : stroke * 0.8,
            borderColor: color,
            transform: [{ rotate: '45deg' }],
          }}
        />
      );
      return (
        <View style={{ width: size, height: size }}>
          {diamond(cx, cy - off, size * 0.2, false, 'n')}
          {diamond(cx, cy + off, size * 0.2, false, 's')}
          {diamond(cx - off, cy, size * 0.2, false, 'w')}
          {diamond(cx + off, cy, size * 0.2, false, 'e')}
          {diamond(cx, cy, size * 0.16, true, 'c')}
        </View>
      );
    }
    case 'box': {
      // Isometric cube: pointy-top hexagon + centre Y to alternating vertices.
      const cx = size / 2;
      const cy = size * 0.52;
      const r = size * 0.42;
      const verts = [90, 30, -30, -90, -150, 150].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        return [cx + Math.cos(rad) * r, cy - Math.sin(rad) * r] as const;
      });
      return (
        <View style={{ width: size, height: size }}>
          {verts.map((point, i) => {
            const next = verts[(i + 1) % verts.length]!;
            return <View key={`e-${i}`} style={iconEdge(point[0], point[1], next[0], next[1], stroke, color)} />;
          })}
          {[0, 2, 4].map((vi) => {
            const point = verts[vi]!;
            return <View key={`i-${vi}`} style={iconEdge(cx, cy, point[0], point[1], stroke, color)} />;
          })}
        </View>
      );
    }
    case 'openWindow':
      // Window frame with a play chevron (header "Open Workbench" glyph).
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: size * 0.94,
              height: size * 0.72,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.12,
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.34,
              top: size * 0.34,
              width: size * 0.34,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: '45deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.34,
              top: size * 0.58,
              width: size * 0.34,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: '-45deg' }],
            }}
          />
        </View>
      );
    case 'settings':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: size * 0.54,
              height: size * 0.54,
              borderRadius: size * 0.27,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={{
              width: size * 0.16,
              height: size * 0.16,
              borderRadius: size * 0.08,
              backgroundColor: color,
            }}
          />
          {GEAR_ANGLES.map((angle) => {
            const radians = (angle * Math.PI) / 180;
            return (
              <View
                key={angle}
                style={{
                  position: 'absolute',
                  width: stroke,
                  height: size * 0.16,
                  borderRadius: 1,
                  backgroundColor: color,
                  left: size / 2 - stroke / 2 + Math.sin(radians) * size * 0.4,
                  top: size / 2 - size * 0.08 - Math.cos(radians) * size * 0.4,
                  transform: [{ rotate: `${angle}deg` }],
                }}
              />
            );
          })}
        </View>
      );
    case 'speed':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: size * 0.72,
              height: size * 0.72,
              borderRadius: size * 0.36,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: size * 0.3,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              left: size * 0.52,
              top: size * 0.36,
              transform: [{ rotate: '-38deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: size * 0.12,
              height: size * 0.12,
              borderRadius: size * 0.06,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case 'power':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: size * 0.64,
              height: size * 0.64,
              borderRadius: size * 0.32,
              borderWidth: stroke,
              borderColor: color,
              marginTop: size * 0.08,
            }}
          />
          <View
            style={{
              position: 'absolute',
              top: size * 0.02,
              width: stroke,
              height: size * 0.4,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case 'lan':
      return (
        <View style={[styles.row, { width: size, height: size, gap: size * 0.06 }]}>
          <View
            style={{
              width: size * 0.2,
              height: size * 0.2,
              borderRadius: size * 0.1,
              backgroundColor: color,
            }}
          />
          <View style={{ flex: 1, gap: size * 0.16 }}>
            <View style={{ height: stroke, borderRadius: stroke, backgroundColor: color }} />
            <View style={{ height: stroke, borderRadius: stroke, backgroundColor: color }} />
          </View>
          <View
            style={{
              width: size * 0.2,
              height: size * 0.2,
              borderRadius: size * 0.1,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case 'qr':
      return (
        <View style={{ width: size, height: size }}>
          {[
            { top: 0, left: 0 },
            { top: 0, left: size * 0.58 },
            { top: size * 0.58, left: 0 },
          ].map((position) => (
            <View
              key={`${position.top}-${position.left}`}
              style={{
                position: 'absolute',
                top: position.top,
                left: position.left,
                width: size * 0.42,
                height: size * 0.42,
                borderWidth: stroke,
                borderColor: color,
                borderRadius: 1,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: size * 0.14,
                  height: size * 0.14,
                  backgroundColor: color,
                }}
              />
            </View>
          ))}
          <View
            style={{
              position: 'absolute',
              left: size * 0.66,
              top: size * 0.66,
              width: size * 0.26,
              height: size * 0.26,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case 'plus':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{ position: 'absolute', width: size * 0.62, height: stroke, backgroundColor: color }}
          />
          <View
            style={{ position: 'absolute', width: stroke, height: size * 0.62, backgroundColor: color }}
          />
        </View>
      );
    case 'image':
      return (
        <View
          style={{
            width: size * 0.92,
            height: size * 0.76,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: size * 0.12,
            overflow: 'hidden',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              position: 'absolute',
              left: size * 0.12,
              top: size * 0.1,
              width: size * 0.16,
              height: size * 0.16,
              borderRadius: size * 0.08,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              width: size * 0.62,
              height: size * 0.34,
              marginRight: -size * 0.06,
              marginBottom: -size * 0.1,
              backgroundColor: color,
              opacity: 0.85,
              transform: [{ rotate: '32deg' }],
              alignSelf: 'flex-end',
            }}
          />
        </View>
      );
    case 'chat':
      return (
        <View
          style={{
            width: size * 0.94,
            height: size * 0.72,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: size * 0.2,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: size * 0.1,
          }}
        >
          {[0, 1, 2].map((dot) => (
            <View
              key={dot}
              style={{
                width: size * 0.1,
                height: size * 0.1,
                borderRadius: size * 0.05,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );
    case 'receipt':
      return (
        <View
          style={{
            width: size * 0.72,
            height: size * 0.92,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: size * 0.08,
            justifyContent: 'center',
            gap: size * 0.14,
            paddingHorizontal: size * 0.14,
          }}
        >
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ height: stroke, borderRadius: stroke, backgroundColor: color }} />
          ))}
        </View>
      );
    case 'folder':
      return (
        <View style={{ width: size * 0.98, height: size * 0.8, justifyContent: 'flex-end' }}>
          <View
            style={{
              position: 'absolute',
              left: size * 0.04,
              top: size * 0.08,
              width: size * 0.4,
              height: size * 0.66,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.1,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              width: size * 0.98,
              height: size * 0.66,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.1,
              backgroundColor: v2Colors.surfaceCard,
            }}
          />
        </View>
      );
    case 'copy':
      return (
        <View style={{ width: size, height: size }}>
          <View
            style={{
              position: 'absolute',
              right: size * 0.06,
              top: size * 0.06,
              width: size * 0.68,
              height: size * 0.74,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.12,
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.06,
              bottom: size * 0.06,
              width: size * 0.68,
              height: size * 0.74,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: size * 0.12,
              backgroundColor: v2Colors.surfaceCard,
            }}
          />
        </View>
      );
    case 'search':
      return (
        <View style={{ width: size, height: size }}>
          <View
            style={{
              position: 'absolute',
              left: size * 0.08,
              top: size * 0.08,
              width: size * 0.56,
              height: size * 0.56,
              borderRadius: size * 0.28,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={iconEdge(size * 0.58, size * 0.58, size * 0.92, size * 0.92, stroke * 1.15, color)}
          />
        </View>
      );
    case 'refresh':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              width: size * 0.72,
              height: size * 0.72,
              borderRadius: size * 0.36,
              borderWidth: stroke,
              borderColor: color,
              borderTopColor: 'transparent',
            }}
          />
          <View
            style={{
              position: 'absolute',
              right: size * 0.1,
              top: size * 0.08,
              width: size * 0.2,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: '38deg' }],
            }}
          />
        </View>
      );
    case 'stop':
    default:
      return (
        <View
          style={{
            width: size * 0.62,
            height: size * 0.62,
            borderRadius: size * 0.08,
            backgroundColor: color,
          }}
        />
      );
  }
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
