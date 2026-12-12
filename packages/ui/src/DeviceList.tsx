import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { V2Text } from './v2/surfaces';
import { v2Colors, v2Radius, v2Space, withAlpha } from './v2/tokens';

export type DeviceListRole = 'master' | 'worker' | 'off';
export type DeviceListHealth = 'healthy' | 'degraded' | 'offline';

export interface DeviceListRow {
  deviceId: string;
  name: string;
  role: DeviceListRole;
  health: DeviceListHealth;
  ramBytes: number;
  bandwidthMbps: number;
}

export interface DeviceListProps {
  devices: DeviceListRow[];
  onRoleChange: (deviceId: string, role: DeviceListRole) => void;
  onUnpair: (deviceId: string) => void;
  disabled?: boolean;
}

const ROLES: readonly DeviceListRole[] = ['master', 'worker', 'off'];

const HEALTH_COLORS: Record<DeviceListHealth, string> = {
  healthy: v2Colors.success,
  degraded: v2Colors.warning,
  offline: v2Colors.error,
};

export default function DeviceList({
  devices,
  onRoleChange,
  onUnpair,
  disabled = false,
}: DeviceListProps): ReactElement {
  if (devices.length === 0) {
    return (
      <V2Text variant="body-md" color={v2Colors.onSurfaceVariant} style={styles.empty}>
        No paired devices yet.
      </V2Text>
    );
  }

  return (
    <ScrollView style={styles.list}>
      {devices.map((device) => (
        <View accessibilityLabel={`Device ${device.name}`} key={device.deviceId} style={styles.row}>
          <View style={styles.rowHeader}>
            <Text style={styles.name}>{device.name}</Text>
            <View style={styles.healthPill}>
              <View
                style={[styles.healthDot, { backgroundColor: HEALTH_COLORS[device.health] }]}
              />
              <V2Text variant="mono-sm" color={HEALTH_COLORS[device.health]}>
                {device.health}
              </V2Text>
            </View>
          </View>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            ROLE {device.role.toUpperCase()}
          </V2Text>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            {Math.round(device.ramBytes / 1_000_000)} MB · {device.bandwidthMbps} Mbps
          </V2Text>
          <View style={styles.actions}>
            {ROLES.map((role) => {
              const selected = device.role === role;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Set ${device.name} role to ${role}`}
                  accessibilityState={{ selected }}
                  disabled={disabled || selected}
                  key={role}
                  onPress={(): void => onRoleChange(device.deviceId, role)}
                  style={[
                    styles.smallButton,
                    selected && styles.smallButtonActive,
                    (disabled || selected) && styles.smallButtonDisabled,
                  ]}
                >
                  <Text style={[styles.smallButtonText, selected && styles.smallButtonTextActive]}>
                    {role}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unpair ${device.name}`}
              disabled={disabled}
              onPress={(): void => onUnpair(device.deviceId)}
              style={[styles.unpairButton, disabled && styles.smallButtonDisabled]}
            >
              <Text style={styles.unpairText}>Unpair</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
    marginTop: v2Space.sm,
  },
  empty: {
    marginTop: v2Space.lg,
  },
  healthDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  healthPill: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.xs,
  },
  list: {
    marginTop: v2Space.lg,
  },
  name: {
    color: v2Colors.onSurface,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  row: {
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    gap: v2Space.xs,
    marginBottom: v2Space.md,
    padding: v2Space.md,
  },
  rowHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.sm,
    justifyContent: 'space-between',
  },
  smallButton: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 34,
    minWidth: 64,
    paddingHorizontal: v2Space.sm,
  },
  smallButtonActive: {
    backgroundColor: v2Colors.primaryContainer,
    borderColor: withAlpha(v2Colors.primary, 0.5),
  },
  smallButtonDisabled: {
    opacity: 0.45,
  },
  smallButtonText: {
    color: v2Colors.onSurfaceVariant,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  smallButtonTextActive: {
    color: v2Colors.onPrimaryContainer,
  },
  unpairButton: {
    alignItems: 'center',
    backgroundColor: v2Colors.errorContainer,
    borderColor: withAlpha(v2Colors.error, 0.4),
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 34,
    minWidth: 64,
    paddingHorizontal: v2Space.sm,
  },
  unpairText: {
    color: v2Colors.onErrorContainer,
    fontSize: 12,
    fontWeight: '600',
  },
});
