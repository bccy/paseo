import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Image } from "expo-image";
import Puzzle from "lucide-react-native/icons/puzzle";
import { StyleSheet as ThemedStyleSheet, withUnistyles } from "react-native-unistyles";
import type { ProviderIconComponent } from "@/components/provider-icons";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { PressHighlight } from "@/components/ui/press-highlight";
import { inlineUnistylesStyle } from "@/styles/unistyles-inline-style";
import type { PetSlashCommand, PetSlashCommandTab } from "./pet-slash-commands";

/**
 * The desk pet's slash-command sheet.
 *
 * Extracted from `pet-overlay.tsx` so that file's render tree stops at the JSX
 * depth the project allows, and because the sheet has its own obligations the pet
 * sprite does not: it is a modal surface, so it owns the Android back button and
 * tells accessibility that it covers the screen.
 *
 * It is drawn with plain views on purpose — the overlay sits at the app root and
 * must not depend on a particular screen's bottom-sheet provider.
 */

/** Paseo's own mark, so its commands and skills are visually distinct. */
const PASEO_MARK = require("../../assets/images/favicon-light.png");

/** Theme-reactive plugin icon without calling `useUnistyles()`. */
const ThemedPluginIcon = withUnistyles(Puzzle, mutedIconColorMapping);

type SizedIconComponent = ComponentType<{ size: number }>;

const themedProviderIconCache = new WeakMap<ProviderIconComponent, SizedIconComponent>();

/**
 * Wraps a provider icon with `withUnistyles` once per component reference so
 * theme switches repaint the glyph without calling `useUnistyles()` or
 * remounting the icon node on every render.
 */
function getThemedProviderIcon(ProviderIcon: ProviderIconComponent): SizedIconComponent {
  const cached = themedProviderIconCache.get(ProviderIcon);
  if (cached) return cached;
  const Wrapped = withUnistyles(ProviderIcon, mutedIconColorMapping);
  function ThemedProviderIcon({ size }: { size: number }) {
    return <Wrapped size={size} />;
  }
  ThemedProviderIcon.displayName = `PetThemedProviderIcon(${ProviderIcon.displayName ?? ProviderIcon.name ?? "Provider"})`;
  themedProviderIconCache.set(ProviderIcon, ThemedProviderIcon);
  return ThemedProviderIcon;
}

/**
 * Theme-free content container style for vertical command lists:
 * `contentContainerStyle` is a documented Unistyles trap (`docs/unistyles.md`).
 */
const LIST_SCROLL_CONTENT_STYLE = { paddingBottom: 4 } as const;

const TAB_SELECTED_STATE = { selected: true } as const;
const TAB_UNSELECTED_STATE = { selected: false } as const;

function buildRowAccessibilityLabel(command: PetSlashCommand): string {
  if (command.execution === "insert") return `${command.label}，填入输入框`;
  if (command.execution === "confirm") return `${command.label}，确认后执行`;
  return `${command.label}，立即执行`;
}

function CommandItemIcon({
  icon,
  ThemedProviderIcon,
}: {
  icon: PetSlashCommand["icon"];
  ThemedProviderIcon: SizedIconComponent;
}) {
  if (icon === "paseo") {
    return <Image source={PASEO_MARK} style={styles.menuItemMark} contentFit="contain" />;
  }
  if (icon === "plugin") {
    return <ThemedPluginIcon size={16} />;
  }
  return <ThemedProviderIcon size={16} />;
}

const CommandRow = memo(function CommandRow({
  command,
  ThemedProviderIcon,
  onSelect,
}: {
  command: PetSlashCommand;
  ThemedProviderIcon: SizedIconComponent;
  onSelect: (command: PetSlashCommand) => void;
}) {
  const handlePress = useCallback(() => onSelect(command), [onSelect, command]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={buildRowAccessibilityLabel(command)}
      onPress={handlePress}
      style={styles.menuItem}
    >
      <View style={styles.menuItemRow}>
        <View style={styles.menuItemIconSlot}>
          <CommandItemIcon icon={command.icon} ThemedProviderIcon={ThemedProviderIcon} />
        </View>
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.menuItemLabel}>
          {command.label}
        </Text>
      </View>
    </PressHighlight>
  );
});

const CommandListPage = memo(function CommandListPage({
  items,
  emptyText,
  ThemedProviderIcon,
  onSelect,
  scrollHeight,
  pageWidth,
}: {
  items: readonly PetSlashCommand[];
  emptyText: string;
  ThemedProviderIcon: SizedIconComponent;
  onSelect: (command: PetSlashCommand) => void;
  scrollHeight: number;
  pageWidth?: number;
}) {
  const scrollStyle = useMemo(
    () => inlineUnistylesStyle({ maxHeight: scrollHeight }),
    [scrollHeight],
  );
  const pageStyle = useMemo(
    () =>
      pageWidth !== undefined && pageWidth > 0
        ? inlineUnistylesStyle({ width: pageWidth })
        : undefined,
    [pageWidth],
  );

  return (
    <View style={pageStyle}>
      <ScrollView
        style={scrollStyle}
        contentContainerStyle={LIST_SCROLL_CONTENT_STYLE}
        nestedScrollEnabled
        showsVerticalScrollIndicator
      >
        {items.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>{emptyText}</Text>
          </View>
        ) : (
          items.map((command) => (
            <CommandRow
              key={command.id}
              command={command}
              ThemedProviderIcon={ThemedProviderIcon}
              onSelect={onSelect}
            />
          ))
        )}
      </ScrollView>
    </View>
  );
});

