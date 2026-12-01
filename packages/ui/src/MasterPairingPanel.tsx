import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QrCodeView from './QrCodeView';

export interface MasterPairingPanelProps {
  endpoint: string;
  qrValue: string | null;
  otpValue: string | null;
  onGenerateQr: () => void;
  onGenerateOtp: () => void;
  error?: string | null;
  disabled?: boolean;
}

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
      <Text style={styles.heading}>Pair a worker</Text>
      <Text accessibilityLabel="Master LAN endpoint" style={styles.endpoint}>
        Master endpoint: {endpoint}
      </Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Generate mobile worker QR payload"
          disabled={disabled}
          onPress={onGenerateQr}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>Mobile QR payload</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Generate desktop worker one-time code"
          disabled={disabled}
          onPress={onGenerateOtp}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>Desktop one-time code</Text>
        </Pressable>
      </View>
      {qrValue !== null && (
        <View style={styles.codeBlock}>
          <Text style={styles.codeLabel}>Scan this QR code with a mobile worker</Text>
          <QrCodeView value={qrValue} />
          <Text style={styles.fallbackLabel}>If scanning fails, copy this one-time payload:</Text>
          <ScrollView horizontal>
            <Text accessibilityLabel="Mobile worker QR payload" selectable style={styles.code}>
              {qrValue}
            </Text>
          </ScrollView>
        </View>
      )}
      {otpValue !== null && (
        <View style={styles.codeBlock}>
          <Text style={styles.codeLabel}>Read this one-time code to a desktop worker once</Text>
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
      <Text style={styles.note}>
        Codes are shown once. Generating a new code replaces the previous one.
      </Text>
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
    gap: 8,
    marginTop: 12,
  },
  button: {
    backgroundColor: '#1D4ED8',
    borderRadius: 10,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  code: {
    color: '#111827',
    fontFamily: 'monospace',
    fontSize: 12,
  },
  codeBlock: {
    backgroundColor: '#F3F4F6',
    borderRadius: 10,
    marginTop: 12,
    padding: 12,
  },
  codeLabel: {
    color: '#374151',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  endpoint: {
    color: '#6B7280',
    fontSize: 14,
    marginTop: 6,
  },
  fallbackLabel: {
    color: '#374151',
    fontSize: 12,
    marginTop: 10,
  },
  error: {
    color: '#B91C1C',
    fontSize: 14,
    marginTop: 12,
  },
  heading: {
    fontSize: 18,
    fontWeight: '700',
  },
  note: {
    color: '#6B7280',
    fontSize: 12,
    marginTop: 12,
  },
  pressed: {
    opacity: 0.8,
  },
  section: {
    borderBottomColor: '#E5E7EB',
    borderBottomWidth: 1,
    marginBottom: 20,
    paddingBottom: 20,
  },
});
