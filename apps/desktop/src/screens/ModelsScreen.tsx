import { useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { Button, V2Icon, V2Text, v2Colors, v2Radius, v2Space, withAlpha } from '@ai-upcycler/ui';

export interface ModelsScreenProps {
  catalog: ModelCatalogState;
  cluster: ClusterState;
  masterDeviceId: string;
  onCatalogChange: (state: ModelCatalogState) => void;
  onCommands?: (commands: LoadLayerCommand[] | UnloadLayerCommand[]) => Promise<void>;
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'model';
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  const last = parts[parts.length - 1] ?? '';
  return last.replace(/\.gguf$/i, '');
}

export default function ModelsScreen({
  catalog,
  cluster,
  masterDeviceId,
  onCatalogChange,
  onCommands,
}: ModelsScreenProps): ReactElement {
  const [message, setMessage] = useState<string>('');
  const [messageKind, setMessageKind] = useState<'ok' | 'err'>('ok');
  const [busy, setBusy] = useState<boolean>(false);
  const [query, setQuery] = useState<string>('');
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [importPath, setImportPath] = useState<string>('');
  const [importName, setImportName] = useState<string>('');
  const [importSizeMb, setImportSizeMb] = useState<string>('');
  const [importLayers, setImportLayers] = useState<string>('');

  const allModels = listOwnedModels(catalog, masterDeviceId);
  const needle = query.trim().toLowerCase();
  const models =
    needle.length === 0
      ? allModels
      : allModels.filter((model) =>
          `${model.name} ${model.path} ${model.totalLayers} ${Math.round(model.bytes / 1_000_000)}`
            .toLowerCase()
            .includes(needle),
        );
  const plan = catalog.activePlan;
  const totalMb = Math.round(allModels.reduce((sum, model) => sum + model.bytes, 0) / 1_000_000);
  // refreshTick is referenced so the Refresh action re-reads the catalog prop.
  void refreshTick;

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
          setMessageKind('err');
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
        setMessageKind('err');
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
        setMessageKind('err');
        setMessage('Unload dispatch failed. The master kept its split state.');
      } finally {
        setBusy(false);
      }
    })();
  };

  const handleImport = (): void => {
    const path = importPath.trim();
    const name = (importName.trim() || baseName(path)).trim();
    const bytes = Math.round(Number(importSizeMb) * 1_000_000);
    const totalLayers = Number.parseInt(importLayers, 10);
    const result = registerModel(catalog, {
      modelId: slugify(name),
      name,
      path,
      bytes,
      totalLayers,
      ownerDeviceId: masterDeviceId,
    });
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    onCatalogChange(result.state);
    setImportOpen(false);
    setImportPath('');
    setImportName('');
    setImportSizeMb('');
    setImportLayers('');
    setMessage(`Registered ${name} in the local catalog.`);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <V2Icon color={v2Colors.onSurfaceVariant} name="search" size={16} />
          <TextInput
            accessibilityLabel="Search models"
            onChangeText={setQuery}
            placeholder="Search by model name, quantization (Q4_K_M), or arch..."
            placeholderTextColor={v2Colors.onSurfaceVariant}
            style={styles.searchInput}
            value={query}
          />
        </View>
        <Button
          icon={<V2Icon color={v2Colors.onSurface} name="refresh" size={14} />}
          label="Refresh Library"
          onPress={(): void => {
            setRefreshTick((tick) => tick + 1);
            setMessageKind('ok');
            setMessage(`Library refreshed · ${allModels.length} model(s)`);
          }}
          variant="secondary"
        />
        <Button
          icon={<V2Icon color={v2Colors.onPrimary} name="plus" size={14} />}
          label="Import Local GGUF"
          onPress={(): void => setImportOpen((open) => !open)}
          variant="primary"
        />
      </View>

      <View style={styles.dropzone}>
        <V2Icon color={v2Colors.primary} name="folder" size={26} />
        <View style={styles.dropzoneText}>
          <V2Text variant="title-md">Import a .gguf model by path</V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            Library: {allModels.length} model(s) · {totalMb} MB registered on this master
          </V2Text>
        </View>
        <V2Text variant="mono-sm" color={v2Colors.secondary}>
          {allModels.length} Verified Models
        </V2Text>
      </View>

      {importOpen && (
        <View accessibilityLabel="Import model form" style={styles.importForm}>
          <TextInput
            accessibilityLabel="Model file path"
            onChangeText={(value) => {
              setImportPath(value);
              if (importName.length === 0) {
                setImportName(baseName(value));
              }
            }}
            placeholder="D:\ai-upcycler-target\models\model.gguf"
            placeholderTextColor={v2Colors.outline}
            style={styles.field}
            value={importPath}
          />
          <View style={styles.importRow}>
            <TextInput
              accessibilityLabel="Model name"
              onChangeText={setImportName}
              placeholder="Model name"
              placeholderTextColor={v2Colors.outline}
              style={[styles.field, styles.fieldGrow]}
              value={importName}
            />
            <TextInput
              accessibilityLabel="Size in megabytes"
              keyboardType="numeric"
              onChangeText={setImportSizeMb}
              placeholder="Size (MB)"
              placeholderTextColor={v2Colors.outline}
              style={[styles.field, styles.fieldSmall]}
              value={importSizeMb}
            />
            <TextInput
              accessibilityLabel="Total layers"
              keyboardType="numeric"
              onChangeText={setImportLayers}
              placeholder="Layers"
              placeholderTextColor={v2Colors.outline}
              style={[styles.field, styles.fieldSmall]}
              value={importLayers}
            />
            <Button label="Register" onPress={handleImport} variant="primary" />
          </View>
        </View>
      )}

      <View style={styles.grid}>
        {models.map((model) => {
          const loaded = plan?.modelId === model.modelId;
          const expanded = expandedId === model.modelId;
          return (
            <View
              accessibilityLabel={`Model ${model.name}`}
              key={model.modelId}
              style={[styles.card, loaded && styles.cardLoaded]}
            >
              <View style={styles.cardHeader}>
                <V2Text variant="title-lg" style={styles.cardName}>
                  {model.name}
                </V2Text>
                <View style={[styles.statusPill, loaded ? styles.statusOn : styles.statusOff]}>
                  {loaded && <View style={styles.statusDot} />}
                  <Text style={[styles.statusText, loaded ? styles.statusTextOn : styles.statusTextOff]}>
                    {loaded ? 'Loaded' : 'Unloaded'}
                  </Text>
                </View>
              </View>
              <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                {Math.round(model.bytes / 1_000_000)} MB · {model.totalLayers} layers
              </V2Text>
              <V2Text numberOfLines={1} variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                .../{model.path.split(/[\\/]/).pop()}
              </V2Text>
              {expanded && (
                <View style={styles.details}>
                  <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                    PATH {model.path}
                  </V2Text>
                  <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                    ID {model.modelId} · OWNER {model.ownerDeviceId}
                  </V2Text>
                </View>
              )}
              <View style={styles.cardFooter}>
                <Button
                  label="Details"
                  onPress={(): void => setExpandedId(expanded ? null : model.modelId)}
                  variant="secondary"
                />
                {loaded ? (
                  <Button disabled={busy} label="Unload" onPress={handleUnload} variant="danger" />
                ) : (
                  <Button
                    disabled={busy}
                    label="Load Model"
                    onPress={(): void => handleLoad(model.modelId)}
                    variant="primary"
                  />
                )}
              </View>
            </View>
          );
        })}
      </View>

      {models.length === 0 && (
        <V2Text variant="body-md" color={v2Colors.onSurfaceVariant} style={styles.empty}>
          No GGUF models are registered on this master yet. Use Import Local GGUF to add one by path.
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
          <Button
            disabled={busy}
            label="Unload all workers"
            onPress={handleUnload}
            variant="danger"
          />
        </View>
      )}

      {message.length > 0 && (
        <V2Text
          accessibilityRole="alert"
          color={messageKind === 'err' ? v2Colors.error : v2Colors.onSuccessContainer}
          style={styles.message}
        >
          {message}
        </V2Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    flexBasis: 340,
    flexGrow: 1,
    gap: v2Space.md,
    maxWidth: 560,
    minWidth: 280,
    padding: v2Space.xl,
  },
  cardFooter: {
    alignItems: 'center',
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    justifyContent: 'flex-end',
    marginTop: v2Space.sm,
    paddingTop: v2Space.md,
  },
  cardLoaded: {
    borderColor: withAlpha(v2Colors.primary, 0.5),
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.md,
    justifyContent: 'space-between',
  },
  cardName: {
    flexShrink: 1,
  },
  container: {
    gap: v2Space.xl,
    paddingBottom: v2Space.xl,
    paddingTop: v2Space.xs,
  },
  details: {
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    gap: 2,
    paddingTop: v2Space.sm,
  },
  dotOff: {
    backgroundColor: v2Colors.outline,
  },
  dotOn: {
    backgroundColor: v2Colors.success,
  },
  dropzone: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outline,
    borderRadius: v2Radius.md,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    gap: v2Space.md,
    padding: v2Space.lg,
  },
  dropzoneText: {
    flex: 1,
    gap: 2,
  },
  empty: {
    marginTop: v2Space.sm,
  },
  field: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    color: v2Colors.onSurface,
    fontSize: 14,
    minHeight: 40,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.sm,
  },
  fieldGrow: {
    flex: 1,
  },
  fieldSmall: {
    width: 130,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.md,
  },
  importForm: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    gap: v2Space.sm,
    padding: v2Space.md,
  },
  importRow: {
    flexDirection: 'row',
    gap: v2Space.sm,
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
  searchBox: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    minHeight: 40,
    paddingHorizontal: v2Space.md,
  },
  searchInput: {
    color: v2Colors.onSurface,
    flex: 1,
    fontSize: 14,
    paddingVertical: v2Space.xs,
  },
  statusDot: {
    backgroundColor: v2Colors.success,
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  statusOff: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
  },
  statusOn: {
    backgroundColor: v2Colors.successContainer,
    borderColor: withAlpha(v2Colors.success, 0.3),
  },
  statusPill: {
    alignItems: 'center',
    borderRadius: v2Radius.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: v2Space.sm,
    paddingVertical: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  statusTextOff: {
    color: v2Colors.onSurfaceVariant,
  },
  statusTextOn: {
    color: v2Colors.onSuccessContainer,
  },
  toolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.sm,
  },
});
