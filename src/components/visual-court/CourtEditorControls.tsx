import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, StyleSheet, Switch, Text, View, type ViewStyle } from "react-native";
import { ScrollView, TextInput } from "../../ui/KeyboardAwareFields";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { useAppTheme } from "../../ui/app-theme";
import { Pressable } from "../../ui/Pressable";
import { GoAtletaIcon, type GoAtletaIconName } from "../../ui/icon-registry";
import { createWebPortal } from "../../ui/web-portal";
import { compactUiMetrics, radius, spacing } from "../../theme/tokens";

import { CourtVolleyballGlyph } from "./CourtVolleyballGlyph";

export type CourtActionIcon = GoAtletaIconName | "repeatOne" | "courtCursor" | "courtColor" | "courtArrow" | "courtBall" | "courtCone" | "courtTarget" | "courtLadder" | "courtCurve" | "courtMotion" | "courtArea" | "courtText";
export function CourtToolIcon({ name, color, size = 22 }: { name: CourtActionIcon; color: string; size?: number }) {
  if (name === "repeatOne") return <View style={{ width: size, height: size }}>
    <GoAtletaIcon name="repeat" size={size} color={color} />
    <Text style={{ position: "absolute", right: -4, top: -6, color, fontSize: 10, fontWeight: "800" }}>1</Text>
  </View>;
  let drawing: ReactNode;
  switch (name) {
    case "courtCursor": drawing = <Path d="M5 3 19 14l-6 .8L16 21l-3 1.2-3-6.3L5 20Z" fill={color} />; break;
    case "courtColor": drawing = <><Circle cx="8" cy="8" r="4" /><Circle cx="16" cy="8" r="4" /><Circle cx="12" cy="16" r="4" fill={color} fillOpacity={0.25} /></>; break;
    case "courtArrow": drawing = <Path d="M4 20 20 4M11 4h9v9" />; break;
    case "courtBall": drawing = <G transform="translate(12 12) scale(0.9)"><CourtVolleyballGlyph ink={color} /></G>; break;
    case "courtCone": drawing = <><Path d="M6 18 10.4 4.2q.5-1.2 1.6-1.2t1.6 1.2L18 18Z" fill={color} fillOpacity={0.12} /><Path d="M8.4 10h7.2M6.8 15h10.4" /><Rect x="3" y="18" width="18" height="3" rx="1.5" /></>; break;
    case "courtTarget": drawing = <><Circle cx="12" cy="12" r="8" /><Circle cx="12" cy="12" r="4" /><Circle cx="12" cy="12" r="1" fill={color} /><Path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>; break;
    case "courtLadder": drawing = <><Path d="M7 3 4 21M17 3l3 18M6.5 6h11M6 10h12M5.3 14h13.4M4.7 18h14.6" /><Path d="M7 3h10M4 21h16" opacity={0.45} /></>; break;
    case "courtCurve": drawing = <><Path d="M3 19C3 6 11 4 20 7M15 3l5 4-4 5" /></>; break;
    case "courtMotion": drawing = <><Path d="M2.5 3.5C8 3.5 11 8 12.8 20" /><Path d="M12.8 20c1-5.5 2.5-8 5.4-11" strokeDasharray="1.5 2" /><Circle cx="19.5" cy="6.5" r="3.2" fill={color} fillOpacity={0.2} /></>; break;
    case "courtArea": drawing = <Rect x="3" y="5" width="18" height="14" rx="3" fill={color} fillOpacity={0.12} strokeDasharray="3 3" />; break;
    case "courtText": drawing = <Path d="M4 5h16M12 5v15M8 20h8M4 5v3M20 5v3" />; break;
    default: return <GoAtletaIcon name={name} color={color} size={size} />;
  }
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{drawing}</Svg>;
}

