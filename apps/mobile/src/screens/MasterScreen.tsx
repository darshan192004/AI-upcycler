import { useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import {
  applyRoleTransition,
  createMasterPairing,
  createPairingId,
  listDevices,
  MasterPairingError,
  registerMasterPairingSession,
  switchDeviceRole,
  unpairDevice,
  type ClusterState,
  type DeviceRemovalCommand,
  type RuntimeController,
} from '@ai-upcycler/engine-client';
import type { PairingKind } from '@ai-upcycler/protocol';
import { DeviceList, MasterPairingPanel, type DeviceListRole } from '@ai-upcycler/ui';

export interface MasterScreenProps {
  state: ClusterState;
  onStateChange: (state: ClusterState) => void;
  runtime: RuntimeController;
  /** LAN address workers use to reach this master, including an explicit port. */
  masterEndpoint: string;
  pairingTtlMs?: number;
  onRemoval?: (command: DeviceRemovalCommand) => void;
}

export default function MasterScreen({
  state,
  onStateChange,
  runtime,
  masterEndpoint,
  pairingTtlMs = 120_000,
  onRemoval,
}: MasterScreenProps): ReactElement {
  const [message, setMessage] = useState<string>('');
  const [qrValue, setQrValue] = useState<string | null>(null);
  const [otpValue, setOtpValue] = useState<string | null>(null);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const devices = listDevices(state);

  const handleGeneratePairing = (kind: PairingKind): void => {
    void (async (): Promise<void> => {
      try {
        const result = await createMasterPairing({
          id: createPairingId(kind),
          kind,
          endpoint: masterEndpoint,
          ttlMs: pairingTtlMs,
        });
        onStateChange(registerMasterPairingSession(state, result.record));
        if (kind === 'qr') {
          setQrValue(result.displayValue);
          setOtpValue(null);
        } else {
          setOtpValue(result.displayValue);
          setQrValue(null);
        }
        setPairingError(null);
      } catch (error) {
        setPairingError(
          error instanceof MasterPairingError
            ? error.message
            : 'A pairing code could not be created. Try again.',
        );
      }
    })();
  };

  const handleRoleChange = (deviceId: string, role: DeviceListRole): void => {
    const result = switchDeviceRole(state, deviceId, role);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    void (async (): Promise<void> => {
      try {
        await applyRoleTransition(runtime, result.transition);
        onStateChange(result.state);
        setMessage(
          `Role updated. Runtimes unloaded: ${result.transition.unload.join(', ') || 'none'}; restarted: ${result.transition.restart.join(', ') || 'none'}.`,
        );
      } catch {
        setMessage('The runtime could not be restarted. The device role was not changed.');
      }
    })();
  };

  const handleUnpair = (deviceId: string): void => {
    const result = unpairDevice(state, deviceId);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    onRemoval?.(result.removal);
    onStateChange(result.state);
    setMessage('Device unpaired and its pairing token revoked.');
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <MasterPairingPanel
        endpoint={masterEndpoint}
        otpValue={otpValue}
        qrValue={qrValue}
        error={pairingError}
        onGenerateOtp={(): void => handleGeneratePairing('otp')}
        onGenerateQr={(): void => handleGeneratePairing('qr')}
      />
      <Text style={styles.title}>Paired devices</Text>
      <Text style={styles.hint}>{devices.length} device(s) in this cluster.</Text>
      <DeviceList
        devices={devices}
        disabled={false}
        onRoleChange={handleRoleChange}
        onUnpair={handleUnpair}
      />
      {message.length > 0 && (
        <Text accessibilityRole="alert" style={styles.message}>
          {message}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
  },
  hint: {
    color: '#6B7280',
    fontSize: 15,
    marginTop: 6,
  },
  message: {
    color: '#1D4ED8',
    fontSize: 15,
    marginTop: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
});
