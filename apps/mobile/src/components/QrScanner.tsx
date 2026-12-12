import { useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { V2Text, v2Colors, v2Radius, v2Space, withAlpha } from '@ai-upcycler/ui';

export interface QrScannerProps {
  onScan: (value: string) => void;
  /** Camera/QR native module is injected at the app boundary; mock masters can omit it. */
  captureQr?: () => Promise<string | null>;
  disabled?: boolean;
}

export default function QrScanner({
  onScan,
  captureQr,
  disabled = false,
}: QrScannerProps): ReactElement {
  const [manualValue, setManualValue] = useState<string>('');
  const [scanning, setScanning] = useState<boolean>(false);

  const handleCapture = async (): Promise<void> => {
    if (captureQr === undefined) {
      return;
    }
    setScanning(true);
    try {
      const value = await captureQr();
      if (value !== null) {
        onScan(value);
      }
    } finally {
      setScanning(false);
    }
  };

  const canSubmit = !disabled && manualValue.trim().length > 0;

  return (
    <View style={styles.container}>
      <V2Text variant="label-md" color={v2Colors.onSurfaceVariant}>
        MASTER PAIRING CODE
      </V2Text>
      <TextInput
        accessibilityLabel="Pairing code from master"
        autoCapitalize="none"
        onChangeText={setManualValue}
        placeholder="Paste or scan the QR code contents"
        placeholderTextColor={v2Colors.outline}
        style={styles.input}
        value={manualValue}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Use entered pairing code"
        disabled={!canSubmit}
        onPress={(): void => onScan(manualValue.trim())}
        style={({ pressed }) => [
          styles.button,
          !canSubmit && styles.buttonDisabled,
          pressed && canSubmit && styles.pressed,
        ]}
      >
        <Text style={styles.buttonText}>Use pairing code</Text>
      </Pressable>
      {captureQr !== undefined && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scan master QR with camera"
          disabled={disabled || scanning}
          onPress={(): void => {
            void handleCapture();
          }}
          style={({ pressed }) => [
            styles.secondaryButton,
            (disabled || scanning) && styles.buttonDisabled,
            pressed && !disabled && !scanning && styles.pressed,
          ]}
        >
          <Text style={styles.secondaryButtonText}>{scanning ? 'Scanning…' : 'Scan QR with camera'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: v2Colors.primary,
    borderRadius: v2Radius.base,
    justifyContent: 'center',
    marginTop: v2Space.md,
    minHeight: 44,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: v2Colors.onPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  container: {
    gap: v2Space.sm,
    marginTop: v2Space.lg,
  },
  input: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    color: v2Colors.onSurface,
    minHeight: 48,
    paddingHorizontal: v2Space.md,
  },
  pressed: {
    opacity: 0.85,
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: withAlpha(v2Colors.primary, 0.35),
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: v2Space.sm,
    minHeight: 44,
  },
  secondaryButtonText: {
    color: v2Colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
});