const SHORTCUTS: Record<string, string> = { "Selecionar e mover": "V · Arraste no vazio para selecionar", Desfazer: "Ctrl/Cmd + Z", Refazer: "Ctrl/Cmd + Shift + Z", "Apagar seleção": "Delete" };
export function CourtActionButton({ label, icon, onPress, active = false, disabled = false, text = false, tile = false, sheetTile = false, subduedSelection = false, danger = false, dragKind, onAdd, compact = false, touchTarget = false, tooltipScale = 1, showTooltip = true, compactSize = 34 }: {
  label: string; icon: CourtActionIcon; onPress: () => void; active?: boolean; disabled?: boolean; text?: boolean; tile?: boolean; sheetTile?: boolean; subduedSelection?: boolean; danger?: boolean; dragKind?: string; onAdd?: () => void; compact?: boolean; touchTarget?: boolean; tooltipScale?: number;
  showTooltip?: boolean;
  compactSize?: number;
}) {
  const { colors } = useAppTheme();
  const tipScale = Number.isFinite(tooltipScale) && tooltipScale > 0 ? tooltipScale : 1;
  const [tip, setTip] = useState<{ position: { left: number; top: number }; scale: number } | null>(null);
  if (tip && tip.scale !== tipScale) setTip(null);
  const visibleTip = showTooltip && tip?.scale === tipScale ? tip : null;
  useEffect(() => {
    if (!visibleTip || Platform.OS !== "web") return;
    const hide = () => setTip(null);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("resize", hide); window.removeEventListener("scroll", hide, true); window.removeEventListener("keydown", key); };
  }, [visibleTip]);
  const show = (event: unknown) => {
    if (!showTooltip || Platform.OS !== "web" || text || tile || touchTarget) return;
    const rect = (event as { currentTarget?: HTMLElement }).currentTarget?.getBoundingClientRect?.();
    if (!rect) return;
    // The button's DOM rect already includes its parent's scale; only the portal's
    // own dimensions and offsets need scaling in viewport coordinates.
    const margin = 8 * tipScale, side = rect.left < 80 * tipScale;
    setTip({ scale: tipScale, position: { left: Math.max(margin, Math.min(window.innerWidth - 220 * tipScale - margin, side ? rect.right + 10 * tipScale : rect.left - 80 * tipScale)), top: Math.max(margin, Math.min(window.innerHeight - 52 * tipScale, side ? rect.top : rect.top < 64 * tipScale ? rect.bottom + 8 * tipScale : rect.top - 48 * tipScale)) } });
  };
  const dragRef = useRef<View>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || !dragKind || disabled) return;
    const node = (dragRef.current as unknown as HTMLElement)?.firstElementChild as HTMLElement | null;
    if (!node) return;
    const transparentDragImage = document.createElement("canvas");
    transparentDragImage.width = 1;
    transparentDragImage.height = 1;
    node.draggable = true;
    const start = (event: DragEvent) => {
      if (!event.dataTransfer) return;
      event.dataTransfer.setData("application/x-goatleta-material", dragKind);
      event.dataTransfer.setData(`application/x-goatleta-material-${dragKind}`, "1");
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setDragImage(transparentDragImage, 0, 0);
      setTip(null);
    };
    node.addEventListener("dragstart", start);
    return () => { node.draggable = false; node.removeEventListener("dragstart", start); };
  }, [dragKind, disabled]);
  const ink = danger ? colors.dangerText : active && !subduedSelection ? colors.primaryText : colors.text;
  return <>
    <View ref={dragRef} style={sheetTile ? [styles.sheetTile, { borderColor: active ? colors.primaryBg : colors.border }] : onAdd ? { position: "relative", width: "47%" } : Platform.OS === "web" ? { display: "contents" } as unknown as ViewStyle : undefined}>
    <Pressable suppressWebHoverFeedback={compact} disableWebPressScale={compact} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active, disabled }} disabled={disabled}
      onHoverIn={show} onHoverOut={() => setTip(null)} onFocus={show} onBlur={() => setTip(null)}
      onPress={() => { setTip(null); onPress(); }}
      style={({ hovered, pressed }) => [styles.action, !text && !tile && { width: 44, paddingHorizontal: 0, gap: 0 }, text && styles.textAction, tile && styles.tile, compact && !tile && { minWidth: compactSize, minHeight: compactSize, ...(!text ? { width: compactSize } : {}), borderRadius: 999, overflow: "hidden" }, touchTarget && !tile && { minWidth: compactUiMetrics.touchTarget, minHeight: compactUiMetrics.touchTarget, ...(!text ? { width: compactUiMetrics.touchTarget } : {}) }, onAdd && { width: "100%" }, { opacity: disabled ? 0.4 : 1, backgroundColor: active && !subduedSelection ? colors.primaryBg : hovered || pressed ? colors.secondaryBg : "transparent", borderColor: tile ? active ? colors.primaryBg : colors.border : "transparent" }, sheetTile && styles.sheetTileAction, subduedSelection && active && { borderColor: colors.border }]}>
      <CourtToolIcon name={icon} size={sheetTile ? compactUiMetrics.iconSize : tile ? 22 : compact ? Math.min(18, compactSize - 12) : 21} color={ink} />
      {text || tile ? <Text style={{ color: ink, flexShrink: sheetTile ? 1 : undefined, fontSize: 12, fontWeight: "600", textAlign: tile && !sheetTile ? "center" : "left" }}>{label}</Text> : null}
    </Pressable>
    {onAdd ? <Pressable accessibilityRole="button" accessibilityLabel={`Adicionar ${label.toLowerCase()}`} disabled={disabled} onPress={onAdd} style={sheetTile ? [styles.sheetAdd, { borderLeftColor: colors.border }] : { position: "absolute", top: 2, right: 2, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" }}><GoAtletaIcon name="add" size={16} color={sheetTile ? colors.text : ink} /></Pressable> : null}
    </View>
    {visibleTip && Platform.OS === "web" ? createWebPortal(<View pointerEvents="none" style={{ position: "fixed", ...visibleTip.position, zIndex: 10000, maxWidth: 220, ...(tipScale !== 1 ? { transform: [{ scale: tipScale }], transformOrigin: "top left" } : {}), paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 } as unknown as ViewStyle}>
      <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>{label}</Text>
      {SHORTCUTS[label] ? <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>{SHORTCUTS[label]}</Text> : null}
    </View>, document.body) : null}
  </>;
}

export function CourtSwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const { colors } = useAppTheme();
  return <View style={styles.switchRow}><Text style={{ flex: 1, color: colors.text, fontSize: 13 }}>{label}</Text>
    <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ false: colors.border, true: colors.primaryBg }} thumbColor={value ? colors.primaryText : colors.text} />
  </View>;
}

