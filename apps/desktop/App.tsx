import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  createClusterState,
  createFetchJoinTransport,
  createLanJoinHandler,
  createLiveMasterJoinEndpoint,
  setNativeRandomHexProvider,
  type ClusterState,
  type ModelCatalogState,
} from '@ai-upcycler/engine-client';
import {
  DesktopShell,
  LanListenerError,
  startLanListener,
  V2Text,
  v2Colors,
  v2Space,
  type DesktopRoute,
  type LanListener,
} from '@ai-upcycler/ui';
import {
  LOCAL_MASTER_DEVICE_ID,
  LOCAL_MASTER_ENDPOINT,
  LOCAL_REQUEST_ID,
  createLlmChatChunks,
  createLocalImageGenerator,
  createLocalRuntimeController,
} from './src/localAdapters';
import ChatScreen from './src/screens/ChatScreen';
import PairingScreen from './src/screens/PairingScreen';
import {
  LoopbackApiPanel,
  ModelsImagesPanel,
  SettingsPanel,
  TensorControlPanel,
  TopologyPanel,
  WorkbenchPanel,
} from './src/v2/panels';
import { createInMemorySecretStore } from './src/worker/credentialStorage';
import { lanJoinNativeModule } from './src/deviceMetrics';
import { createFallbackImageGenerator, createRemoteImageGenerator } from './src/imageTransport';

// Pairing tokens need cryptographically secure randomness. Register the
// Windows BCrypt-backed native method when the bridge provides it. This
// registration is load-bearing on RN Windows: the runtime has no WebCrypto,
// so without it the engine-client falls back to a degraded
// Math.random/time entropy mix for pairing tokens. Re-registered on mount
// in case NativeModules was not ready at import time.
const lanNative = lanJoinNativeModule();
if (typeof lanNative?.randomHex === 'function') {
  setNativeRandomHexProvider((byteCount) => lanNative.randomHex!(byteCount));
}

type Role = 'off' | 'master' | 'worker';

const ROLES: Role[] = ['off', 'master', 'worker'];

const ROLE_LABELS: Record<Role, string> = {
  off: 'OFF',
  master: 'MASTER',
  worker: 'WORKER',
};

const ROLE_COLORS: Record<Role, string> = {
  off: v2Colors.outline,
  master: v2Colors.primary,
  worker: v2Colors.secondary,
};

type LanState =
  | { status: 'starting' }
  | { status: 'ready'; endpoint: string }
  | { status: 'unavailable'; message: string };

const SCREEN_TITLES: Record<DesktopRoute, string> = {
  tensor: 'TENSOR CONTROL',
  workbench: 'AI WORKBENCH',
  models: 'GGUF MODELS',
  topology: 'CLUSTER TOPOLOGY',
  api: 'LOOPBACK API',
  settings: 'SETTINGS',
};

