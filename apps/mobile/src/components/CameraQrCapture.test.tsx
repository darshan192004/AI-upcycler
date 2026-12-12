/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories require modules inline */
import { jest } from '@jest/globals';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { act } from 'react-test-renderer';
import CameraQrCapture from './CameraQrCapture';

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

function renderCapture(onBarcode: (v: string) => void, onCancel: () => void): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<CameraQrCapture onBarcode={onBarcode} onCancel={onCancel} />);
  });
  return tree;
}

function allText(tree: ReactTestRenderer): string {
  return tree.root
    .findAll((node) => typeof node.props.children === 'string')
    .map((node) => node.props.children as string)
    .join(' ');
}

describe('CameraQrCapture', () => {
  it('forwards the scanned code string to onBarcode', () => {
    const onBarcode = jest.fn();
    const tree = renderCapture(onBarcode, jest.fn());
    const onReadCode = mockCamera.props?.onReadCode as (e: unknown) => void;
    expect(typeof onReadCode).toBe('function');
    act(() => {
      onReadCode({ nativeEvent: { codeStringValue: 'PAYLOAD-123' } });
    });
    expect(onBarcode).toHaveBeenCalledWith('PAYLOAD-123');
    tree.unmount();
  });

  it('ignores barcode events without a usable code string', () => {
    const onBarcode = jest.fn();
    const tree = renderCapture(onBarcode, jest.fn());
    const onReadCode = mockCamera.props?.onReadCode as (e: unknown) => void;
    act(() => {
      onReadCode({ nativeEvent: {} });
      onReadCode(null);
    });
    expect(onBarcode).not.toHaveBeenCalled();
    tree.unmount();
  });

  it('calls onCancel from the cancel button', () => {
    const onCancel = jest.fn();
    const tree = renderCapture(jest.fn(), onCancel);
    const cancel = tree.root.findByProps({ accessibilityLabel: 'Cancel QR scan' });
    act(() => {
      cancel.props.onPress();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    tree.unmount();
  });

  it('shows an honest unavailable message when the camera errors', () => {
    const tree = renderCapture(jest.fn(), jest.fn());
    const onError = mockCamera.props?.onError as () => void;
    expect(typeof onError).toBe('function');
    act(() => {
      onError();
    });
    expect(allText(tree)).toContain('Camera unavailable');
    tree.unmount();
  });
});
