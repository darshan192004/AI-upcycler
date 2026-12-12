import { useMemo, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { buildQrMatrix } from './qrMatrix';
import { v2Colors, v2Radius } from './v2/tokens';

export interface QrCodeViewProps {
  value: string;
}

const MODULE_SIZE = 4;
const QUIET_ZONE_MODULES = 4;

/**
 * Renders a scannable QR symbol with a four-module quiet zone; no native camera
 * or image code. The symbol keeps its high-contrast light plate so cameras can
 * lock on, while the surrounding V2 card supplies the dark studio frame.
 */
export default function QrCodeView({ value }: QrCodeViewProps): ReactElement {
  const { rows } = useMemo(() => buildQrMatrix(value), [value]);
  const quietZone = QUIET_ZONE_MODULES * MODULE_SIZE;

  return (
    <View
      accessibilityLabel="Mobile worker QR code"
      accessible
      style={[styles.frame, { padding: quietZone }]}
    >
      {rows.map((row, y) => (
        <View key={y} style={styles.row}>
          {row.map((dark, x) => (
            <View
              key={x}
              style={[
                styles.module,
                {
                  backgroundColor: dark ? '#000000' : v2Colors.onSurface,
                  height: MODULE_SIZE,
                  width: MODULE_SIZE,
                },
              ]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'flex-start',
    backgroundColor: v2Colors.onSurface,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
  },
  module: {},
  row: {
    flexDirection: 'row',
  },
});
