import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  type ViewStyle,
} from 'react-native';
import { v2Motion } from './tokens';

const SURFACE_ENTER = Easing.bezier(0.16, 1, 0.3, 1);
const STATE_CHANGE = Easing.bezier(0.2, 0, 0, 1);

/**
 * Tracks the OS "reduce motion" setting. All V2 motion helpers read this so a
 * single platform toggle disables entrance, pulse, sweep and trace animation.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    if (typeof AccessibilityInfo.isReduceMotionEnabled === 'function') {
      AccessibilityInfo.isReduceMotionEnabled()
        .then((enabled) => {
          if (mounted) setReduced(enabled);
        })
        .catch(() => undefined);
    }
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled: boolean) => setReduced(enabled),
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}

export type EnterAnimation = Animated.WithAnimatedValue<ViewStyle>;

/**
 * The design's `surfaceEnter` keyframe: fade in while rising 8px over 240ms.
 * Callers can stagger cards with `delayMs` (design delays 40/80/120ms).
 */
export function useEnterAnimation(delayMs = 0): EnterAnimation {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(reduced ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) {
      value.setValue(1);
      return;
    }
    const animation = Animated.timing(value, {
      toValue: 1,
      duration: v2Motion.surfaceEnter,
      delay: delayMs,
      easing: SURFACE_ENTER,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delayMs, reduced, value]);

  return {
    opacity: value,
    transform: [
      {
        translateY: value.interpolate({
          inputRange: [0, 1],
          outputRange: [8, 0],
        }),
      },
    ],
  };
}

export type OpacityAnimation = Animated.Value;

/** The design's `telemetryPulse` keyframe: 1800ms opacity loop, 1 → 0.4. */
export function usePulse(reducedMotion?: boolean): OpacityAnimation {
  const localReduced = useReducedMotion();
  const reduced = reducedMotion ?? localReduced;
  const value = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduced) {
      value.setValue(1);
      return;
    }
    const half = v2Motion.telemetryPulse / 2;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 0.4,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 1,
          duration: half,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, value]);

  return value;
}

export type SweepAnimation = Animated.Value;

/**
 * Drives gauge sweeps, trace draw-on, bar rises and packet flow. Animates from
 * 0 to `to` once; reduced motion jumps straight to the settled frame.
 */
export function useSweep(
  to: number,
  duration: number = v2Motion.gaugeSweep,
  delayMs = 0,
): SweepAnimation {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(reduced ? to : 0)).current;

  useEffect(() => {
    if (reduced) {
      value.setValue(to);
      return;
    }
    const animation = Animated.timing(value, {
      toValue: to,
      duration,
      delay: delayMs,
      easing: SURFACE_ENTER,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delayMs, duration, reduced, to, value]);

  return value;
}

/** Continuous 0 → 1 loop used by the cluster mesh packet flow. */
export function useFlowLoop(reducedMotion?: boolean): SweepAnimation {
  const localReduced = useReducedMotion();
  const reduced = reducedMotion ?? localReduced;
  const value = useRef(new Animated.Value(reduced ? 0.5 : 0)).current;

  useEffect(() => {
    if (reduced) {
      value.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration: v2Motion.packetFlow,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, value]);

  return value;
}

/** Shared press feedback: the design's `active:scale-[0.98]`. */
export const pressScale = { scale: 0.98 } as const;

export { STATE_CHANGE };
