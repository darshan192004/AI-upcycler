import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QrCodeView from './QrCodeView';
import { V2Text } from './v2/surfaces';
import { v2Colors, v2Fonts, v2Radius, v2Space, withAlpha } from './v2/tokens';

export interface MasterPairingPanelProps {
  endpoint: string;
  qrValue: string | null;
  otpValue: string | null;
  onGenerateQr: () => void;
  onGenerateOtp: () => void;
  error?: string | null;
  disabled?: boolean;
}

/**
 * V2 "Pair Worker" surface. Rendered inside the Cluster Topology canvas and the
 * mobile mixed-tab pairing panel, so it shares the dark studio tokens.
 */
export default function MasterPairingPanel({
  endpoint,
  qrValue,
  otpValue,
  onGenerateQr,
  onGenerateOtp,
  error = null,
  disabled = false,
}: MasterPairingPanelProps): ReactElement {
  return (
    <View style={styles.section}>
      <V2Text variant="headline-md">Pair a worker</V2Text>
      <View accessibilityLabel="Master LAN endpoint" style={styles.endpointPill}>
        <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
          MASTER ENDPOINT
        </V2Text>
        <V2Text variant="mono-sm" color={v2Colors.primary}>
          {endpoint}
        </V2Text>
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Generate mobile worker QR payload"
          disabled={disabled}
          onPress={onGenerateQr}
          style={({ pressed }) => [
            styles.primaryButton,
            disabled && styles.disabled,
            pressed && !disabled && styles.pressed,
          ]}
        >
          <Text style={styles.primaryButtonText}>Mobile QR payload</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Generate desktop worker one-time code"
          disabled={disabled}
          onPress={onGenerateOtp}
          style={({ pressed }) => [
            styles.secondaryButton,
            disabled && styles.disabled,
            pressed && !disabled && styles.pressed,
          ]}
        >
          <Text style={styles.secondaryButtonText}>Desktop one-time code</Text>
        </Pressable>
      </View>

      {qrValue !== null && (
        <View style={styles.codeBlock}>
          <V2Text variant="label-md" color={v2Colors.onSurfaceVariant}>
            Scan this QR code with a mobile worker
          </V2Text>
          <QrCodeView value={qrValue} />
          <V2Text variant="label-sm" color={v2Colors.onSurfaceVariant}>
            If scanning fails, copy this one-time payload:
          </V2Text>
          <ScrollView horizontal>
            <Text accessibilityLabel="Mobile worker QR payload" selectable style={styles.code}>
              {qrValue}
            </Text>
          </ScrollView>
        </View>
      )}

      {otpValue !== null && (
        <View style={styles.codeBlock}>
          <V2Text variant="label-md" color={v2Colors.onSurfaceVariant}>
            Read this one-time code to a desktop worker once
          </V2Text>
          <ScrollView horizontal>
            <Text
              accessibilityLabel="Desktop worker one-time code"
              selectable
              style={styles.code}
            >
              {otpValue}
            </Text>
          </ScrollView>
        </View>
      )}

      <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
        Codes are shown once. Generating a new code replaces the previous one.
      </V2Text>
      {error !== null && error.length > 0 && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
    marginTop: v2Space.md,
  },
  code: {
    color: v2Colors.onSurface,
    fontFamily: v2Fonts.mono,
    fontSize: 12,
    lineHeight: 18,
  },
  codeBlock: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    gap: v2Space.sm,
    marginTop: v2Space.md,
    padding: v2Space.md,
  },
  disabled: {
    opacity: 0.45,
  },
  endpointPill: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
    marginTop: v2Space.sm,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.xs,
  },
  error: {
    color: v2Colors.onErrorContainer,
    fontSize: 14,
    marginTop: v2Space.md,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: v2Colors.primary,
    borderRadius: v2Radius.base,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: v2Space.lg,
  },
  primaryButtonText: {
    color: v2Colors.onPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: withAlpha(v2Colors.primary, 0.4),
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: v2Space.lg,
  },
  secondaryButtonText: {
    color: v2Colors.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  section: {
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    gap: v2Space.xs,
    marginBottom: v2Space.xl,
    paddingBottom: v2Space.xl,
  },
});
