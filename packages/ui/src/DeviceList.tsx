import type { ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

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

export default function DeviceList({
  devices,
  onRoleChange,
  onUnpair,
  disabled = false,
}: DeviceListProps): ReactElement {
  if (devices.length === 0) {
    return <Text style={styles.empty}>No paired devices yet.</Text>;
  }

  return (
    <ScrollView style={styles.list}>
      {devices.map((device) => (
        <View accessibilityLabel={`Device ${device.name}`} key={device.deviceId} style={styles.row}>
          <Text style={styles.name}>{device.name}</Text>
          <Text style={styles.detail}>Role: {device.role}</Text>
          <Text style={styles.detail}>Health: {device.health}</Text>
          <Text style={styles.detail}>
            Memory: {Math.round(device.ramBytes / 1_000_000)} MB · Link: {device.bandwidthMbps} Mbps
          </Text>
          <View style={styles.actions}>
            {ROLES.map((role) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Set ${device.name} role to ${role}`}
                disabled={disabled || device.role === role}
                key={role}
                onPress={(): void => onRoleChange(device.deviceId, role)}
                style={styles.smallButton}
              >
                <Text style={styles.smallButtonText}>{role}</Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Unpair ${device.name}`}
              disabled={disabled}
              onPress={(): void => onUnpair(device.deviceId)}
              style={styles.unpairButton}
            >
              <Text style={styles.smallButtonText}>Unpair</Text>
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
    marginTop: 10,
  },
  detail: {
    color: '#4B5563',
    fontSize: 14,
    marginTop: 4,
  },
  empty: {
    color: '#6B7280',
    fontSize: 15,
    marginTop: 16,
  },
  list: {
    marginTop: 16,
  },
  name: {
    fontSize: 17,
    fontWeight: '600',
  },
  row: {
    borderColor: '#E5E7EB',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    padding: 12,
  },
  smallButton: {
    alignItems: 'center',
    backgroundColor: '#E5E7EB',
    borderRadius: 8,
    marginRight: 8,
    marginTop: 8,
    minHeight: 40,
    minWidth: 72,
    justifyContent: 'center',
  },
  smallButtonText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '600',
  },
  unpairButton: {
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderRadius: 8,
    marginTop: 8,
    minHeight: 40,
    minWidth: 72,
    justifyContent: 'center',
  },
});
