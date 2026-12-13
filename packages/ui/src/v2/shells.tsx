import type { ReactElement, ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import V2Icon, { iconEdge, type V2IconName } from './Icon';
import { StatusDot, V2Text } from './surfaces';
import { VerticalMeter } from './instruments';
import { v2Colors, v2Radius, v2Space, withAlpha } from './tokens';

/* --------------------------------------------------------------- brand */

export function BrandMark({ size = 20 }: { size?: number }): ReactElement {
  // Hexagon outline + stem/chevron inner glyph (reference logo geometry,
  // drawn with edge bars to match the design's SVG path proportions).
  const stroke = Math.max(1.3, size * 0.09);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.38;
  const verts = [90, 30, -30, -90, -150, 150].map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return [cx + Math.cos(rad) * r, cy - Math.sin(rad) * r] as const;
  });
  return (
    <View style={{ height: size, width: size }}>
      {verts.map((point, i) => {
        const next = verts[(i + 1) % verts.length]!;
        return (
          <View
            key={`e-${i}`}
            style={iconEdge(point[0], point[1], next[0], next[1], stroke, v2Colors.primary)}
          />
        );
      })}
      <View style={iconEdge(cx, size * 0.33, cx, size * 0.67, stroke, v2Colors.secondary)} />
      <View
        style={iconEdge(size * 0.33, size * 0.42, cx, size * 0.5, stroke, v2Colors.secondary)}
      />
      <View
        style={iconEdge(cx, size * 0.5, size * 0.67, size * 0.42, stroke, v2Colors.secondary)}
      />
    </View>
  );
}

/* ------------------------------------------------------- desktop shell */

export type DesktopRoute =
  | 'tensor'
  | 'workbench'
  | 'models'
  | 'topology'
  | 'api'
  | 'logs'
  | 'settings';

