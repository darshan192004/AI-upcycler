import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  createClusterState,
  createFetchJoinTransport,
  createLanJoinHandler,
  createLiveMasterJoinEndpoint,
  type ClusterState,
  type ModelCatalogState,
} from '@ai-upcycler/engine-client';
import { LanListenerError, startLanListener, type LanListener } from '@ai-upcycler/ui';
import {
  LOCAL_MASTER_DEVICE_ID,
  LOCAL_REQUEST_ID,
  createLocalDemoChunks,
  createLocalImageGenerator,
  createLocalRuntimeController,
} from './src/localAdapters';
import ChatScreen from './src/screens/ChatScreen';
import ImagesScreen from './src/screens/ImagesScreen';
import MasterScreen from './src/screens/MasterScreen';
import ModelsScreen from './src/screens/ModelsScreen';
import PairingScreen from './src/screens/PairingScreen';
import { createInMemorySecureStore } from './src/worker/credentialStorage';

type Role = 'off' | 'master' | 'worker';
type MasterTab = 'pairing' | 'models' | 'chat' | 'images';
type WorkerTab = 'pairing' | 'chat';
type LanState =
  | { status: 'starting' }
  | { status: 'ready'; endpoint: string }
  | { status: 'unavailable'; message: string };

const ROLES: Role[] = ['off', 'master', 'worker'];
const MASTER_TABS: { id: MasterTab; label: string }[] = [
  { id: 'pairing', label: 'Pairing' },
  { id: 'models', label: 'Models' },
  { id: 'chat', label: 'Chat' },
  { id: 'images', label: 'Images' },
];
const WORKER_TABS: { id: WorkerTab; label: string }[] = [
  { id: 'pairing', label: 'Pairing' },
  { id: 'chat', label: 'Chat' },
];
const COLORS: Record<Role, string> = {
  off: '#9CA3AF',
  master: '#5B8CFF',
  worker: '#34D399',
};

export default function App() {
  const [role, setRole] = useState<Role>('off');
  const [masterTab, setMasterTab] = useState<MasterTab>('pairing');
  const [workerTab, setWorkerTab] = useState<WorkerTab>('pairing');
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
  const secureStore = useMemo(createInMemorySecureStore, []);
  const generateImage = useMemo(createLocalImageGenerator, []);
  const workerDevice = useMemo(
    () => ({
      deviceId: 'local-phone',
      name: `${Platform.OS} worker`,
      ramBytes: 4_000_000_000,
      bandwidthMbps: 300,
    }),
    [],
  );
  const chunksFor = useCallback(
    (_prompt: string) => createLocalDemoChunks(catalog.activePlan, LOCAL_REQUEST_ID),
    [catalog.activePlan],
  );
  const dispatchCommands = useCallback(async (): Promise<void> => undefined, []);

  const advanceRole = useCallback(() => {
    setRole((current) => ROLES[(ROLES.indexOf(current) + 1) % ROLES.length] ?? 'off');
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>AI Upcycler Cluster</Text>
      <Text style={styles.subtitle}>{Platform.OS} device</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Current role: ${role}. Tap to change role.`}
        onPress={advanceRole}
        style={({ pressed }) => [
          styles.roleButton,
          { backgroundColor: COLORS[role] },
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.roleText}>{role}</Text>
      </Pressable>
      <Text style={styles.hint}>
        {role === 'master'
          ? 'Pairing uses this device’s LAN address. Keep both devices on the same network.'
          : 'Tap the role button to start. Pairing is LAN-only.'}
      </Text>

      {role === 'master' && (
        <View style={styles.roleContent}>
          <View style={styles.tabs}>
            {MASTER_TABS.map((tab) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${tab.label} tab`}
                accessibilityState={{ selected: masterTab === tab.id }}
                key={tab.id}
                onPress={(): void => setMasterTab(tab.id)}
                style={[
                  styles.tab,
                  masterTab === tab.id && styles.tabActive,
                ]}
              >
                <Text style={styles.tabText}>{tab.label}</Text>
              </Pressable>
            ))}
          </View>
          {masterTab === 'pairing' && lanState.status === 'ready' && (
            <MasterScreen
              masterEndpoint={lanState.endpoint}
              onStateChange={setClusterState}
              runtime={runtime}
              state={cluster}
            />
          )}
          {masterTab === 'pairing' && lanState.status !== 'ready' && (
            <View style={styles.listener}>
              <Text accessibilityRole="alert" style={styles.listenerText}>
                {lanState.status === 'starting'
                  ? 'Starting the LAN join listener…'
                  : lanState.message}
              </Text>
            </View>
          )}
          {masterTab === 'models' && (
            <ModelsScreen
              catalog={catalog}
              cluster={cluster}
              masterDeviceId={LOCAL_MASTER_DEVICE_ID}
              onCatalogChange={setCatalog}
              onCommands={dispatchCommands}
            />
          )}
          {masterTab === 'chat' && (
            <ChatScreen chunksFor={chunksFor} plan={catalog.activePlan} requestId={LOCAL_REQUEST_ID} />
          )}
          {masterTab === 'images' && (
            <ImagesScreen generate={generateImage} hasKey={false} testMode />
          )}
        </View>
      )}

      {role === 'worker' && (
        <View style={styles.roleContent}>
          <View style={styles.tabs}>
            {WORKER_TABS.map((tab) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${tab.label} tab`}
                accessibilityState={{ selected: workerTab === tab.id }}
                key={tab.id}
                onPress={(): void => setWorkerTab(tab.id)}
                style={[styles.tab, workerTab === tab.id && styles.tabActive]}
              >
                <Text style={styles.tabText}>{tab.label}</Text>
              </Pressable>
            ))}
          </View>
          {workerTab === 'pairing' && (
            <PairingScreen
              device={workerDevice}
              secureStore={secureStore}
              transport={transport}
            />
          )}
          {workerTab === 'chat' && (
            <ChatScreen chunksFor={chunksFor} plan={null} requestId={LOCAL_REQUEST_ID} />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    flex: 1,
    padding: 16,
  },
  hint: {
    color: '#6B7280',
    marginTop: 12,
    textAlign: 'center',
  },
  listener: {
    padding: 24,
  },
  listenerText: {
    color: '#B91C1C',
    fontSize: 15,
  },
  pressed: {
    opacity: 0.8,
  },
  roleButton: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: 12,
    elevation: 3,
    justifyContent: 'center',
    marginTop: 24,
    minHeight: 56,
    minWidth: 200,
    paddingHorizontal: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  roleContent: {
    flex: 1,
    marginTop: 12,
  },
  roleText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  subtitle: {
    color: '#4B5563',
    fontSize: 16,
    marginTop: 8,
    textAlign: 'center',
  },
  tab: {
    borderColor: '#D1D5DB',
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 8,
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  tabActive: {
    backgroundColor: '#E5E7EB',
    borderColor: '#5B8CFF',
  },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
  },
  tabText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '600',
  },
  title: {
    color: '#111827',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
});
