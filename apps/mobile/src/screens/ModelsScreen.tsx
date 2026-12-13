import { useState, type ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { errorCodes, isErrorWithCode, pick, types } from '@react-native-documents/picker';
import {
  listOwnedModels,
  loadModel,
  registerModel,
  unloadModel,
  type ClusterState,
  type LoadLayerCommand,
  type ModelCatalogState,
  type UnloadLayerCommand,
} from '@ai-upcycler/engine-client';
import { SectionHeading, V2Text, v2Colors, v2Radius, v2Space, withAlpha } from '@ai-upcycler/ui';

interface PendingModelFile {
  uri: string;
  name: string;
  bytes: number;
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'model';
}

function baseName(fileName: string): string {
  return fileName.replace(/\.gguf$/i, '').trim();
}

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
  const [picking, setPicking] = useState<boolean>(false);
  const [pendingFile, setPendingFile] = useState<PendingModelFile | null>(null);
  const [importName, setImportName] = useState<string>('');
  const [importLayers, setImportLayers] = useState<string>('');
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

  const handlePick = (): void => {
    if (picking || busy) {
      return;
    }
    setPicking(true);
    void (async (): Promise<void> => {
      try {
        const [file] = await pick({ type: [types.allFiles] });
        if (file === undefined) {
          return;
        }
        if (file.isVirtual === true) {
          setMessage('That file is online-only. Download it to this device first, then import it.');
          return;
        }
        const name = file.name ?? '';
        if (!/\.gguf$/i.test(name)) {
          setMessage('That does not look like a GGUF model file (.gguf). Pick a .gguf file.');
          return;
        }
        if (file.size === null || file.size <= 0) {
          setMessage('Could not read the selected file size. Pick a local file stored on this device.');
          return;
        }
        setPendingFile({ uri: file.uri, name, bytes: file.size });
        setImportName(baseName(name));
        setImportLayers('');
        setMessage('');
      } catch (error) {
        if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
          return;
        }
        setMessage('The file picker could not be opened.');
      } finally {
        setPicking(false);
      }
    })();
  };

  const handleRegister = (): void => {
    if (pendingFile === null) {
      return;
    }
    const name = importName.trim() || baseName(pendingFile.name);
    const totalLayers = Number.parseInt(importLayers, 10);
    if (!Number.isInteger(totalLayers) || totalLayers <= 0) {
      setMessage('Enter the GGUF layer count (for example 28) to register this model.');
      return;
    }
    const result = registerModel(catalog, {
      modelId: slugify(name),
      name,
      path: pendingFile.uri,
      bytes: pendingFile.bytes,
      totalLayers,
      ownerDeviceId: masterDeviceId,
    });
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    onCatalogChange(result.state);
    setPendingFile(null);
    setImportName('');
    setImportLayers('');
    setMessage(`Registered ${name} in the local catalog.`);
  };

  const handleCancelImport = (): void => {
    setPendingFile(null);
    setImportName('');
    setImportLayers('');
    setMessage('');
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SectionHeading
        subtitle={`${models.length} model(s) owned by this device.`}
        title="Models on this master"
      />
      <View>
        <Pressable
          accessibilityLabel="Import GGUF model"
          accessibilityRole="button"
          disabled={picking || busy}
          onPress={handlePick}
          style={[styles.button, (picking || busy) && styles.disabled]}
        >
          <Text style={styles.buttonText}>{picking ? 'Picking…' : 'Import GGUF'}</Text>
        </Pressable>
      </View>
      {pendingFile !== null && (
        <View accessibilityLabel="Imported file pending registration" style={styles.row}>
          <V2Text variant="title-lg">{pendingFile.name}</V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            {Math.round(pendingFile.bytes / 1_000_000)} MB · stored on this device
          </V2Text>
          <TextInput
            accessibilityLabel="Model name"
            onChangeText={setImportName}
            placeholder="Model name"
            placeholderTextColor={v2Colors.onSurfaceVariant}
            style={styles.input}
            value={importName}
          />
          <TextInput
            accessibilityLabel="Total layers"
            keyboardType="number-pad"
            onChangeText={setImportLayers}
            placeholder="Total layers (e.g. 28)"
            placeholderTextColor={v2Colors.onSurfaceVariant}
            style={styles.input}
            value={importLayers}
          />
          <View style={styles.actions}>
            <Pressable
              accessibilityLabel="Register model"
              accessibilityRole="button"
              onPress={handleRegister}
              style={[styles.button, styles.actionButton]}
            >
              <Text style={styles.buttonText}>Register</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Cancel import"
              accessibilityRole="button"
              onPress={handleCancelImport}
              style={[styles.cancelButton, styles.actionButton]}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      )}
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
  actions: {
    flexDirection: 'row',
    gap: v2Space.md,
    marginTop: v2Space.md,
  },
  actionButton: {
    marginTop: 0,
  },
  cancelButton: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 36,
    minWidth: 100,
    paddingHorizontal: v2Space.lg,
  },
  cancelText: {
    color: v2Colors.onSurface,
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    color: v2Colors.onSurface,
    fontSize: 14,
    marginTop: v2Space.md,
    minHeight: 40,
    paddingHorizontal: v2Space.md,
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
