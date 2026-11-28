export { default as DeviceList } from './DeviceList';
export type {
  DeviceListHealth,
  DeviceListProps,
  DeviceListRole,
  DeviceListRow,
} from './DeviceList';

export const roleColors = {
  master: '#5B8CFF',
  worker: '#34D399',
  off: '#9CA3AF',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
} as const;