export interface DesktopShellProps {
  active: DesktopRoute;
  onNavigate: (route: DesktopRoute) => void;
  screenTitle: string;
  engineEndpoint?: string;
  roleLabel: string;
  roleColor: string;
  onCycleRole: () => void;
  onOpenWorkbench: () => void;
  memValue?: number;
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

interface RailItem {
  route: DesktopRoute;
  icon: V2IconName;
  label: string;
  pulseDot?: boolean;
}

const RAIL_ITEMS: readonly RailItem[] = [
  { route: 'tensor', icon: 'monitoring', label: 'Tensor Control' },
  { route: 'workbench', icon: 'terminal', label: 'AI Workbench' },
  { route: 'models', icon: 'box', label: 'GGUF Models' },
  { route: 'topology', icon: 'hub', label: 'Cluster Topology', pulseDot: true },
  { route: 'api', icon: 'api', label: 'Loopback API' },
  { route: 'logs', icon: 'receipt', label: 'Activity Logs' },
];

/** 64px studio rail + 56px hardware top bar, shared by every desktop screen. */
export function DesktopShell({
  active,
  onNavigate,
  screenTitle,
  engineEndpoint = '127.0.0.1:8080',
  roleLabel,
  roleColor,
  onCycleRole,
  onOpenWorkbench,
  memValue = 0.4,
  children,
  contentStyle,
}: DesktopShellProps): ReactElement {
  return (
    <View style={styles.desktopRoot}>
      <View style={styles.rail}>
        <View style={styles.railTop}>
          <View accessibilityLabel="AI-Upcycler home" style={styles.brandTile}>
            <BrandMark />
          </View>
          <View accessibilityRole="menu" style={styles.railNav}>
            {RAIL_ITEMS.map((item) => {
              const selected = active === item.route;
              return (
                <Pressable
                  accessibilityLabel={item.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={item.route}
                  onPress={(): void => onNavigate(item.route)}
                  style={({ pressed }) => [
                    styles.railButton,
                    selected && styles.railButtonActive,
                    pressed && !selected && styles.railButtonHover,
                  ]}
                >
                  <V2Icon
                    color={selected ? v2Colors.primary : v2Colors.onSurfaceVariant}
                    name={item.icon}
                    size={20}
                  />
                  {item.pulseDot === true && (
                    <View style={styles.railPulseDot}>
                      <StatusDot pulse size={8} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.railBottom}>
          <View accessibilityLabel="Host RAM 40%" style={styles.memBlock}>
            <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
              MEM
            </V2Text>
            <VerticalMeter height={48} value={memValue} />
          </View>
          <Pressable
            accessibilityLabel="Settings"
            accessibilityRole="button"
            accessibilityState={{ selected: active === 'settings' }}
            onPress={(): void => onNavigate('settings')}
            style={({ pressed }) => [
              styles.railButton,
              active === 'settings' && styles.railButtonActive,
              pressed && active !== 'settings' && styles.railButtonHover,
            ]}
          >
            <V2Icon
              color={active === 'settings' ? v2Colors.primary : v2Colors.onSurfaceVariant}
              name="settings"
              size={20}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.desktopWorkspace}>
        <View style={styles.topBar}>
          <View style={styles.topBarTitle}>
            <V2Text variant="title-lg">AI-Upcycler</V2Text>
            <V2Text variant="body-md" color={v2Colors.outlineVariant}>
              /
            </V2Text>
            <V2Text variant="mono-md" color={v2Colors.onSurfaceVariant}>
              {screenTitle}
            </V2Text>
          </View>

          <View style={styles.topBarActions}>
            <View accessibilityLabel="Engine status" style={styles.enginePill}>
              <StatusDot color={v2Colors.success} pulse size={7} />
              <V2Text variant="mono-sm">llama-server</V2Text>
              <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                {engineEndpoint.replace(/^https?:\/\//, '')}
              </V2Text>
            </View>
            <Pressable
              accessibilityLabel={`Current role: ${roleLabel}. Tap to change role.`}
              accessibilityRole="button"
              onPress={onCycleRole}
              style={({ pressed }) => [styles.roleChip, pressed && styles.pressed]}
            >
              <View style={[styles.roleDot, { backgroundColor: roleColor }]} />
              <V2Text variant="label-md">{roleLabel}</V2Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Open Workbench"
              accessibilityRole="button"
              onPress={onOpenWorkbench}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <V2Icon color={v2Colors.onPrimary} name="openWindow" size={16} />
              <V2Text variant="label-md" color={v2Colors.onPrimary}>
                Open Workbench
              </V2Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.desktopContent, contentStyle]}>{children}</View>
      </View>
    </View>
  );
}

/* -------------------------------------------------------- mobile shell */

export type MobileTab = 'worker' | 'models' | 'telemetry' | 'settings';

export interface MobileShellProps {
  active: MobileTab;
  onSelect: (tab: MobileTab) => void;
  headerLabel: string;
  headerStatus: string;
  children: ReactNode;
}

const DOCK_ITEMS: readonly { tab: MobileTab; icon: V2IconName; label: string }[] = [
  { tab: 'worker', icon: 'speed', label: 'Worker' },
  { tab: 'models', icon: 'box', label: 'Models' },
  { tab: 'telemetry', icon: 'hub', label: 'Telemetry' },
  { tab: 'settings', icon: 'settings', label: 'Settings' },
];

/** Shared mobile header + four-item tactile dock. */
export function MobileShell({
  active,
  onSelect,
  headerLabel,
  headerStatus,
  children,
}: MobileShellProps): ReactElement {
  const headerTone = headerStatus.includes('READY')
    ? v2Colors.success
    : headerStatus.includes('OFF')
      ? v2Colors.warning
      : v2Colors.onSurfaceVariant;
  return (
    <View style={styles.mobileRoot}>
      <View style={styles.mobileHeader}>
        <View style={styles.mobileHeaderLeft}>
          <StatusDot color={headerTone} pulse={headerTone === v2Colors.success} size={10} />
          <V2Text variant="mono-md">{headerLabel}</V2Text>
        </View>
        <V2Text variant="mono-sm" color={headerTone}>
          {headerStatus}
        </V2Text>
      </View>

      <View style={styles.mobileBody}>{children}</View>

      <View accessibilityLabel="Mobile dock" accessibilityRole="tablist" style={styles.dock}>
        {DOCK_ITEMS.map((item) => {
          const selected = active === item.tab;
          return (
            <Pressable
              accessibilityLabel={`${item.label} tab`}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              key={item.tab}
              onPress={(): void => onSelect(item.tab)}
              style={({ pressed }) => [
                styles.dockItem,
                selected && styles.dockItemActive,
                pressed && !selected && styles.dockItemPressed,
              ]}
            >
              <V2Icon
                color={selected ? v2Colors.primary : v2Colors.onSurfaceVariant}
                name={item.icon}
                size={18}
              />
              <V2Text
                variant="label-sm"
                color={selected ? v2Colors.primary : v2Colors.onSurfaceVariant}
              >
                {item.label}
              </V2Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  brandTile: {
    alignItems: 'center',
    backgroundColor: v2Colors.primaryContainer,
    borderColor: withAlpha(v2Colors.primary, 0.5),
    borderRadius: v2Radius.base,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  desktopContent: {
    flex: 1,
    minHeight: 0,
  },
  desktopRoot: {
    backgroundColor: v2Colors.surface,
    flex: 1,
    flexDirection: 'row',
  },
  desktopWorkspace: {
    flex: 1,
    minWidth: 0,
  },
  dock: {
    backgroundColor: v2Colors.surfaceSidebar,
    borderTopColor: v2Colors.outlineVariant,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: v2Space.xs,
    paddingHorizontal: v2Space.sm,
    paddingVertical: v2Space.xs,
  },
  dockItem: {
    alignItems: 'center',
    borderRadius: v2Radius.base,
    flex: 1,
    gap: 2,
    justifyContent: 'center',
    minHeight: 48,
  },
  dockItemActive: {
    backgroundColor: v2Colors.surfaceElevated,
  },
  dockItemPressed: {
    backgroundColor: v2Colors.surfaceHover,
  },
  enginePill: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    paddingHorizontal: v2Space.md,
    paddingVertical: 2,
  },
  memBlock: {
    alignItems: 'center',
    gap: 4,
  },
  mobileBody: {
    flex: 1,
    minHeight: 0,
  },
  mobileHeader: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceSidebar,
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: v2Space.lg,
    paddingVertical: v2Space.md,
  },
  mobileHeaderLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.sm,
  },
  mobileRoot: {
    backgroundColor: v2Colors.surface,
    flex: 1,
    justifyContent: 'space-between',
  },
  pressed: {
    opacity: 0.85,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: v2Colors.primary,
    borderRadius: v2Radius.base,
    flexDirection: 'row',
    gap: v2Space.sm,
    minHeight: 36,
    paddingHorizontal: v2Space.lg,
    paddingVertical: v2Space.xs,
  },
  rail: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceSidebar,
    borderRightColor: v2Colors.outlineVariant,
    borderRightWidth: 1,
    justifyContent: 'space-between',
    paddingVertical: v2Space.lg,
    width: 64,
  },
  railBottom: {
    alignItems: 'center',
    gap: v2Space.md,
  },
  railButton: {
    alignItems: 'center',
    borderRadius: v2Radius.base,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  railButtonActive: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: withAlpha(v2Colors.primary, 0.5),
    borderWidth: 1,
  },
  railButtonHover: {
    backgroundColor: v2Colors.surfaceHover,
  },
  railNav: {
    alignItems: 'center',
    gap: v2Space.sm,
  },
  railPulseDot: {
    position: 'absolute',
    right: 6,
    top: 6,
  },
  railTop: {
    alignItems: 'center',
    gap: v2Space.xl,
  },
  roleChip: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceCard,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    minHeight: 26,
    paddingHorizontal: v2Space.md,
  },
  roleDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  topBar: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceSidebar,
    borderBottomColor: v2Colors.outlineVariant,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: v2Space.lg,
    height: 56,
    justifyContent: 'space-between',
    paddingHorizontal: v2Space.xl,
  },
  topBarActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.md,
  },
  topBarTitle: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.md,
    flexShrink: 1,
  },
});
