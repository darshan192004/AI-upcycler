import { useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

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

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Master pairing code</Text>
      <TextInput
        accessibilityLabel="Pairing code from master"
        autoCapitalize="none"
        onChangeText={setManualValue}
        placeholder="Paste or scan the QR code contents"
        style={styles.input}
        value={manualValue}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Use entered pairing code"
        disabled={disabled || manualValue.trim().length === 0}
        onPress={(): void => onScan(manualValue.trim())}
        style={styles.button}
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
          style={styles.button}
        >
          <Text style={styles.buttonText}>{scanning ? 'Scanning…' : 'Scan QR with camera'}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: '#5B8CFF',
    borderRadius: 10,
    marginTop: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  container: {
    marginTop: 24,
  },
  input: {
    borderColor: '#D1D5DB',
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
});
