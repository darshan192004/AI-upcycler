import { View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QrCodeView } from '@ai-upcycler/ui';

const SYNTHETIC_PAYLOAD = JSON.stringify({
  schema: 1,
  endpoint: 'http://192.168.1.24:1420',
});

describe('QrCodeView', () => {
  it('renders an accessible square QR grid for the master payload', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<QrCodeView value={SYNTHETIC_PAYLOAD} />);
    });

    const views = tree.root.findAllByType(View);
    const frame = views.find(
      (view) => view.props.accessibilityLabel === 'Mobile worker QR code',
    );
    expect(frame).toBeDefined();

    const moduleViews = views.filter((view) => typeof view.props.style?.[1]?.width === 'number');
    expect(moduleViews.length).toBeGreaterThan(400);
    expect(new Set(moduleViews.map((view) => view.props.style[1].width)).size).toBe(1);
  });
});
