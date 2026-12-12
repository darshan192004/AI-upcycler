import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useEnterAnimation, usePulse, useReducedMotion } from './motion';
import { v2Colors, v2Radius, v2Space, v2Type, withAlpha, type V2TypeVariant } from './tokens';

/* ------------------------------------------------------------------ text */

export interface V2TextProps {
  variant?: V2TypeVariant;
  color?: string;
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  selectable?: boolean;
  accessibilityRole?: 'text' | 'header' | 'alert';
  accessibilityLabel?: string;
}

/** Text bound to the V2 type ramp so both shells share one typographic voice. */
export function V2Text({
  variant = 'body-md',
  color = v2Colors.onSurface,
  children,
  style,
  numberOfLines,
  selectable,
  accessibilityRole,
  accessibilityLabel,
}: V2TextProps): ReactElement {
  return (
    <Text
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      numberOfLines={numberOfLines}
      selectable={selectable}
      style={[v2Type[variant], { color }, style]}
    >
      {children}
    </Text>
  );
}

/* ----------------------------------------------------------------- cards */

export interface DotMatrixProps {
  spacing?: number;
  dotSize?: number;
  color?: string;
}

/**
 * The design's `dot-matrix` texture. React Native has no radial-gradient repeat,
 * so the grid is painted as a sparse field of hairline dots. It re-renders once
 * after layout with the measured size.
 */
export function DotMatrix({
  spacing = 16,
  dotSize = 1.5,
  color = v2Colors.outlineVariant,
}: DotMatrixProps): ReactElement | null {
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const handleLayout = (event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== size.width || height !== size.height) {
      setSize({ width, height });
    }
  };

  const columns = size.width > 0 ? Math.floor(size.width / spacing) : 0;
  const rows = size.height > 0 ? Math.floor(size.height / spacing) : 0;
  const dots: ReactElement[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      dots.push(
        <View
          key={`${row}-${column}`}
          style={{
            position: 'absolute',
            left: column * spacing + spacing / 2,
            top: row * spacing + spacing / 2,
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            backgroundColor: color,
          }}
        />,
      );
    }
  }

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={handleLayout}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      {dots}
    </View>
  );
}

export interface SurfaceProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  dotMatrix?: boolean;
  dotSpacing?: number;
  enterDelayMs?: number;
  accessibilityLabel?: string;
}

/** `surface-enter` card shell used by every V2 panel. */
export function Surface({
  children,
  style,
  padded = true,
  dotMatrix = false,
  dotSpacing = 16,
  enterDelayMs = 0,
  accessibilityLabel,
}: SurfaceProps): ReactElement {
  const enter = useEnterAnimation(enterDelayMs);
  return (
    <Animated.View
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.surface,
        padded && { padding: v2Space.lg },
        enter,
        style,
      ]}
    >
      {dotMatrix && <DotMatrix spacing={dotSpacing} />}
      {children}
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- chrome */

export interface PillProps {
  label: string;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  dotColor?: string;
  pulse?: boolean;
  mono?: boolean;
}

export function Pill({
  label,
  color = v2Colors.onSurface,
  backgroundColor = v2Colors.surfaceCard,
  borderColor = v2Colors.outlineVariant,
  dotColor,
  pulse = false,
  mono = true,
}: PillProps): ReactElement {
  return (
    <View style={[styles.pill, { backgroundColor, borderColor }]}>
      {dotColor !== undefined && <StatusDot color={dotColor} pulse={pulse} size={7} />}
      <V2Text variant={mono ? 'mono-sm' : 'label-md'} color={color}>
        {label}
      </V2Text>
    </View>
  );
}

export interface StatusDotProps {
  color?: string;
  size?: number;
  pulse?: boolean;
}

export function StatusDot({
  color = v2Colors.primary,
  size = 8,
  pulse = false,
}: StatusDotProps): ReactElement {
  const reduced = useReducedMotion();
  const opacity = usePulse(reduced);
  const dot = { width: size, height: size, borderRadius: size / 2, backgroundColor: color };
  if (!pulse) return <View style={dot} />;
  return <Animated.View style={[dot, { opacity }]} />;
}

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  accessibilityLabel?: string;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  accessibilityLabel,
  icon,
  style,
}: ButtonProps): ReactElement {
  const palette = BUTTON_PALETTES[variant];
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        palette.frame,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
        style,
      ]}
    >
      {icon}
      <V2Text variant="label-md" color={palette.text}>
        {label}
      </V2Text>
    </Pressable>
  );
}

const BUTTON_PALETTES = {
  primary: {
    frame: { backgroundColor: v2Colors.primary, borderColor: v2Colors.primary },
    text: v2Colors.onPrimary,
  },
  secondary: {
    frame: {
      backgroundColor: v2Colors.surfaceElevated,
      borderColor: v2Colors.outlineVariant,
    },
    text: v2Colors.onSurface,
  },
  danger: {
    frame: {
      backgroundColor: v2Colors.errorContainer,
      borderColor: withAlpha(v2Colors.error, 0.4),
    },
    text: v2Colors.onErrorContainer,
  },
  ghost: {
    frame: { backgroundColor: 'transparent', borderColor: 'transparent' },
    text: v2Colors.onSurfaceVariant,
  },
} as const;

/* --------------------------------------------------------------- meters */

export interface MeterProps {
  value: number;
  color?: string;
  trackColor?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

/** Horizontal telemetry meter (RAM, CPU, context fill). */
export function Meter({
  value,
  color = v2Colors.primary,
  trackColor = v2Colors.surfaceElevated,
  height = 6,
  style,
}: MeterProps): ReactElement {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={[styles.meterTrack, { height, backgroundColor: trackColor }, style]}
    >
      <View style={{ width: `${clamped * 100}%`, height: '100%', backgroundColor: color }} />
    </View>
  );
}

export interface MetricRowProps {
  label: string;
  value: string;
  valueColor?: string;
  style?: StyleProp<ViewStyle>;
}

export function MetricRow({
  label,
  value,
  valueColor = v2Colors.onSurface,
  style,
}: MetricRowProps): ReactElement {
  return (
    <View style={[styles.metricRow, style]}>
      <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
        {label}
      </V2Text>
      <V2Text variant="mono-sm" color={valueColor}>
        {value}
      </V2Text>
    </View>
  );
}

export interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function SectionHeading({
  title,
  subtitle,
  trailing,
  style,
}: SectionHeadingProps): ReactElement {
  return (
    <View style={[styles.sectionHeading, style]}>
      <View style={styles.sectionHeadingText}>
        <V2Text variant="headline-md">{title}</V2Text>
        {subtitle !== undefined && (
          <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
            {subtitle}
          </V2Text>
        )}
      </View>
      {trailing}
    </View>
  );
}

/** A soft flash used when a metric changes (e.g. Pulse Test). */
export function useFlash(duration = 420): Animated.Value {
  const value = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const animation = Animated.sequence([
      Animated.timing(value, { toValue: 1, duration: duration / 2, useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration: duration / 2, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [duration, value]);
  return value;
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: v2Space.lg,
    paddingVertical: v2Space.xs,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  meterTrack: {
    borderRadius: v2Radius.full,
    overflow: 'hidden',
    width: '100%',
  },
  metricRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  pill: {
    alignItems: 'center',
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    minHeight: 26,
    paddingHorizontal: v2Space.md,
    paddingVertical: 2,
  },
  sectionHeading: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: v2Space.md,
    justifyContent: 'space-between',
  },
  sectionHeadingText: {
    flexShrink: 1,
    gap: v2Space.xs,
  },
  surface: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
});
