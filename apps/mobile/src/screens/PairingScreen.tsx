import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { V2Text, v2Colors, v2Radius, v2Space } from '@ai-upcycler/ui';
import CameraQrCapture from '../components/CameraQrCapture';
import QrScanner from '../components/QrScanner';
import { clearCredential, type SecureStore } from '../worker/credentialStorage';
import {
  joinWorkerCluster,
  WorkerJoinError,
  type JoinTransport,
  type WorkerDeviceInfo,
} from '../worker/WorkerJoin';

export interface PairingScreenProps {
  device: WorkerDeviceInfo;
  transport: JoinTransport;
  secureStore: SecureStore;
  captureQr?: () => Promise<string | null>;
  onJoined?: (sessionId: string) => void;
}

type PairingStatus = 'idle' | 'joining' | 'joined' | 'error';

export default function PairingScreen({
  device,
  transport,
  secureStore,
  captureQr,
  onJoined,
}: PairingScreenProps): ReactElement {
  const [status, setStatus] = useState<PairingStatus>('idle');
  const [message, setMessage] = useState<string>('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const scanResolver = useRef<((value: string | null) => void) | null>(null);

  const closeScanner = (value: string | null): void => {
    setScannerOpen(false);
    const resolve = scanResolver.current;
    scanResolver.current = null;
    resolve?.(value);
  };

  // Default capture path: open the camera overlay and resolve with the
  // scanned payload (or null on cancel). Callers may inject their own.
  // Re-opening settles the previous promise with null first so no caller is
  // left pending; unmount does the same via the cleanup effect below.
  const openCameraScanner = (): Promise<string | null> =>
    new Promise<string | null>((resolve) => {
      scanResolver.current?.(null);
      scanResolver.current = resolve;
      setScannerOpen(true);
    });

  useEffect(() => {
    return () => {
      scanResolver.current?.(null);
      scanResolver.current = null;
    };
  }, []);

  const handleScan = (value: string): void => {
    setStatus('joining');
    setMessage('');
    void (async (): Promise<void> => {
      try {
        const credential = await joinWorkerCluster({
          qrText: value,
          device,
          transport,
          secureStore,
        });
        setSessionId(credential.sessionId);
        setStatus('joined');
        setMessage('Joined the cluster as a worker.');
        onJoined?.(credential.sessionId);
      } catch (error) {
        setStatus('error');
        setMessage(
          error instanceof WorkerJoinError
            ? error.message
            : 'Pairing failed. Ask the master for a new code and try again.',
        );
      }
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
        setMessage('Could not remove the saved pairing from secure storage.');
      }
    })();
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.container} style={styles.scroll}>
      <V2Text variant="headline-md">Join as worker</V2Text>
      <V2Text variant="body-md" color={v2Colors.onSurfaceVariant}>
        Device: {device.name}
      </V2Text>
      <V2Text variant="body-md" color={v2Colors.onSurfaceVariant}>
        Memory: {Math.round(device.ramBytes / 1_000_000)} MB · Link: {device.bandwidthMbps} Mbps
      </V2Text>
      <QrScanner
        captureQr={captureQr ?? openCameraScanner}
        disabled={status === 'joining'}
        onScan={handleScan}
      />
      {status === 'joining' && <ActivityIndicator accessibilityLabel="Joining cluster" color={v2Colors.primary} />}
      {message.length > 0 && (
        <Text accessibilityRole="alert" style={styles.message}>
          {message}
        </Text>
      )}
      {sessionId !== null && (
        <View style={styles.paired}>
          <V2Text variant="body-md" color={v2Colors.onSurfaceVariant}>
            Paired session: {sessionId}
          </V2Text>
          <Text accessibilityRole="button" onPress={handleForget} style={styles.forget}>
            Forget saved pairing
          </Text>
        </View>
      )}
      </ScrollView>
      {scannerOpen && (
        <CameraQrCapture onBarcode={(value) => closeScanner(value)} onCancel={() => closeScanner(null)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  container: {
    gap: v2Space.xs,
    padding: v2Space.lg,
  },
  forget: {
    color: v2Colors.error,
    fontSize: 14,
    marginTop: v2Space.md,
  },
  message: {
    color: v2Colors.primary,
    fontSize: 14,
    marginTop: v2Space.md,
  },
  paired: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    gap: v2Space.xs,
    marginTop: v2Space.md,
    padding: v2Space.md,
  },
});

