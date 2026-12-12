import { Platform, type TextStyle } from 'react-native';

/**
 * Design tokens lifted from the Stitch "AI-Upcycler Studio" V2 designs.
 * Both the desktop (React Native Windows) and mobile (React Native Android)
 * apps consume these tokens so the two shells stay visually identical.
 */
export const v2Colors = {
  surface: '#090B0A',
  surfaceSidebar: '#0D100F',
  surfaceCard: '#121715',
  surfaceElevated: '#181F1B',
  surfaceHover: '#1E2722',
  onSurface: '#F3F6F2',
  onSurfaceVariant: '#9AA69E',
  outline: '#5A655E',
  outlineVariant: '#252E28',
  primary: '#B8F36B',
  onPrimary: '#102000',
  primaryContainer: '#203700',
  onPrimaryContainer: '#D3FF98',
  secondary: '#69D6B0',
  onSecondary: '#002117',
  secondaryContainer: '#003829',
  onSecondaryContainer: '#BBFFE3',
  success: '#65D995',
  onSuccess: '#002110',
  successContainer: '#0D2B1B',
  onSuccessContainer: '#A7F3C4',
  warning: '#F2BD66',
  onWarning: '#261900',
  warningContainer: '#2D210B',
  onWarningContainer: '#FDE2B0',
  error: '#F07878',
  onError: '#410007',
  errorContainer: '#331414',
  onErrorContainer: '#FFDAD8',
} as const;

export const v2Radius = {
  sm: 4,
  base: 8,
  md: 12,
  lg: 16,
  full: 9999,
} as const;

export const v2Space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  section: 32,
  page: 24,
} as const;

/** Convert a hex token to an rgba string (the designs use `/50` alpha borders). */
export function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((part) => `${part}${part}`)
          .join('')
      : clean;
  const red = Number.parseInt(full.slice(0, 2), 16);
  const green = Number.parseInt(full.slice(2, 4), 16);
  const blue = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

const monoFamily =
  Platform.select({
    android: 'monospace',
    ios: 'Menlo',
    windows: 'Consolas',
    default: 'monospace',
  }) ?? 'monospace';

const bodyFamily =
  Platform.select({
    android: 'sans-serif',
    ios: 'System',
    windows: 'Segoe UI',
    default: 'System',
  }) ?? 'System';

const displayFamily =
  Platform.select({
    android: 'sans-serif',
    ios: 'System',
    windows: 'Segoe UI Semibold',
    default: 'System',
  }) ?? 'System';

export const v2Fonts = {
  display: displayFamily,
  headline: displayFamily,
  title: bodyFamily,
  body: bodyFamily,
  label: bodyFamily,
  mono: monoFamily,
} as const;

type TypeToken = Pick<TextStyle, 'fontSize' | 'lineHeight' | 'letterSpacing' | 'fontWeight'> & {
  fontFamily: string;
};

/** Type ramp exactly as specified by the Stitch design bundle. */
export const v2Type = {
  'display-lg': {
    fontFamily: displayFamily,
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -0.75,
    fontWeight: '700',
  },
  'display-lg-mobile': {
    fontFamily: displayFamily,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
    fontWeight: '700',
  },
  'headline-lg': {
    fontFamily: displayFamily,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.4,
    fontWeight: '600',
  },
  'headline-lg-mobile': {
    fontFamily: displayFamily,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.25,
    fontWeight: '600',
  },
  'headline-md': {
    fontFamily: displayFamily,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.2,
    fontWeight: '600',
  },
  'title-lg': {
    fontFamily: bodyFamily,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.1,
    fontWeight: '600',
  },
  'title-md': {
    fontFamily: bodyFamily,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: '600',
  },
  'body-lg': {
    fontFamily: bodyFamily,
    fontSize: 15,
    lineHeight: 23,
    letterSpacing: 0,
    fontWeight: '400',
  },
  'body-md': {
    fontFamily: bodyFamily,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0,
    fontWeight: '400',
  },
  'body-sm': {
    fontFamily: bodyFamily,
    fontSize: 12,
    lineHeight: 18,
    letterSpacing: 0.1,
    fontWeight: '400',
  },
  'label-lg': {
    fontFamily: bodyFamily,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.1,
    fontWeight: '600',
  },
  'label-md': {
    fontFamily: bodyFamily,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    fontWeight: '500',
  },
  'label-sm': {
    fontFamily: bodyFamily,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.3,
    fontWeight: '500',
  },
  'mono-md': {
    fontFamily: monoFamily,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0,
    fontWeight: '500',
  },
  'mono-sm': {
    fontFamily: monoFamily,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.1,
    fontWeight: '500',
  },
} as const satisfies Record<string, TypeToken>;

export type V2TypeVariant = keyof typeof v2Type;

/** Motion contract shared by every V2 surface (milliseconds). */
export const v2Motion = {
  stateChange: 120,
  surfaceEnter: 240,
  surfaceExit: 160,
  telemetryPulse: 1800,
  gaugeSweep: 900,
  traceDraw: 800,
  oscilloscopeDraw: 950,
  barRise: 500,
  packetFlow: 1100,
} as const;
