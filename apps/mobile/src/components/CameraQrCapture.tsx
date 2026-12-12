import { useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { V2Text, v2Colors, v2Space } from '@ai-upcycler/ui';

export interface CameraQrCaptureProps {
  onBarcode: (value: string) => void;
  onCancel: () => void;
}

interface CameraKitModule {
  Camera: React.ComponentType<Record<string, unknown>>;
}

/**
 * Full-screen camera QR capture overlay (react-native-camera-kit, CameraX +
 * ML Kit barcode). The library is required lazily inside the component so
 * environments without the native module (Jest, bare JS bundles) degrade to
 * an explanatory message instead of crashing at import time; the paste path
 * in QrScanner remains available. Scanning never logs the payload.
 */
export default function CameraQrCapture({
  onBarcode,
  onCancel,
}: CameraQrCaptureProps): ReactElement {
  const [cameraError, setCameraError] = useState<boolean>(false);
  let cameraKit: CameraKitModule | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cameraKit = require('react-native-camera-kit') as CameraKitModule;
  } catch {
    cameraKit = null;
  }

  const handleRead = (event: unknown): void => {
    const native = (event as { nativeEvent?: { codeStringValue?: unknown } } | null)
      ?.nativeEvent;
    const direct = (event as { codeStringValue?: unknown } | null)?.codeStringValue;
    const value = native?.codeStringValue ?? direct;
    if (typeof value === 'string' && value.length > 0) {
      onBarcode(value);
    }
  };

  return (
    <View style={styles.overlay} accessibilityLabel="Scan master QR code">
      <V2Text variant="headline-md">Scan master QR</V2Text>
      <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
        Point the camera at the pairing QR shown on the master device.
      </V2Text>
      {cameraKit !== null && !cameraError ? (
        <View style={styles.preview}>
          <cameraKit.Camera
            scanBarcode
            showFrame
            laserColor={v2Colors.primary}
            frameColor={v2Colors.primary}
            onReadCode={handleRead}
            onError={(): void => setCameraError(true)}
            style={styles.previewFill}
          />
        </View>
      ) : cameraError ? (
        <V2Text variant="body-md" color={v2Colors.error}>
          Camera unavailable (permission denied or no camera). Paste the pairing code instead.
        </V2Text>
      ) : (
        <V2Text variant="body-md" color={v2Colors.error}>
          Camera scanning is unavailable in this build. Paste the pairing code instead.
        </V2Text>
      )}
      {cameraKit !== null && !cameraError && (
        <V2Text variant="body-sm" color={v2Colors.onSurfaceVariant}>
          If no preview appears, camera permission may be denied — cancel and paste the code instead.
        </V2Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cancel QR scan"
        onPress={onCancel}
        style={({ pressed }) => [styles.cancel, pressed && styles.cancelPressed]}
      >
        <V2Text variant="label-md" color={v2Colors.primary}>
          Cancel
        </V2Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    backgroundColor: v2Colors.surface,
    bottom: 0,
    gap: v2Space.md,
    left: 0,
    padding: v2Space.lg,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 10,
  },
  preview: {
    borderColor: v2Colors.outlineVariant,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
  },
  previewFill: {
    flex: 1,
  },
  cancel: {
    alignItems: 'center',
    borderColor: v2Colors.outlineVariant,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: v2Space.lg,
  },
  cancelPressed: {
    opacity: 0.85,
  },
});
