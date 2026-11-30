import { createWebPortal } from "./web-portal";
import { usePathname } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Modal,
  Platform,
  Pressable as RawPressable,
  StyleSheet,
  StyleProp,
  View,
  ViewStyle,
} from "react-native";
import { ScrollView } from "./KeyboardAwareFields";
import { useAppTheme } from "./app-theme";
import { resolveFloatingListZIndex } from "./overlay-layers";

type Layout = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

type AnchoredDropdownProps = {
  visible: boolean;
  layout: Layout | null;
  container: Point | null;
  animationStyle: StyleProp<ViewStyle>;
  zIndex: number;
  maxHeight: number;
  nestedScrollEnabled: boolean;
  panelStyle?: StyleProp<ViewStyle>;
  scrollContentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  onRequestClose?: () => void;
  showVerticalScrollIndicator?: boolean;
  portalToBodyOnWeb?: boolean;
  interactiveRefs?: React.RefObject<View | null>[];
  density?: "default" | "compact" | "menu" | "popover";
  fitContent?: boolean;
  preferredWidth?: number;
  align?: "start" | "end";
  surface?: "glass" | "solid" | "none";
  activeItemId?: string;
  /** Opt-in visual density. Trigger coordinates remain physical viewport pixels. */
  visualScale?: number;
};

const DEFAULT_DROPDOWN_MAX_HEIGHT = 126;
const COMPACT_DROPDOWN_MAX_HEIGHT = 180;
const MENU_DROPDOWN_MAX_HEIGHT = 280;

