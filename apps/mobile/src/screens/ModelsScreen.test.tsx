/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories require modules inline */
import { jest } from '@jest/globals';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ClusterState, ModelCatalogState } from '@ai-upcycler/engine-client';
import ModelsScreen from './ModelsScreen';

let mockPickImpl: () => Promise<unknown[]> = async () => [];

jest.mock('@react-native-documents/picker', () => ({
  pick: (): Promise<unknown[]> => mockPickImpl(),
  types: { allFiles: '*/*' },
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED', IN_PROGRESS: 'IN_PROGRESS' },
  isErrorWithCode: (error: unknown): boolean =>
    typeof error === 'object' && error !== null && 'code' in error,
}));

const emptyCatalog: ModelCatalogState = { models: [], activePlan: null };
const emptyCluster = { devices: [] } as unknown as ClusterState;

function renderScreen(onCatalogChange: (state: ModelCatalogState) => void): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <ModelsScreen
        catalog={emptyCatalog}
        cluster={emptyCluster}
        masterDeviceId="phone-1"
        onCatalogChange={onCatalogChange}
      />,
    );
  });
  return tree;
}

function pressByLabel(tree: ReactTestRenderer, label: string): void {
  act(() => {
    tree.root.findByProps({ accessibilityLabel: label }).props.onPress();
  });
}

async function pressByLabelAsync(tree: ReactTestRenderer, label: string): Promise<void> {
  await act(async () => {
    tree.root.findByProps({ accessibilityLabel: label }).props.onPress();
  });
}

function alertText(tree: ReactTestRenderer): string {
  const alerts = tree.root.findAllByProps({ accessibilityRole: 'alert' });
  return alerts.map((node) => String(node.props.children ?? '')).join(' ');
}

describe('mobile ModelsScreen GGUF import', () => {
  it('shows the honest empty state with an import action', () => {
    const tree = renderScreen(() => undefined);
    expect(tree.root.findByProps({ accessibilityLabel: 'Import GGUF model' })).toBeTruthy();
    const emptyTexts = tree.root.findAll(
      (node) => node.props.children === 'No GGUF models are registered on this master yet.',
    );
    expect(emptyTexts.length).toBeGreaterThan(0);
    tree.unmount();
  });

  it('registers the picked GGUF with its real size and the entered layer count', async () => {
    mockPickImpl = async () => [
      {
        uri: 'content://media/external/file/42',
        name: 'qwen2.5-0.5b-instruct-q4_k_m.gguf',
        size: 350_000_000,
        type: 'application/octet-stream',
        isVirtual: false,
        hasRequestedType: true,
      },
    ];
    const changes: ModelCatalogState[] = [];
    const tree = renderScreen((state) => changes.push(state));

    await pressByLabelAsync(tree, 'Import GGUF model');
    expect(
      tree.root.findByProps({ accessibilityLabel: 'Imported file pending registration' }),
    ).toBeTruthy();

    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'Total layers' }).props.onChangeText('28');
    });
    pressByLabel(tree, 'Register model');

    expect(changes).toHaveLength(1);
    expect(changes[0]?.models).toHaveLength(1);
    expect(changes[0]?.models[0]).toMatchObject({
      name: 'qwen2.5-0.5b-instruct-q4_k_m',
      path: 'content://media/external/file/42',
      bytes: 350_000_000,
      totalLayers: 28,
      ownerDeviceId: 'phone-1',
    });
    expect(alertText(tree)).toContain('Registered qwen2.5-0.5b-instruct-q4_k_m');
    tree.unmount();
  });

  it('requires a layer count before registering', async () => {
    mockPickImpl = async () => [
      {
        uri: 'content://media/external/file/7',
        name: 'tiny.gguf',
        size: 1_000_000,
        isVirtual: false,
      },
    ];
    const changes: ModelCatalogState[] = [];
    const tree = renderScreen((state) => changes.push(state));

    await pressByLabelAsync(tree, 'Import GGUF model');
    pressByLabel(tree, 'Register model');

    expect(changes).toHaveLength(0);
    expect(alertText(tree)).toContain('layer count');
    tree.unmount();
  });

  it('ignores picker cancellation silently', async () => {
    mockPickImpl = async () => {
      throw Object.assign(new Error('user cancelled'), { code: 'OPERATION_CANCELED' });
    };
    const changes: ModelCatalogState[] = [];
    const tree = renderScreen((state) => changes.push(state));

    await pressByLabelAsync(tree, 'Import GGUF model');

    expect(changes).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Imported file pending registration' }))
      .toHaveLength(0);
    expect(alertText(tree)).not.toContain('could not be opened');
    tree.unmount();
  });

  it('rejects non-GGUF files without registering', async () => {
    mockPickImpl = async () => [
      {
        uri: 'content://media/external/file/9',
        name: 'notes.txt',
        size: 1_200,
        isVirtual: false,
      },
    ];
    const changes: ModelCatalogState[] = [];
    const tree = renderScreen((state) => changes.push(state));

    await pressByLabelAsync(tree, 'Import GGUF model');

    expect(changes).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Imported file pending registration' }))
      .toHaveLength(0);
    expect(alertText(tree)).toContain('.gguf');
    tree.unmount();
  });
});
