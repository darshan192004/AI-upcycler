import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  createClusterState,
  createFetchJoinTransport,
  type ClusterState,
  type ModelCatalogState,
} from '@ai-upcycler/engine-client';
import {
  DesktopShell,
  V2Text,
  v2Colors,
  v2Space,
  type DesktopRoute,
} from '@ai-upcycler/ui';
import {
  LOCAL_MASTER_DEVICE_ID,
  LOCAL_MASTER_ENDPOINT,
  LOCAL_REQUEST_ID,
  createLocalDemoChunks,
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

  const runtime = useMemo(createLocalRuntimeController, []);
  const transport = useMemo(createFetchJoinTransport, []);
  const secureStore = useMemo(createInMemorySecretStore, []);
  const generateImage = useMemo(createLocalImageGenerator, []);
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
    (_prompt: string) => createLocalDemoChunks(catalog.activePlan, LOCAL_REQUEST_ID),
    [catalog.activePlan],
  );

  const advanceRole = useCallback(() => {
    setRole((current) => ROLES[(ROLES.indexOf(current) + 1) % ROLES.length] ?? 'off');
  }, []);

  const roleLabel = ROLE_LABELS[role];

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
            masterEndpoint={LOCAL_MASTER_ENDPOINT}
            onStateChange={setCluster}
            runtime={runtime}
          />
        );
      case 'api':
        return (
          <LoopbackApiPanel endpoint={LOCAL_MASTER_ENDPOINT} roleLabel={roleLabel}>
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
                You are the master. Open Cluster Topology to pair a worker.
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
      engineEndpoint={LOCAL_MASTER_ENDPOINT}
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