export function AnchoredDropdown({
  visible,
  layout,
  container,
  animationStyle,
  zIndex = 300,
  maxHeight = 220,
  nestedScrollEnabled = false,
  panelStyle,
  scrollContentStyle,
  children,
  onRequestClose,
  showVerticalScrollIndicator = true,
  portalToBodyOnWeb = true,
  interactiveRefs,
  density = "default",
  fitContent = true,
  preferredWidth,
  align = "start",
  surface = "glass",
  activeItemId,
  visualScale = 1,
}: AnchoredDropdownProps) {
  const { colors, mode } = useAppTheme();
  const scale = Platform.OS === "web" && Number.isFinite(visualScale) && visualScale > 0 ? visualScale : 1;
  const scaled = scale !== 1;
  const [panelMeasurement, setPanelMeasurement] = useState<{ visible: boolean; height: number | null }>({ visible, height: null });
  if (panelMeasurement.visible !== visible) setPanelMeasurement({ visible, height: null });
  const measuredPanelHeight = panelMeasurement.visible === visible ? panelMeasurement.height : null;
  const [layoutViewport, setLayoutViewport] = useState<{ clientWidth: number; clientHeight: number } | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || !visible || typeof document === "undefined") return;
    // Read again on each opening: browser resizing does not invalidate a
    // compiler-memoized DOM property read. Resize already dismisses the menu.
    const viewport = document.documentElement;
    const frame = requestAnimationFrame(() => setLayoutViewport({ clientWidth: viewport.clientWidth, clientHeight: viewport.clientHeight }));
    return () => cancelAnimationFrame(frame);
  }, [visible]);
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || !visible || !activeItemId) return;
    const frame = requestAnimationFrame(() => {
      const viewport = scrollRef.current as unknown as HTMLElement | null;
      const item = document.getElementById(activeItemId);
      if (!viewport || !item || !viewport.contains(item)) return;
      const bounds = viewport.getBoundingClientRect();
      const row = item.getBoundingClientRect();
      if (row.top < bounds.top + 8 * scale) viewport.scrollTop -= (bounds.top + 8 * scale - row.top) / scale;
      else if (row.bottom > bounds.bottom - 8 * scale) viewport.scrollTop += (row.bottom - bounds.bottom + 8 * scale) / scale;
    });
    return () => cancelAnimationFrame(frame);
  }, [activeItemId, visible, layout, scale]);
  const panelRef = useRef<View | null>(null);
  const pathname = usePathname();
  const previousPathnameRef = useRef<string | null>(null);

  useEffect(() => {
    if (!visible) {
      previousPathnameRef.current = pathname ?? null;
      return;
    }

    if (
      previousPathnameRef.current &&
      pathname &&
      previousPathnameRef.current !== pathname
    ) {
      onRequestClose?.();
    }

    previousPathnameRef.current = pathname ?? null;
  }, [onRequestClose, pathname, visible]);

  useEffect(() => {
    if (Platform.OS !== "web" || !visible || typeof document === "undefined") return;

    const isEventInsidePanel = (target: EventTarget | null) => {
      if (!(target instanceof Node)) return false;

      const panelElement = panelRef.current as unknown as HTMLElement | null;
      if (panelElement?.contains(target)) return true;

      return (interactiveRefs ?? []).some((ref) => {
        const element = ref.current as unknown as HTMLElement | null;
        return Boolean(element?.contains(target));
      });
    };

    const isPointInsideTrigger = (event: PointerEvent) => {
      if (!layout) return false;
      return (
        event.clientX >= layout.x &&
        event.clientX <= layout.x + layout.width &&
        event.clientY >= layout.y &&
        event.clientY <= layout.y + layout.height
      );
    };

    const handleVisibilityOrBlur = () => {
      onRequestClose?.();
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (isEventInsidePanel(event.target) || isPointInsideTrigger(event)) return;
      onRequestClose?.();
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (isEventInsidePanel(event.target)) return;
      onRequestClose?.();
    };

    const handlePageScroll = (event: Event) => {
      const panelElement = panelRef.current as unknown as HTMLElement | null;
      if (panelElement?.contains(event.target as Node | null)) return;
      onRequestClose?.();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onRequestClose?.();
    };

    window.addEventListener("blur", handleVisibilityOrBlur);
    window.addEventListener("resize", handleVisibilityOrBlur);
    window.visualViewport?.addEventListener("resize", handleVisibilityOrBlur);
    document.addEventListener("visibilitychange", handleVisibilityOrBlur);
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("scroll", handlePageScroll, true);
    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("blur", handleVisibilityOrBlur);
      window.removeEventListener("resize", handleVisibilityOrBlur);
      window.visualViewport?.removeEventListener("resize", handleVisibilityOrBlur);
      document.removeEventListener("visibilitychange", handleVisibilityOrBlur);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("scroll", handlePageScroll, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [interactiveRefs, layout, onRequestClose, visible]);

  useEffect(() => {
    if (Platform.OS !== "web" || !visible || !layout) return;

    const element = scrollRef.current as unknown as HTMLElement | null;
    if (!element || typeof element.addEventListener !== "function") return;

    const handleWheel = (event: WheelEvent) => {
      const canScroll = element.scrollHeight > element.clientHeight + 1;
      if (!canScroll) {
        event.preventDefault();
        return;
      }

      const deltaY = event.deltaY;
      const atTop = element.scrollTop <= 0;
      const atBottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 1;
      const scrollingUp = deltaY < 0;
      const scrollingDown = deltaY > 0;

      if ((atTop && scrollingUp) || (atBottom && scrollingDown)) {
        event.preventDefault();
      }
    };

    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", handleWheel);
    };
  }, [layout, visible]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    if (!visible) return;

    document.body.classList.add("dropdown-scrollbars");
    document.documentElement.classList.add("dropdown-scrollbars");
    return () => {
      document.body.classList.remove("dropdown-scrollbars");
      document.documentElement.classList.remove("dropdown-scrollbars");
    };
  }, [visible]);

  useEffect(() => {
    if (Platform.OS !== "web" || !visible || !scrollRef.current) return;

    const element = scrollRef.current as unknown as HTMLElement | null;
    if (!element) return;

    const previous = {
      overflowX: element.style.overflowX,
      overflowY: element.style.overflowY,
      scrollbarWidth: element.style.scrollbarWidth,
      scrollbarColor: element.style.scrollbarColor,
      msOverflowStyle:
        (element.style as CSSStyleDeclaration & { msOverflowStyle?: string }).msOverflowStyle ?? "",
    };

    element.style.overflowX = "hidden";
    element.style.overflowY = fitContent ? "auto" : "scroll";
    element.style.scrollbarWidth = "thin";
    element.style.scrollbarColor = `${colors.border} transparent`;
    (element.style as CSSStyleDeclaration & { msOverflowStyle?: string }).msOverflowStyle = "auto";

    return () => {
      element.style.overflowX = previous.overflowX;
      element.style.overflowY = previous.overflowY;
      element.style.scrollbarWidth = previous.scrollbarWidth;
      element.style.scrollbarColor = previous.scrollbarColor;
      (element.style as CSSStyleDeclaration & { msOverflowStyle?: string }).msOverflowStyle = previous.msOverflowStyle;
    };
  }, [colors.border, fitContent, visible]);

  if (!visible || !layout) return null;

  const useViewportCoordinates = Platform.OS === "web" && portalToBodyOnWeb;
  // Fixed portals and measureInWindow use CSS layout pixels. RN's visual
  // viewport dimensions can differ when browser zoom/scaling is active.
  const windowWidth = layoutViewport?.clientWidth || Dimensions.get("window").width;
  const windowHeight = layoutViewport?.clientHeight || Dimensions.get("window").height;
  const useWindowCoordinates = Platform.OS !== "web" || useViewportCoordinates;
  const resolvedZIndex = useViewportCoordinates
    ? resolveFloatingListZIndex(zIndex)
    : zIndex;
  const availableWidth = Math.max(180, windowWidth - 24);
  const measuredWidth = layout.width > 0 ? layout.width : 240 * scale;
  const resolvedWidth = Math.min(preferredWidth !== undefined ? preferredWidth * scale : measuredWidth, availableWidth);
  const logicalWidth = resolvedWidth / scale;
  const isCompact = density === "compact";
  const isMenu = density === "menu";
  const isPopover = density === "popover";
  const resolvedMaxHeight = Math.min(
    maxHeight,
    isPopover
      ? 440
      : isMenu
      ? MENU_DROPDOWN_MAX_HEIGHT
      : isCompact
        ? COMPACT_DROPDOWN_MAX_HEIGHT
        : DEFAULT_DROPDOWN_MAX_HEIGHT,
    Math.floor(
      windowHeight * (isPopover ? 0.72 : isMenu ? 0.45 : isCompact ? 0.35 : 0.23),
    ) / scale
  );
  const visualPanelHeight = (scaled && fitContent && measuredPanelHeight !== null
    ? Math.min(measuredPanelHeight, resolvedMaxHeight)
    : resolvedMaxHeight) * scale;
  const leftBase = useWindowCoordinates || !container ? layout.x : layout.x - container.x;
  const alignedLeft = align === "end" ? leftBase + layout.width - resolvedWidth : leftBase;
  const left = Math.max(16, Math.min(alignedLeft, windowWidth - 16 - resolvedWidth));
  const defaultTop = useWindowCoordinates || !container
    ? layout.y + layout.height + 8 * scale
    : layout.y - container.y + layout.height + 8 * scale;
  const availableBottom = windowHeight - 24;
  const top =
    defaultTop + visualPanelHeight > availableBottom
      ? Math.max(8, defaultTop - layout.height - visualPanelHeight - 16 * scale)
      : defaultTop;
  const webGlassPanelStyle =
    Platform.OS === "web" && surface === "glass"
      ? ({
          backgroundColor:
            mode === "dark"
              ? "rgba(14, 22, 38, 0.84)"
              : "rgba(255, 255, 255, 0.9)",
          backgroundImage:
            mode === "dark"
              ? "linear-gradient(180deg, rgba(24,34,56,0.94) 0%, rgba(13,20,35,0.9) 100%)"
              : "linear-gradient(180deg, rgba(255,255,255,0.96) 0%, rgba(245,248,252,0.9) 100%)",
          backdropFilter: "blur(20px) saturate(170%)",
          WebkitBackdropFilter: "blur(20px) saturate(170%)",
          boxShadow:
            mode === "dark"
              ? "0 18px 40px rgba(0, 0, 0, 0.34)"
              : "0 18px 40px rgba(15, 23, 42, 0.16)",
        } as ViewStyle)
      : null;

  const dropdown = (
    <Animated.View
      ref={scaled ? undefined : panelRef}
      pointerEvents={scaled ? "box-none" : undefined}
      style={[
        {
          position: Platform.OS === "web" ? "fixed" : "absolute",
          left,
          top,
          width: resolvedWidth,
          minWidth: resolvedWidth,
          ...(scaled ? { height: visualPanelHeight } : {}),
          zIndex: resolvedZIndex,
          elevation: resolvedZIndex,
        } as unknown as ViewStyle,
        animationStyle,
      ]}
    >
      <View
        ref={scaled ? panelRef : undefined}
        onLayout={scaled ? event => {
          const next = event.nativeEvent.layout.height;
          if (Number.isFinite(next) && next >= 0) setPanelMeasurement(previous => previous.visible === visible && previous.height !== null && Math.abs(previous.height - next) < 0.5 ? previous : { visible, height: next });
        } : undefined}
        style={[
          panelStyle,
          {
            height: fitContent ? undefined : resolvedMaxHeight,
            maxHeight: resolvedMaxHeight,
            borderRadius: isCompact || isMenu || isPopover ? 14 : 18,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.card,
            shadowColor: "#000",
            shadowOpacity: 0.16,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 12 },
            elevation: 14,
          },
          webGlassPanelStyle,
          surface === "none" ? { borderWidth: 0, backgroundColor: "transparent", shadowOpacity: 0, elevation: 0 } : null,
          scaled ? {
            position: "absolute", left: 0, top: 0, width: logicalWidth,
            transform: [{ scale }], transformOrigin: "top left",
          } : null,
        ]}
      >
        <ScrollView
          ref={scrollRef}
          style={[
            {
              height: fitContent ? undefined : resolvedMaxHeight,
              maxHeight: resolvedMaxHeight,
            },
          ]}
          contentContainerStyle={[
            isCompact || isMenu || isPopover
              ? { padding: 6, gap: 4 }
              : { padding: 8, gap: 6, paddingBottom: 10 },
            scrollContentStyle,
          ]}
          nestedScrollEnabled={nestedScrollEnabled}
          showsVerticalScrollIndicator={showVerticalScrollIndicator}
          persistentScrollbar={Platform.OS === "android"}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          overScrollMode={Platform.OS === "android" ? "always" : "auto"}
        >
          {children}
        </ScrollView>
      </View>
    </Animated.View>
  );

  if (Platform.OS === "web" && portalToBodyOnWeb && typeof document !== "undefined") {
    return createWebPortal(dropdown, document.body);
  }

  if (Platform.OS !== "web") {
    return (
      <Modal
        visible
        transparent
        animationType="none"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={onRequestClose}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <RawPressable
            accessibilityRole="button"
            accessibilityLabel="Fechar lista"
            style={StyleSheet.absoluteFill}
            onPress={onRequestClose}
          />
          {dropdown}
        </View>
      </Modal>
    );
  }

  return dropdown;
}
