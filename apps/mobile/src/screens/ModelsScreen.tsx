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
import { SectionHeading, V2Text, v2Colors, v2Radius, v2Space, withAlpha } from '@ai-upcycler/ui';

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
        if (onCommands !== undefined) {
          setMessage(
            `Dispatching layer loads to ${result.plan.assignments.length} worker(s)…`,
          );
          await onCommands(result.commands);
        }
        onCatalogChange(result.state);
        setMessage(
          onCommands !== undefined
            ? `Loaded ${result.plan.totalLayers} layer(s) across ${result.plan.assignments.length} worker(s).`
            : `Split plan published locally: ${result.plan.totalLayers} layers across ${result.plan.assignments.length} worker(s) (no command channel in this build).`,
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
        setMessage(
          onCommands !== undefined
            ? `Unloading layer state on ${result.commands.length} worker(s)…`
            : 'Clearing the local split plan…',
        );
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
      <SectionHeading
        subtitle={`${models.length} model(s) owned by this device.`}
        title="Models on this master"
      />
      {models.map((model) => (
        <View accessibilityLabel={`Model ${model.name}`} key={model.modelId} style={styles.row}>
          <V2Text variant="title-lg">{model.name}</V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            FILE {model.path}
          </V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            {Math.round(model.bytes / 1_000_000)} MB · {model.totalLayers} LAYERS
          </V2Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Load ${model.name}`}
            disabled={busy}
            onPress={(): void => handleLoad(model.modelId)}
            style={[styles.button, busy && styles.disabled]}
          >
            <Text style={styles.buttonText}>Load</Text>
          </Pressable>
        </View>
      ))}
      {models.length === 0 && (
        <V2Text variant="body-md" color={v2Colors.onSurfaceVariant} style={styles.empty}>
          No GGUF models are registered on this master yet.
        </V2Text>
      )}
      {plan !== null && (
        <View accessibilityLabel="Active split plan" style={styles.row}>
          <V2Text variant="title-lg">Active split: {plan.modelId}</V2Text>
          {plan.assignments.map((assignment) => (
            <V2Text
              key={assignment.deviceId}
              variant="mono-sm"
              color={v2Colors.onSurfaceVariant}
            >
              {assignment.deviceId}: layers {assignment.startLayer}-{assignment.endLayer} ·{' '}
              {Math.round(assignment.bytes / 1_000_000)} MB
            </V2Text>
          ))}
          <V2Text variant="mono-sm" color={v2Colors.warning}>
            UNALLOCATED {Math.round(plan.unallocatedBytes / 1_000_000)} MB
          </V2Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Unload model from all workers"
            disabled={busy}
            onPress={handleUnload}
            style={[styles.dangerButton, busy && styles.disabled]}
          >
            <Text style={styles.dangerText}>Unload all workers</Text>
          </Pressable>
        </View>
      )}
      {message.length > 0 && (
        <V2Text accessibilityRole="alert" color={v2Colors.onSuccessContainer} style={styles.message}>
          {message}
        </V2Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: v2Colors.primary,
    borderRadius: v2Radius.base,
    justifyContent: 'center',
    marginTop: v2Space.md,
    minHeight: 36,
    minWidth: 120,
    paddingHorizontal: v2Space.lg,
  },
  buttonText: {
    color: v2Colors.onPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  container: {
    gap: v2Space.md,
    paddingBottom: v2Space.xl,
    paddingTop: v2Space.xs,
  },
  dangerButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: v2Colors.errorContainer,
    borderColor: withAlpha(v2Colors.error, 0.4),
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    marginTop: v2Space.md,
    minHeight: 36,
    minWidth: 160,
    paddingHorizontal: v2Space.lg,
  },
  dangerText: {
    color: v2Colors.onErrorContainer,
    fontSize: 13,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.5,
  },
  empty: {
    marginTop: v2Space.sm,
  },
  message: {
    fontSize: 14,
    marginTop: v2Space.sm,
  },
  row: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    gap: v2Space.xs,
    padding: v2Space.lg,
  },
});
