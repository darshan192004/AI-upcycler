import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { v2Colors, v2Fonts } from './tokens';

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
  | 'stop';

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
    case 'monitoring':
      return (
        <View style={[styles.row, { width: size, height: size, alignItems: 'flex-end', gap: size * 0.1 }]}>
          {[0.45, 0.7, 1].map((height) => (
            <View
              key={height}
              style={{
                width: Math.max(2, size * 0.16),
                height: size * 0.72 * height,
                borderRadius: 1,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );
    case 'terminal':
      return (
        <View style={{ width: size, height: size }}>
          <View
            style={{
              position: 'absolute',
              left: size * 0.12,
              top: size * 0.3,
              width: size * 0.34,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: '45deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.12,
              top: size * 0.62,
              width: size * 0.34,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: '-45deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: size * 0.56,
              top: size * 0.8,
              width: size * 0.34,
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
    case 'hub':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={{
              position: 'absolute',
              width: size * 0.58,
              height: size * 0.58,
              borderRadius: size * 0.29,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={{
              width: size * 0.2,
              height: size * 0.2,
              borderRadius: size * 0.1,
              backgroundColor: color,
            }}
          />
          {[
            { top: 0, left: size * 0.41 },
            { top: size * 0.82, left: size * 0.41 },
            { top: size * 0.41, left: 0 },
            { top: size * 0.41, left: size * 0.82 },
          ].map((position) => (
            <View
              key={`${position.top}-${position.left}`}
              style={{
                position: 'absolute',
                top: position.top,
                left: position.left,
                width: size * 0.18,
                height: size * 0.18,
                borderRadius: size * 0.09,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );
    case 'api':
      return (
        <Text
          style={{
            fontFamily: v2Fonts.mono,
            fontSize: size * 0.82,
            lineHeight: size,
            fontWeight: '600',
            color,
          }}
        >
          {'{ }'}
        </Text>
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
