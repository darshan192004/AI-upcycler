import { useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import {
  applyRoleTransition,
  listDevices,
  switchDeviceRole,
  unpairDevice,
  type ClusterState,
  type DeviceRemovalCommand,
  type RuntimeController,
} from '@ai-upcycler/engine-client';
import { DeviceList, type DeviceListRole } from '@ai-upcycler/ui';

export interface MasterScreenProps {
  state: ClusterState;
  onStateChange: (state: ClusterState) => void;
  runtime: RuntimeController;
  onRemoval?: (command: DeviceRemovalCommand) => void;
}

export default function MasterScreen({
  state,
  onStateChange,
  runtime,
  onRemoval,
}: MasterScreenProps): ReactElement {
  const [message, setMessage] = useState<string>('');
  const devices = listDevices(state);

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
