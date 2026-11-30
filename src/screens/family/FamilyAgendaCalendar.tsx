import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { TextInput } from "../../ui/KeyboardAwareFields";

import type { FamilyScheduleItem } from "../../api/family-access";
import { compactUiMetrics as metrics, radius, spacing } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon, type GoAtletaIconName } from "../../ui/icon-registry";
import { ModalSheet } from "../../ui/ModalSheet";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { CalendarEntryDetails, calendarEntryDetailsShellStyle } from "../calendar/CalendarEntryDetails";
import { CalendarFold, CalendarFoldHandle, useCalendarFoldMotion } from "../calendar/CalendarFold";
import { CalendarMonthPicker } from "../calendar/CalendarMonthPicker";
import { toLocalDateKey } from "../student/student-home-training-navigation";

const weekdays = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const timeLabel = (date: Date) => date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const fromDateKey = (date: string) => new Date(`${date}T12:00:00`);
const activityLabels: Record<string, string> = { training: "Treino", event: "Evento", match: "Partida", integration: "Integração" };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");

/** This calendar receives only the upcoming activities published for the active relationship. */
export function FamilyAgendaCalendar({ items, organizationName }: {
  items: readonly FamilyScheduleItem[];
  organizationName: string;
}) {
  const { colors } = useAppTheme();
  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const [selected, setSelected] = useState(() => todayKey);
  const [collapsed, setCollapsed] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const date = fromDateKey(selected);
  const year = date.getFullYear(), month = date.getMonth();
  const monthKey = selected.slice(0, 7);
  const monthName = date.toLocaleDateString("pt-BR", { month: "long" });

  const schedule = useMemo(() => items.flatMap(item => {
    const start = new Date(item.startsAt);
    if (Number.isNaN(start.getTime())) return [];
    const rawEnd = item.endsAt ? new Date(item.endsAt) : null;
    const end = rawEnd && !Number.isNaN(rawEnd.getTime()) ? rawEnd : null;
    const type = activityLabels[item.sessionType ?? ""] ?? "Atividade";
    return [{
      id: item.id, start, end, day: toLocalDateKey(start),
      startLabel: timeLabel(start), endLabel: end ? timeLabel(end) : undefined,
      title: item.className ?? type, type,
    }];
  }).sort((a, b) => a.start.getTime() - b.start.getTime()), [items]);
  const monthItems = schedule.filter(item => item.day.startsWith(monthKey));
  const searchTerm = normalize(query);
  const visible = searchTerm
    ? monthItems.filter(item => normalize(`${item.title} ${item.type}`).includes(searchTerm))
    : monthItems.filter(item => item.day === selected);
  const details = schedule.find(item => item.id === detailsId);
  const nextActivity = schedule.find(item => item.day > selected);
  const firstDay = new Date(year, month, 1, 12).getDay();
  const lastDay = new Date(year, month + 1, 0, 12).getDate();
  const rowCount = Math.ceil((firstDay + lastDay) / 7);
  const selectedRow = Math.floor((firstDay + date.getDate() - 1) / 7);
  const rowHeight = metrics.touchTarget;
  const motion = useCalendarFoldMotion(collapsed, setCollapsed, rowCount, (rowCount - 1) * rowHeight);
  const pick = (key: string) => { setSelected(key); setQuery(""); };
  const changeMonth = (step: number) => {
    const next = new Date(year, month + step, 1, 12);
    const nextKey = toLocalDateKey(next);
    setSelected(todayKey.startsWith(nextKey.slice(0, 7)) ? todayKey : nextKey);
  };
  const changeWeek = (index: number) => {
    const day = Math.max(1, Math.min(lastDay, index * 7 + date.getDay() - firstDay + 1));
    pick(toLocalDateKey(new Date(year, month, day, 12)));
  };
  const control = (label: string, icon: GoAtletaIconName, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.control}>
      <GoAtletaIcon name={icon} size={metrics.iconSize} color={colors.text} />
    </Pressable>
  );

  const rows = Array.from({ length: rowCount }, (_, row) => (
    <View key={row} style={styles.row}>
      {weekdays.map((weekday, column) => {
        const value = new Date(year, month, row * 7 + column - firstDay + 1, 12);
        const key = toLocalDateKey(value);
        const active = selected === key;
        const current = todayKey === key;
        const count = schedule.filter(item => item.day === key).length;
        const label = value.toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
        const countLabel = count === 1 ? "1 atividade disponível" : `${count} atividades disponíveis`;
        return (
          <Pressable key={weekday} accessibilityRole="button" accessibilityState={{ selected: active }}
            accessibilityLabel={`${label}${current ? ", hoje" : ""}${count ? `, ${countLabel}` : ""}`}
            onPress={() => pick(key)} suppressWebHoverFeedback disableWebPressScale
            style={[styles.day, !active && value.getMonth() !== month && styles.otherMonth]}
          >
            <View style={[styles.number, active && { backgroundColor: colors.text }, current && !active && { borderColor: colors.primaryBg, borderWidth: 1 }]}>
              <Text style={{ color: active ? colors.background : column === 0 ? colors.dangerText : colors.text, fontSize: metrics.bodyFontSize, fontWeight: active || current ? "700" : "500" }}>
                {value.getDate()}
              </Text>
            </View>
            <View style={styles.markers}>
              {Array.from({ length: Math.min(count, 4) }, (_, marker) => <View key={marker} style={[styles.dot, { backgroundColor: colors.primaryBg }]} />)}
            </View>
          </Pressable>
        );
      })}
    </View>
  ));

  return (
    <View style={styles.calendar}>
      <View style={styles.toolbar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Escolher mês e ano" accessibilityHint={`${monthName} de ${year}`}
          onPress={() => setPickerOpen(true)} suppressWebHoverFeedback style={styles.monthTrigger}>
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.monthTitle, { color: colors.text }]}>{monthName}</Text>
            <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{year}</Text>
          </View>
          <GoAtletaIcon name="chevronDown" size={12} color={colors.muted} />
        </Pressable>
        {control("Pesquisar na agenda", "search", () => { setSearchOpen(!searchOpen); setQuery(""); })}
        {control("Hoje", "calendar", () => pick(todayKey))}
        {control("Mês anterior", "chevronBack", () => changeMonth(-1))}
        {control("Próximo mês", "chevronForward", () => changeMonth(1))}
      </View>
      {searchOpen ? (
        <View style={[styles.search, { backgroundColor: colors.inputBg }]}>
          <GoAtletaIcon name="search" size={metrics.iconSize} color={colors.muted} />
          <TextInput autoFocus value={query} onChangeText={setQuery} accessibilityLabel="Pesquisar neste mês"
            placeholder="Pesquisar neste mês" placeholderTextColor={colors.muted}
            style={{ flex: 1, minWidth: 0, color: colors.text, borderRadius: 0, fontSize: metrics.bodyFontSize }} />
          {control("Fechar pesquisa", "close", () => { setSearchOpen(false); setQuery(""); })}
        </View>
      ) : null}
      <View style={styles.row}>
        {weekdays.map((label, index) => <Text key={label} style={[styles.weekday, { color: index === 0 ? colors.dangerText : colors.muted }]}>{label}</Text>)}
      </View>
      <CalendarFold rows={rows} selectedRow={selectedRow} rowHeight={rowHeight} collapsed={collapsed} progress={motion.progress}
        onWeekChange={changeWeek} weekActive={collapsed} />
      <CalendarFoldHandle collapsed={collapsed} onChange={setCollapsed} panHandlers={motion.panHandlers}
        mouseHandlers={motion.mouseHandlers} consumeDragClick={motion.consumeDragClick} />

      <View style={[styles.activityList, { borderTopColor: colors.border }]}>
        <Text accessibilityRole="header" style={[styles.monthTitle, { color: colors.text }]}>
          {searchTerm ? `${visible.length} ${visible.length === 1 ? "resultado" : "resultados"}` : date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}
        </Text>
        {visible.length ? visible.map(item => (
          <Pressable key={item.id} accessibilityRole="button" onPress={() => setDetailsId(item.id)}
            accessibilityLabel={`${item.title}, ${item.type}, ${item.startLabel}`}
            style={[styles.activity, { borderBottomColor: colors.border }]}>
            <View style={{ width: 42 }}>
              <Text style={{ color: colors.text, fontSize: metrics.metadataFontSize, fontWeight: "600" }}>{item.startLabel}</Text>
              {item.endLabel ? <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{item.endLabel}</Text> : null}
            </View>
            <View style={[styles.activityBar, { backgroundColor: colors.primaryBg }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600" }}>{item.title}</Text>
              <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>
                {searchTerm ? `${item.start.toLocaleDateString("pt-BR")} · ` : ""}{item.type}
              </Text>
            </View>
            <GoAtletaIcon name="chevronForward" size={metrics.secondaryIconSize} color={colors.muted} />
          </Pressable>
        )) : <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize, paddingVertical: metrics.gap }}>
          {searchTerm ? "Nenhum resultado nas atividades publicadas deste mês." : "Nenhuma atividade publicada disponível para este dia."}
        </Text>}
        {!searchTerm && !visible.length && nextActivity ? (
          <Pressable accessibilityRole="button" onPress={() => pick(nextActivity.day)} style={styles.next}>
            <Text style={{ color: colors.primaryBg, fontSize: metrics.bodyFontSize, fontWeight: "600" }}>Ir à próxima atividade</Text>
          </Pressable>
        ) : null}
      </View>
      <CalendarMonthPicker visible={pickerOpen} value={selected} onClose={() => setPickerOpen(false)} onChange={pick} />
      {details ? (
        <ModalSheet visible position="center" dialogLabel="Detalhes da atividade" onClose={() => setDetailsId(null)}
          cardStyle={[calendarEntryDetailsShellStyle, { width: "100%", maxWidth: 400, maxHeight: "90%" }]}>
          <CalendarEntryDetails title={details.title} startDate={details.day} endDate={details.end ? toLocalDateKey(details.end) : details.day}
            startTime={details.startLabel} endTime={details.endLabel} onClose={() => setDetailsId(null)}
            rows={[
              { key: "type", icon: "calendar", label: "Atividade", value: details.type },
              { key: "org", icon: "organization", label: "Instituição", value: organizationName },
            ]} />
        </ModalSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { alignSelf: "center", width: "100%", maxWidth: 440, gap: metrics.smallGap },
  toolbar: { flexDirection: "row", alignItems: "center", gap: metrics.smallGap },
  monthTrigger: { flex: 1, minWidth: 0, minHeight: metrics.touchTarget, flexDirection: "row", alignItems: "center", gap: metrics.smallGap },
  monthTitle: { fontSize: 20, lineHeight: 26, fontWeight: "700" },
  control: { width: metrics.touchTarget, height: metrics.touchTarget, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  search: { flexDirection: "row", alignItems: "center", gap: metrics.gap, minHeight: 50, borderRadius: radius.internal, paddingLeft: spacing.sm },
  row: { flexDirection: "row", gap: 3 },
  weekday: { flex: 1, textAlign: "center", fontSize: 10, fontWeight: "600" },
  day: { flex: 1, minWidth: 0, height: metrics.touchTarget, alignItems: "center", paddingTop: 2, gap: 2, borderRadius: radius.internal },
  otherMonth: { opacity: 0.45 },
  number: { width: 20, height: 20, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  markers: { height: 8, flexDirection: "row", gap: 3 },
  dot: { borderRadius: 2, width: 4, height: 4 },
  activityList: { borderTopWidth: StyleSheet.hairlineWidth, gap: metrics.smallGap, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  activity: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: metrics.gap, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: metrics.gap },
  activityBar: { alignSelf: "stretch", minHeight: 28, width: 2, borderRadius: 1 },
  next: { alignSelf: "flex-start", minHeight: metrics.touchTarget, justifyContent: "center" },
});
