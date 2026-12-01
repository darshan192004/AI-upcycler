import { useState, type ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  listOwnedModels,
  loadModel,
  unloadModel,
  type ClusterState,
  type LoadLayerCommand,
  type ModelCatalogState,
  type UnloadLayerCommand,
} from '@ai-upcycler/engine-client';

export interface ModelsScreenProps {
  catalog: ModelCatalogState;
  cluster: ClusterState;
  masterDeviceId: string;
  onCatalogChange: (state: ModelCatalogState) => void;
  onCommands?: (commands: LoadLayerCommand[] | UnloadLayerCommand[]) => Promise<void>;
}

export default function ModelsScreen({
  catalog,
  cluster,
  masterDeviceId,
  onCatalogChange,
  onCommands,
}: ModelsScreenProps): ReactElement {
  const [message, setMessage] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const models = listOwnedModels(catalog, masterDeviceId);
  const plan = catalog.activePlan;

  const handleLoad = (modelId: string): void => {
    if (busy) {
      return;
    }
    setBusy(true);
    setMessage('Planning the layer split…');
    void (async (): Promise<void> => {
      try {
        const result = loadModel({ state: catalog, cluster, modelId, masterDeviceId });
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        setMessage(
          `Split plan ready: ${result.plan.totalLayers} layers across ${result.plan.assignments.length} worker(s). Dispatching layer loads…`,
        );
        if (onCommands !== undefined) {
          await onCommands(result.commands);
        }
        onCatalogChange(result.state);
        setMessage(
          `Loaded ${result.plan.totalLayers} layer(s) across ${result.plan.assignments.length} worker(s).`,
        );
      } catch {
        setMessage('Layer dispatch failed. The split plan was not published.');
      } finally {
        setBusy(false);
      }
    })();
  };

  const handleUnload = (): void => {
    if (busy) {
      return;
    }
    const result = unloadModel(catalog);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setBusy(true);
    void (async (): Promise<void> => {
      try {
        setMessage(`Unloading layer state on ${result.commands.length} worker(s)…`);
        if (onCommands !== undefined) {
          await onCommands(result.commands);
        }
        onCatalogChange(result.state);
        setMessage('Model unloaded on this master and its workers.');
      } catch {
        setMessage('Unload dispatch failed. The master kept its split state.');
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Models on this master</Text>
      <Text style={styles.hint}>{models.length} model(s) owned by this device.</Text>
      {models.map((model) => (
        <View accessibilityLabel={`Model ${model.name}`} key={model.modelId} style={styles.row}>
          <Text style={styles.name}>{model.name}</Text>
          <Text style={styles.detail}>File: {model.path}</Text>
          <Text style={styles.detail}>
            {Math.round(model.bytes / 1_000_000)} MB · {model.totalLayers} layers
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Load ${model.name}`}
            disabled={busy}
            onPress={(): void => handleLoad(model.modelId)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Load</Text>
          </Pressable>
        </View>
      ))}
      {plan !== null && (
        <View accessibilityLabel="Active split plan" style={styles.row}>
          <Text style={styles.name}>Active split: {plan.modelId}</Text>
          {plan.assignments.map((assignment) => (
            <Text key={assignment.deviceId} style={styles.detail}>
              {assignment.deviceId}: layers {assignment.startLayer}-{assignment.endLayer} ·{' '}
              {Math.round(assignment.bytes / 1_000_000)} MB
            </Text>
          ))}
          <Text style={styles.detail}>
            Unallocated: {Math.round(plan.unallocatedBytes / 1_000_000)} MB
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Unload model from all workers"
            disabled={busy}
            onPress={handleUnload}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Unload all workers</Text>
          </Pressable>
        </View>
      )}
      {message.length > 0 && (
        <Text accessibilityRole="alert" style={styles.message}>
          {message}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 40,
    minWidth: 120,
  },
  buttonText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '600',
  },
  container: {
    padding: 24,
  },
  detail: {
    color: '#4B5563',
    fontSize: 14,
    marginTop: 4,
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
  name: {
    fontSize: 17,
    fontWeight: '600',
  },
  row: {
    borderColor: '#E5E7EB',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    marginTop: 16,
    padding: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
});