const OBJECT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80];
export function CourtSizeControl({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [draftSize, setInput] = useState<string | null>(null);
  const input = draftSize ?? String(value);

  const choose = (next: number) => {
    const size = Math.max(12, Math.min(80, next));
    setInput(null);
    if (size !== value) onChange(size);
  };
  const commit = () => { const next = Number(input); choose(input.trim() && Number.isFinite(next) ? next : value); };
  return <View style={{ gap: 6 }}>
    <Text style={{ color: colors.muted, fontSize: 12 }}>Tamanho</Text>
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 50, borderRadius: 12, backgroundColor: colors.inputBg, paddingLeft: 14 }}>
      <TextInput accessibilityLabel="Tamanho" keyboardType="numeric" value={input} onChangeText={setInput} onBlur={commit} onSubmitEditing={() => { commit(); setOpen(false); }}
        style={{ flex: 1, minWidth: 0, minHeight: 50, borderRadius: 0, color: colors.text, fontSize: 14 }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Mostrar tamanhos" accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)} style={{ minWidth: 44, minHeight: 50, alignItems: "center", justifyContent: "center" }}>
        <GoAtletaIcon name={open ? "chevronUp" : "chevronDown"} size={18} color={colors.text} />
      </Pressable>
    </View>
    {open ? <ScrollView nestedScrollEnabled style={{ maxHeight: 180, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg }}>
      {OBJECT_SIZES.map(size => <Pressable key={size} accessibilityRole="button" accessibilityLabel={`Tamanho ${size}`} accessibilityState={{ selected: value === size }} onPress={() => { choose(size); setOpen(false); }}
        style={({ hovered }) => ({ minHeight: 44, paddingHorizontal: 14, justifyContent: "center", backgroundColor: value === size ? colors.primaryBg : hovered ? colors.secondaryBg : "transparent" })}>
        <Text style={{ color: value === size ? colors.primaryText : colors.text, fontSize: 14 }}>{size}</Text>
      </Pressable>)}
    </ScrollView> : null}
  </View>;
}
const styles = StyleSheet.create({
  action: { minWidth: 44, minHeight: 44, paddingHorizontal: spacing.sm, gap: spacing.sm, flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1 },
  textAction: { flexShrink: 1, justifyContent: "flex-start" },
  tile: { width: "47%", minHeight: 64, flexDirection: "column", gap: 4, paddingVertical: 6 },
  sheetTile: { flexDirection: "row", width: "48.5%", borderWidth: 1, borderRadius: 10, overflow: "hidden" },
  sheetTileAction: { flex: 1, width: undefined, minWidth: 0, minHeight: compactUiMetrics.touchTarget, justifyContent: "flex-start", flexDirection: "row", paddingHorizontal: 8, gap: 6, borderWidth: 0, borderRadius: 0 },
  sheetAdd: { width: compactUiMetrics.touchTarget, minHeight: compactUiMetrics.touchTarget, alignItems: "center", justifyContent: "center", borderLeftWidth: 1 },
  switchRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.md },
});

