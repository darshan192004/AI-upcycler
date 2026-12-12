/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories require modules inline */
import { jest } from '@jest/globals';
import { ScrollView } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createInMemorySecureStore } from '../worker/credentialStorage';
import PairingScreen from './PairingScreen';

const mockCamera: { props: Record<string, unknown> | null } = { props: null };

jest.mock('react-native-camera-kit', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Camera: (props: Record<string, unknown>) => {
      mockCamera.props = props;
      return React.createElement(View, { accessibilityLabel: 'fake-camera' });
    },
  };
});

function renderScreen(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <PairingScreen
        device={{ deviceId: 'phone-1', name: 'Test Phone', ramBytes: 8_000_000_000, bandwidthMbps: 0 }}
        transport={{ join: async () => undefined }}
        secureStore={createInMemorySecureStore()}
      />,
    );
  });
  return tree;
}

function pressScanButton(tree: ReactTestRenderer): void {
  const button = tree.root.findByProps({ accessibilityLabel: 'Scan master QR with camera' });
  act(() => {
    button.props.onPress();
  });
}

describe('PairingScreen camera capture', () => {
  it('opens the scanner overlay outside the ScrollView', () => {
    const tree = renderScreen();
    pressScanButton(tree);
    const overlays = tree.root.findAllByProps({ accessibilityLabel: 'Scan master QR code' });
    expect(overlays.length).toBeGreaterThan(0);
    const scroll = tree.root.findByType(ScrollView);
    expect(scroll.findAllByProps({ accessibilityLabel: 'Scan master QR code' })).toHaveLength(0);
    tree.unmount();
  });

  it('closes the scanner and surfaces the join error for an invalid payload', async () => {
    const tree = renderScreen();
    pressScanButton(tree);
    const onReadCode = mockCamera.props?.onReadCode as (e: unknown) => void;
    await act(async () => {
      onReadCode({ nativeEvent: { codeStringValue: 'not-a-qr-payload' } });
    });
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Scan master QR code' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityRole: 'alert' }).length).toBeGreaterThan(0);
    tree.unmount();
  });

  it('unmounts cleanly while the scanner is open', () => {
    const tree = renderScreen();
    pressScanButton(tree);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Scan master QR code' }).length).toBeGreaterThan(0);
    act(() => {
      tree.unmount();
    });
  });
});