export default function App() {
  const [role, setRole] = useState<Role>('off');
  const [route, setRoute] = useState<DesktopRoute>('tensor');
  const [cluster, setCluster] = useState<ClusterState>(createClusterState);
  const [catalog, setCatalog] = useState<ModelCatalogState>(() => ({
    models: [],
    activePlan: null,
  }));
  const [lanState, setLanState] = useState<LanState>({ status: 'starting' });

  const clusterRef = useRef<ClusterState>(cluster);
  const setClusterState = useCallback((next: ClusterState): void => {
    clusterRef.current = next;
    setCluster(next);
  }, []);
  const joinHandler = useMemo(
    () =>
      createLanJoinHandler(
        createLiveMasterJoinEndpoint({
          getState: (): ClusterState => clusterRef.current,
          commitState: setClusterState,
        }),
      ),
    [setClusterState],
  );

  useEffect(() => {
    const native = lanJoinNativeModule();
    if (typeof native?.randomHex === 'function') {
      setNativeRandomHexProvider((byteCount) => native.randomHex!(byteCount));
    }
  }, []);

  useEffect(() => {
    if (role !== 'master') return;
    let cancelled = false;
    let started: LanListener | null = null;
    setLanState({ status: 'starting' });
    void (async (): Promise<void> => {
      try {
        const listener = await startLanListener(joinHandler);
        if (cancelled) {
          await listener.stop();
          return;
        }
        started = listener;
        setLanState({
          status: 'ready',
          endpoint: `http://${listener.status.address}:${listener.status.port}`,
        });
      } catch (error) {
        if (cancelled) return;
        setLanState({
          status: 'unavailable',
          message:
            error instanceof LanListenerError
              ? error.message
              : 'The LAN join listener is unavailable.',
        });
      }
    })();
    return () => {
      cancelled = true;
      void started?.stop();
    };
  }, [joinHandler, role]);

  const runtime = useMemo(createLocalRuntimeController, []);
  const transport = useMemo(createFetchJoinTransport, []);
  const secureStore = useMemo(createInMemorySecretStore, []);
  const generateImage = useMemo(
    () =>
      createFallbackImageGenerator(createRemoteImageGenerator(), createLocalImageGenerator()),
    [],
  );
  const workerDevice = useMemo(
    () => ({
      deviceId: 'local-desktop',
      name: `${Platform.OS} worker`,
      ramBytes: 8_000_000_000,
      bandwidthMbps: 600,
    }),
    [],
  );
  const chunksFor = useCallback(
    (prompt: string) => createLlmChatChunks(prompt, LOCAL_REQUEST_ID),
    [],
  );

  const advanceRole = useCallback(() => {
    setRole((current) => ROLES[(ROLES.indexOf(current) + 1) % ROLES.length] ?? 'off');
  }, []);

  const roleLabel = ROLE_LABELS[role];
  const coordinatorEndpoint = lanState.status === 'ready' ? lanState.endpoint : LOCAL_MASTER_ENDPOINT;

  const renderBody = (): ReactElement => {
    switch (route) {
      case 'tensor':
        return (
          <TensorControlPanel
            catalog={catalog}
            cluster={cluster}
            oauthConnected={false}
            roleLabel={roleLabel}
          />
        );
      case 'workbench':
        return (
          <WorkbenchPanel>
            <ChatScreen
              chunksFor={chunksFor}
              plan={catalog.activePlan}
              requestId={LOCAL_REQUEST_ID}
            />
          </WorkbenchPanel>
        );
      case 'models':
        return (
          <ModelsImagesPanel
            catalog={catalog}
            cluster={cluster}
            generateImage={generateImage}
            hasKey={false}
            masterDeviceId={LOCAL_MASTER_DEVICE_ID}
            onCatalogChange={setCatalog}
            testMode
          />
        );
      case 'topology':
        return (
          <TopologyPanel
            cluster={cluster}
            masterEndpoint={coordinatorEndpoint}
            onStateChange={setClusterState}
            runtime={runtime}
          />
        );
      case 'api':
        return (
          <LoopbackApiPanel endpoint={coordinatorEndpoint} roleLabel={roleLabel}>
            <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
              Demo shell — these routes are served by the local runtime adapter when the engine
              process is running.
            </V2Text>
          </LoopbackApiPanel>
        );
      case 'settings':
        return (
          <SettingsPanel
            deviceCount={1}
            deviceId={LOCAL_MASTER_DEVICE_ID}
            onCycleRole={advanceRole}
            platform="windows"
            roleLabel={roleLabel}
          >
            {role === 'worker' && (
              <View style={styles.pairing}>
                <V2Text variant="headline-md">Join a cluster</V2Text>
                <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
                  Enter the pairing code shown on the master desktop to join as a worker.
                </V2Text>
                <PairingScreen
                  device={workerDevice}
                  secureStore={secureStore}
                  transport={transport}
                />
              </View>
            )}
            {role === 'master' && (
              <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
                {lanState.status === 'ready'
                  ? `LAN listener ready at ${lanState.endpoint}. Open Cluster Topology to pair a worker.`
                  : lanState.status === 'unavailable'
                    ? lanState.message
                    : 'You are the master. Starting the LAN listener…'}
              </V2Text>
            )}
          </SettingsPanel>
        );
      default:
        return <View />;
    }
  };

  return (
    <DesktopShell
      active={route}
      engineEndpoint={coordinatorEndpoint}
      memValue={0.4}
      onCycleRole={advanceRole}
      onNavigate={setRoute}
      onOpenWorkbench={(): void => setRoute('workbench')}
      roleColor={ROLE_COLORS[role]}
      roleLabel={roleLabel}
      screenTitle={SCREEN_TITLES[route]}
    >
      {renderBody()}
    </DesktopShell>
  );
}

const styles = StyleSheet.create({
  pairing: {
    gap: v2Space.md,
  },
});
