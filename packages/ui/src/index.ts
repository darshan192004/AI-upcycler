export { default as DeviceList } from './DeviceList';
export { default as MasterPairingPanel } from './MasterPairingPanel';
export { default as QrCodeView } from './QrCodeView';
export { default as ChatScreen } from './ChatScreen';
export { default as ImagesScreen } from './ImagesScreen';
export * from './imagesState';
export * from './lanListener';
export type {
  ChatScreenBadge,
  ChatScreenGenerationState,
  ChatScreenProps,
  ChatScreenStatus,
} from './ChatScreen';
export type {
  DeviceListHealth,
  DeviceListProps,
  DeviceListRole,
  DeviceListRow,
} from './DeviceList';
export type { MasterPairingPanelProps } from './MasterPairingPanel';
export type { QrCodeViewProps } from './QrCodeView';
export type { QrMatrix } from './qrMatrix';

// V2 "AI-Upcycler Studio" design system shared by the desktop and mobile shells.
export * from './v2/tokens';
export * from './v2/motion';
export * from './v2/surfaces';
export * from './v2/instruments';
export * from './v2/shells';
export { default as V2Icon } from './v2/Icon';
export type { V2IconName, V2IconProps } from './v2/Icon';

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