export function CourtRosterPicker({ roster, selectedId, onChange }: { roster: { id: string; name: string }[]; selectedId?: string; onChange: (id?: string) => void }) {
  const { colors } = useAppTheme();
  const [query, setQuery] = useState("");
  const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
  const matches = query.trim() ? roster.filter(student => student.id !== selectedId && normalize(student.name).includes(normalize(query))) : [];
  const selected = roster.find(student => student.id === selectedId);
  return <View style={{ gap: 8 }}>
    {selectedId ? <View style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", maxWidth: "100%", borderRadius: 22, paddingLeft: 14, backgroundColor: colors.secondaryBg, borderWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.text, fontSize: 13, flexShrink: 1 }}>{selected?.name ?? "Atleta vinculado"}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remover vínculo de ${selected?.name ?? "atleta"}`} onPress={() => onChange(undefined)} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
        <GoAtletaIcon name="close" color={colors.muted} size={16} />
      </Pressable>
    </View> : null}
    <View style={{ backgroundColor: colors.inputBg, minHeight: 50, borderRadius: 12, paddingHorizontal: 14 }}>
      <TextInput accessibilityLabel="Pesquisar atleta da turma" placeholder={selectedId ? "Pesquisar para trocar" : "Pesquisar atleta"} placeholderTextColor={colors.muted} value={query} onChangeText={setQuery}
        style={{ color: colors.text, minHeight: 50, borderRadius: 0, fontSize: 14 }} />
    </View>
    {query.trim() ? <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={{ maxHeight: 220 }}>
      {matches.length ? matches.map(student => <Pressable key={student.id} accessibilityRole="button" accessibilityLabel={`Vincular ${student.name}`} onPress={() => { onChange(student.id); setQuery(""); }}
        style={({ hovered }) => ({ minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderRadius: 12, backgroundColor: hovered ? colors.secondaryBg : "transparent" })}>
        <Text style={{ color: colors.text, fontSize: 13 }}>{student.name}</Text>
      </Pressable>) : <Text style={{ color: colors.muted, fontSize: 12, paddingVertical: 8 }}>Nenhum atleta encontrado.</Text>}
    </ScrollView> : null}
  </View>;
}
