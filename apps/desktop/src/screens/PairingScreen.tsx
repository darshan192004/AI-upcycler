import { useState, type ReactElement } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import OtpForm from '../components/OtpForm';
import { clearCredential, type WindowsSecretStore } from '../worker/credentialStorage';
import {
  joinWorkerCluster,
  type JoinTransport,
  type WorkerDeviceInfo,
} from '../worker/WorkerJoin';

export interface PairingScreenProps {
  device: WorkerDeviceInfo;
  transport: JoinTransport;
  secureStore: WindowsSecretStore;
  onJoined?: (sessionId: string) => void;
}

type PairingStatus = 'idle' | 'joining' | 'joined' | 'error';

export default function PairingScreen({
  device,
  transport,
  secureStore,
  onJoined,
}: PairingScreenProps): ReactElement {
  const [status, setStatus] = useState<PairingStatus>('idle');
  const [message, setMessage] = useState<string>('');
  const [sessionId, setSessionId] = useState<string | null>(null);

  const handleSubmit = (value: string): void => {
    setStatus('joining');
    setMessage('');
    void (async (): Promise<void> => {
      const outcome = await joinWorkerCluster({
        otpText: value,
        device,
        transport,
        secureStore,
      });
      if (outcome.ok) {
        setSessionId(outcome.credential.sessionId);
        setStatus('joined');
        setMessage('Joined the cluster as a worker.');
        onJoined?.(outcome.credential.sessionId);
        return;
      }
      setStatus('error');
      setMessage(outcome.message);
    })();
  };

  const handleForget = (): void => {
    void (async (): Promise<void> => {
      try {
        await clearCredential(secureStore);
        setSessionId(null);
        setStatus('idle');
        setMessage('Saved pairing removed.');
      } catch {
        setStatus('error');
        setMessage('Could not remove the saved pairing from secret storage.');
      }
    })();
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Join as worker</Text>
      <Text style={styles.detail}>Device: {device.name}</Text>
      <Text style={styles.detail}>
        Memory: {Math.round(device.ramBytes / 1_000_000)} MB · Link: {device.bandwidthMbps} Mbps
      </Text>
      <OtpForm disabled={status === 'joining'} onSubmit={handleSubmit} />
      {status === 'joining' && <ActivityIndicator accessibilityLabel="Joining cluster" />}
      {message.length > 0 && (
        <Text accessibilityRole="alert" style={styles.message}>
          {message}
        </Text>
      )}
      {sessionId !== null && (
        <View style={styles.paired}>
          <Text style={styles.detail}>Paired session: {sessionId}</Text>
          <Text accessibilityRole="button" onPress={handleForget} style={styles.forget}>
            Forget saved pairing
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
  },
  detail: {
    color: '#4B5563',
    fontSize: 15,
    marginTop: 6,
  },
  forget: {
    color: '#B91C1C',
    fontSize: 15,
    marginTop: 12,
  },
  message: {
    color: '#1D4ED8',
    fontSize: 15,
    marginTop: 16,
  },
  paired: {
    borderColor: '#E5E7EB',
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 16,
    padding: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
});