const TabBar = memo(function TabBar({
  activeTab,
  onSelectTab,
}: {
  activeTab: PetSlashCommandTab;
  onSelectTab: (tab: PetSlashCommandTab) => void;
}) {
  const handleSelectCommand = useCallback(() => onSelectTab("command"), [onSelectTab]);
  const handleSelectSkill = useCallback(() => onSelectTab("skill"), [onSelectTab]);

  return (
    <View style={styles.tabBar} accessibilityRole="tablist">
      <PressHighlight
        accessibilityRole="tab"
        accessibilityState={activeTab === "command" ? TAB_SELECTED_STATE : TAB_UNSELECTED_STATE}
        accessibilityLabel="命令"
        onPress={handleSelectCommand}
        style={[styles.tabButton, activeTab === "command" && styles.tabButtonActive]}
      >
        <Text style={[styles.tabLabel, activeTab === "command" && styles.tabLabelActive]}>
          命令
        </Text>
      </PressHighlight>
      <PressHighlight
        accessibilityRole="tab"
        accessibilityState={activeTab === "skill" ? TAB_SELECTED_STATE : TAB_UNSELECTED_STATE}
        accessibilityLabel="技能"
        onPress={handleSelectSkill}
        style={[styles.tabButton, activeTab === "skill" && styles.tabButtonActive]}
      >
        <Text style={[styles.tabLabel, activeTab === "skill" && styles.tabLabelActive]}>技能</Text>
      </PressHighlight>
    </View>
  );
});

interface PetCommandMenuProps {
  readonly visible: boolean;
  readonly commands: readonly PetSlashCommand[];
  readonly skills: readonly PetSlashCommand[];
  readonly ProviderIcon: ProviderIconComponent;
  readonly onSelect: (command: PetSlashCommand) => void;
  readonly onClose: () => void;
  /** Bottom safe area, so the sheet clears the home indicator. */
  readonly bottomInset: number;
  /** Window height, for the capped scroll region. */
  readonly windowHeight: number;
}

