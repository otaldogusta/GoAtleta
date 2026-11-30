import { useEffect, useLayoutEffect, useRef, type PropsWithChildren } from "react";
import { Platform, View, useWindowDimensions, type TextInputProps } from "react-native";
import { ScrollView, TextInput } from "../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../ui/OperationalText";
import { useAppTheme } from "../../ui/app-theme";
import { Pressable } from "../../ui/Pressable";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { ModalSheet } from "../../ui/ModalSheet";
import { useModalCardStyle } from "../../ui/use-modal-card-style";
import { scoutingActionFundamentals } from "../../core/scouting";
import { compactUiMetrics } from "../../theme/tokens";

export const skillLabel = (id: string) => scoutingActionFundamentals.find(f => f.id === id)?.label ?? id;
export const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
export const amount = (n: number, singular: string, plural = `${singular}s`) => `${n} ${n === 1 ? singular : plural}`;
export function Copy({ children, muted, title }: PropsWithChildren<{ muted?: boolean; title?: boolean }>) {
  const { colors } = useAppTheme();
  return <Text style={{ color: muted ? colors.muted : colors.text, fontSize: title ? compactUiMetrics.titleFontSize : muted ? compactUiMetrics.metadataFontSize : compactUiMetrics.bodyFontSize, lineHeight: title ? compactUiMetrics.titleLineHeight : muted ? compactUiMetrics.metadataLineHeight : compactUiMetrics.bodyLineHeight, fontWeight: title ? "700" : "400" }}>{children}</Text>;
}
export function Choice({ label, accessibilityLabel, nativeID, selected, disabled, onPress, compact = false }: { label: string; accessibilityLabel?: string; nativeID?: string; selected?: boolean; disabled?: boolean; onPress: () => void; compact?: boolean }) {
  const { colors } = useAppTheme();
  return <Pressable nativeID={nativeID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected: !!selected, disabled: !!disabled }} disabled={disabled} onPress={onPress}
    style={{ maxWidth: "100%", flexShrink: 1, minHeight: compact ? 38 : 44, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1,
      borderColor: selected ? colors.primaryBg : colors.border, backgroundColor: selected ? colors.secondaryBg : "transparent", opacity: disabled ? .55 : 1, justifyContent: "center" }}>
    <Text style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize, lineHeight: compactUiMetrics.bodyLineHeight, fontWeight: selected ? "700" : "400" }}>{label}</Text>
  </Pressable>;
}
export function Link({ label, onPress, disabled, selected, icon }: { label: string; onPress: () => void; disabled?: boolean; selected?: boolean; icon?: React.ComponentProps<typeof GoAtletaIcon>["name"] }) {
  const { colors } = useAppTheme();
  return <Pressable suppressWebHoverFeedback accessibilityRole="button" accessibilityState={{ disabled: !!disabled, selected: !!selected }} disabled={disabled} onPress={onPress} style={{ minHeight: 38, flexDirection: "row", alignItems: "center", gap: 6, opacity: disabled ? .55 : 1 }}>
    {icon ? <GoAtletaIcon name={icon} size={14} color={colors.muted} /> : null}
    <Text style={{ color: selected ? colors.text : colors.muted, fontSize: 12, textDecorationLine: selected ? "underline" : "none" }}>{label}</Text>
  </Pressable>;
}
export function Input({ label, ...props }: TextInputProps & { label: string }) {
  const { colors } = useAppTheme();
  return <View style={{ gap: 8, flex: 1 }}><Copy>{label}</Copy><View style={{ minHeight: 50, borderRadius: 12, paddingHorizontal: 14, justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg }}>
    <TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? label} placeholderTextColor={colors.muted} style={{ borderRadius: 0, minHeight: 48, color: colors.text, fontSize: 14, outlineWidth: 0 } as TextInputProps["style"]} />
  </View></View>;
}
export function ErrorNotice({ text }: { text: string }) {
  const { colors } = useAppTheme();
  return text ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.dangerText, fontSize: 13, lineHeight: 20 }}>{text}</Text> : null;
}
export function ScoutingModal({ title, subtitle, onClose, children, footer, summary, compact = false, overlayZIndex, maxWidth }: PropsWithChildren<{ title: string; subtitle?: string; onClose: () => void; footer?: React.ReactNode; summary?: React.ReactNode; compact?: boolean; overlayZIndex?: number; maxWidth?: number }>) {
  const { colors } = useAppTheme();
  const { height, width } = useWindowDimensions();
  const card = useModalCardStyle({ maxWidth: maxWidth ?? (compact ? 480 : 640), padding: 0, gap: 0 });
  const inset = 12;
  const root = useRef<View>(null);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const node = root.current as unknown as HTMLElement | null;
    if (!node?.querySelectorAll) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => Array.from(node.querySelectorAll<HTMLElement>('button,[role="button"],[href],input,textarea,select,[tabindex="0"]')).filter(el => el.getAttribute("aria-disabled") !== "true" && !el.hasAttribute("disabled") && el.getClientRects().length > 0);
    focusable()[0]?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
      if (event.key !== "Tab") return;
      const items = focusable(); const first = items[0]; const last = items[items.length - 1];
      if (!items.length) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown, true);
    return () => { document.removeEventListener("keydown", keydown, true); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <ModalSheet visible onClose={onClose} position="center" overlayZIndex={overlayZIndex} containerPadding={width < 600 ? 8 : 16}
    cardStyle={[card, { height: compact ? undefined : width < 600 ? height - 16 : Math.min(684, height - 32), maxHeight: height - (width < 600 ? 16 : 32), backgroundColor: colors.surface, paddingBottom: 0, marginBottom: 0, overflow: "hidden" }, Platform.OS === "web" ? { backgroundImage: "none" } as never : null]}>
    <View ref={root} role="dialog" aria-modal={true} accessibilityLabel={title} style={{ flexGrow: compact ? 0 : 1, flexBasis: compact ? "auto" : 0, flexShrink: 1, minHeight: 0 }}>
      <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: inset, paddingVertical: 10, alignItems: "center", borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <View style={{ flex: 1, gap: 3 }}><Copy title>{title}</Copy>{subtitle ? <Copy muted>{subtitle}</Copy> : null}</View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Fechar ${title.toLocaleLowerCase('pt-BR')}`} onPress={onClose} style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: colors.border, justifyContent: "center", alignItems: "center" }}><GoAtletaIcon name="close" size={18} color={colors.text} /></Pressable>
      </View>
      {summary ? <View style={{ paddingHorizontal: inset, paddingTop: 12, paddingBottom: 10 }}>{summary}</View> : null}
      <ScrollView style={{ flexGrow: compact ? 0 : 1, flexBasis: compact ? "auto" : 0, flexShrink: 1, minHeight: 0 }} contentContainerStyle={{ paddingHorizontal: inset, paddingVertical: 12, gap: 8 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      {footer ? <View style={{ paddingHorizontal: inset, paddingTop: 12, paddingBottom: 8, gap: 4, borderTopWidth: 1, borderTopColor: colors.border }}>{footer}</View> : null}
    </View>
  </ModalSheet>;
}
