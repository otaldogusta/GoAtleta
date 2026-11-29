import { useState, type ReactNode } from "react";
import { View } from "react-native";
import type { FamilyScheduleItem } from "../../api/family-access";
import { compactUiMetrics as metrics, radius } from "../../theme/tokens";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon, type GoAtletaIconName } from "../../ui/icon-registry";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";
import { AthleteHomeTraining, AthleteHomeWeek, getAthleteHomeWeekDays } from "../student/AthleteHomeScheduleUi";
import { toLocalDateKey } from "../student/student-home-training-navigation";
import { studentHighlighted } from "../student/StudentUi";

const formatTime = (date: Date) => date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function FamilyHomeShortcut({ label, description, icon, onPress }: {
  label: string;
  description?: string;
  icon: GoAtletaIconName;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} suppressWebHoverFeedback disableWebPressScale
      style={state => ({
        minHeight: metrics.touchTarget, flexDirection: "row", alignItems: "center", gap: metrics.gap,
        padding: metrics.gap, borderRadius: radius.internal, borderBottomWidth: 1, borderBottomColor: colors.border,
        backgroundColor: studentHighlighted(state) ? colors.secondaryBg : "transparent",
        opacity: state.pressed ? 0.9 : 1,
      })}
    >
      <GoAtletaIcon name={icon} size={metrics.iconSize} color={colors.success} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{label}</Text>
        {description ? <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{description}</Text> : null}
      </View>
      <GoAtletaIcon name="chevronForward" size={metrics.secondaryIconSize} color={colors.muted} />
    </Pressable>
  );
}

export function FamilyHomeSchedule({ items, organizationName, now, onOpenAgenda, children }: {
  items: readonly FamilyScheduleItem[];
  organizationName: string;
  now: Date;
  onOpenAgenda: () => void;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();
  const layout = useResponsiveLayout("dashboard");
  const [requestedDate, setRequestedDate] = useState<string | null>(null);
  const days = getAthleteHomeWeekDays(now);
  const schedule = items.flatMap(item => {
    const startsAt = new Date(item.startsAt);
    if (Number.isNaN(startsAt.getTime())) return [];
    const endsAt = item.endsAt ? new Date(item.endsAt) : null;
    const timeLabel = formatTime(startsAt) +
      (endsAt && !Number.isNaN(endsAt.getTime()) ? ` – ${formatTime(endsAt)}` : "");
    return [{
      date: toLocalDateKey(startsAt),
      startsAt,
      timeLabel,
      className: item.className ?? "Atividade",
      sessionType: item.sessionType,
      unit: organizationName,
    }];
  }).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const selectedDate = days.some(day => day.key === requestedDate) ? requestedDate : null;
  const selectedIndex = selectedDate ? schedule.findIndex(item => item.date === selectedDate) : 0;
  const training = schedule[selectedIndex] ?? null;
  const following = training ? schedule[selectedIndex + 1] : undefined;
  const activeDate = selectedDate ?? training?.date ?? toLocalDateKey(now);
  const activeDay = days.find(day => day.key === activeDate);
  const dayLabel = activeDay?.active ? "Hoje" : activeDay?.weekday ??
    training?.startsAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const direction = layout.supportsSplitView ? "row" : "column";
  const heading = training?.sessionType === "training"
    ? selectedDate ? "Treino do dia" : "Próximo treino"
    : selectedDate ? "Atividade do dia" : "Próxima atividade";

  return (
    <>
      <AthleteHomeWeek days={days} selectedKey={activeDate} onSelect={setRequestedDate} />
      <View style={{ flexDirection: direction, gap: layout.density.pageGap, alignItems: "stretch" }}>
        <View style={{ flex: layout.supportsSplitView ? 2 : undefined, minWidth: 0, gap: metrics.gap }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: metrics.gap }}>
            <Text style={{ color: colors.text, fontSize: layout.density.sectionTitleFontSize, fontWeight: "800" }}>
              {heading}
            </Text>
            <Text style={{ color: colors.muted, fontSize: layout.density.metadataFontSize }}>{dayLabel}</Text>
          </View>
          <View style={{ borderRadius: radius.container, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: layout.density.cardPadding }}>
            <AthleteHomeTraining training={training} density={layout.density} actionLabel="Ver agenda" onAction={onOpenAgenda}
              emptyTitle={selectedDate ? "Nenhuma atividade disponível para este dia" : "Nenhuma atividade publicada"}
              emptyDescription="A programação publicada pela instituição aparece aqui."
            />
          </View>
        </View>
        <View style={{ flex: layout.supportsSplitView ? 1 : undefined, minWidth: 0 }}>
          {following ? (
            <FamilyHomeShortcut label="Depois" description={`${following.className} · ${formatTime(following.startsAt)}`}
              icon="mainActivity" onPress={onOpenAgenda} />
          ) : !training ? <FamilyHomeShortcut label="Agenda" icon="calendar" onPress={onOpenAgenda} /> : null}
          {children}
        </View>
      </View>
    </>
  );
}