export function PetCommandMenu({
  visible,
  commands,
  skills,
  ProviderIcon,
  onSelect,
  onClose,
  bottomInset,
  windowHeight,
}: PetCommandMenuProps) {
  const hasSkills = skills.length > 0;
  const [activeTab, setActiveTab] = useState<PetSlashCommandTab>("command");
  const [pagerWidth, setPagerWidth] = useState(0);
  const pagerRef = useRef<ScrollView | null>(null);
  const prevPagerWidthRef = useRef(0);

  // Every time the menu opens (or loses all skills), reset to the Commands tab.
  useEffect(() => {
    if (!visible) {
      setActiveTab("command");
      return;
    }
    setActiveTab("command");
    pagerRef.current?.scrollTo({ x: 0, y: 0, animated: false });
  }, [visible]);

  useEffect(() => {
    if (!hasSkills && activeTab !== "command") {
      setActiveTab("command");
    }
  }, [activeTab, hasSkills]);

  // Keep the horizontal pager aligned when screen rotation or window resize
  // changes the sheet width while on the Skills page.
  useEffect(() => {
    if (pagerWidth === prevPagerWidthRef.current) return;
    prevPagerWidthRef.current = pagerWidth;
    if (!visible || !hasSkills || pagerWidth <= 0) return;
    pagerRef.current?.scrollTo({
      x: activeTab === "skill" ? pagerWidth : 0,
      y: 0,
      animated: false,
    });
  }, [activeTab, hasSkills, pagerWidth, visible]);

  // Android's back gesture must close the sheet, not leave the app. Returning true
  // consumes the press; subscribing only while visible keeps the handler from
  // swallowing back presses on every other screen.
  useEffect(() => {
    if (!visible) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [visible, onClose]);

  const scrollHeight = useMemo(() => Math.min(windowHeight * 0.55, 420), [windowHeight]);
  const ThemedProviderIcon = useMemo(() => getThemedProviderIcon(ProviderIcon), [ProviderIcon]);

  const handlePagerLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0) {
      setPagerWidth((current) => (current === nextWidth ? current : nextWidth));
    }
  }, []);

  const handleSelectTab = useCallback(
    (tab: PetSlashCommandTab) => {
      setActiveTab(tab);
      if (hasSkills && pagerWidth > 0) {
        pagerRef.current?.scrollTo({
          x: tab === "skill" ? pagerWidth : 0,
          y: 0,
          animated: true,
        });
      }
    },
    [hasSkills, pagerWidth],
  );

  const syncTabFromOffset = useCallback(
    (offsetX: number) => {
      if (pagerWidth <= 0) return;
      const nextTab: PetSlashCommandTab = offsetX >= pagerWidth / 2 ? "skill" : "command";
      setActiveTab((current) => (current === nextTab ? current : nextTab));
    },
    [pagerWidth],
  );

  const handlePagerMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      syncTabFromOffset(event.nativeEvent.contentOffset.x);
    },
    [syncTabFromOffset],
  );

  const handlePagerScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const velocityX = event.nativeEvent.velocity?.x;
      // When the drag ends without momentum (or on web where momentum events
      // may not fire), settle the active tab indicator directly from offset.
      if (velocityX === undefined || Math.abs(velocityX) < 0.05) {
        syncTabFromOffset(event.nativeEvent.contentOffset.x);
      }
    },
    [syncTabFromOffset],
  );

  const backdropStyle = useMemo(
    () => [styles.menuBackdrop, inlineUnistylesStyle({ paddingBottom: bottomInset + 12 })],
    [bottomInset],
  );

  if (!visible) return null;

  return (
    <View
      style={backdropStyle}
      // A modal surface for assistive tech: the pet behind it is not reachable
      // while the sheet is open.
      accessibilityViewIsModal
    >
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel="关闭命令菜单"
        onPress={onClose}
        style={styles.menuDismiss}
      />
      <View style={styles.menuSheet}>
        <Text style={styles.menuTitle}>桌宠命令</Text>
        {hasSkills ? <TabBar activeTab={activeTab} onSelectTab={handleSelectTab} /> : null}
        <View style={styles.pagerViewport} onLayout={handlePagerLayout}>
          {hasSkills && pagerWidth > 0 ? (
            <ScrollView
              ref={pagerRef}
              horizontal
              pagingEnabled
              directionalLockEnabled
              nestedScrollEnabled
              bounces={false}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handlePagerMomentumScrollEnd}
              onScrollEndDrag={handlePagerScrollEndDrag}
            >
              <CommandListPage
                items={commands}
                emptyText="当前会话暂无可用命令"
                ThemedProviderIcon={ThemedProviderIcon}
                onSelect={onSelect}
                scrollHeight={scrollHeight}
                pageWidth={pagerWidth}
              />
              <CommandListPage
                items={skills}
                emptyText="当前会话暂无可用技能"
                ThemedProviderIcon={ThemedProviderIcon}
                onSelect={onSelect}
                scrollHeight={scrollHeight}
                pageWidth={pagerWidth}
              />
            </ScrollView>
          ) : (
            <CommandListPage
              items={activeTab === "skill" && hasSkills ? skills : commands}
              emptyText={
                activeTab === "skill" && hasSkills ? "当前会话暂无可用技能" : "当前会话暂无可用命令"
              }
              ThemedProviderIcon={ThemedProviderIcon}
              onSelect={onSelect}
              scrollHeight={scrollHeight}
            />
          )}
        </View>
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel="关闭命令菜单"
          onPress={onClose}
          style={styles.menuCancelButton}
        >
          <Text style={styles.menuCancelLabel}>取消</Text>
        </PressHighlight>
      </View>
    </View>
  );
}

/**
 * The sheet's own styles.
 *
 * Unistyles (not `useUnistyles()`, which `docs/unistyles.md` bans): the Babel
 * plugin tracks the theme reads inside the factory, so a theme or colour-scheme
 * change repaints the sheet without re-rendering the whole overlay.
 */
const styles = ThemedStyleSheet.create((theme) => ({
  menuBackdrop: {
    ...StyleSheet.absoluteFill,
    justifyContent: "flex-end",
    // A dim scrim, not a themed surface: it has to darken whatever screen the sheet
    // opens over, in light and dark mode alike.
    backgroundColor: "rgba(0, 0, 0, 0.35)",
  },
  menuDismiss: {
    ...StyleSheet.absoluteFill,
  },
  menuSheet: {
    marginHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: theme.colors.background,
    borderColor: theme.colors.border,
  },
  menuTitle: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 8,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  tabBar: {
    flexDirection: "row",
    marginHorizontal: 12,
    marginBottom: 6,
    padding: 3,
    borderRadius: 10,
    backgroundColor: theme.colors.surface2,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    borderRadius: 8,
  },
  tabButtonActive: {
    backgroundColor: theme.colors.surfaceSegmentThumb,
  },
  tabLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: "500",
  },
  tabLabelActive: {
    color: theme.colors.foreground,
    fontWeight: "600",
  },
  pagerViewport: {
    overflow: "hidden",
  },
  menuItem: {
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  menuItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  menuItemIconSlot: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  menuItemMark: {
    width: 16,
    height: 16,
  },
  menuItemLabel: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
  },
  emptyState: {
    paddingHorizontal: 16,
    paddingVertical: 20,
    alignItems: "center",
  },
  emptyStateText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  menuCancelButton: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.border,
  },
  menuCancelLabel: {
    textAlign: "center",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.content,
  },
}));
