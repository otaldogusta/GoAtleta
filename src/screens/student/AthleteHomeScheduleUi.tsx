import { View } from "react-native";
import { compactUiMetrics as metrics, radius } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import type { ResponsiveDensity } from "../../ui/responsive-layout";
import { StudentAction } from "./StudentUi";
import { toLocalDateKey } from "./student-home-training-navigation";

type WeekDay = { key: string; weekday: string; day: number; active: boolean };

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function formatAthleteHomeDate(date: Date) {
  return capitalize(date.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }));
}

export function getAthleteHomeWeekDays(now: Date): WeekDay[] {
  const monday = new Date(now);
  monday.setDate(now.getDate() - (now.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return {
      key: toLocalDateKey(date),
      weekday: capitalize(date.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")),
      day: date.getDate(),
      active: date.toDateString() === now.toDateString(),
    };
  });
}

export function AthleteHomeWeek({ days, selectedKey, hasTraining, onSelect }: {
  days: readonly WeekDay[];
  selectedKey: string;
  hasTraining?: (key: string) => boolean | undefined;
  onSelect: (key: string, index: number) => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 4 }}>
      {days.map((day, index) => {
        const training = hasTraining?.(day.key);
        const selected = selectedKey === day.key;
        const dateLabel = `${day.weekday}, dia ${day.day}`;
        const label = training === undefined ? dateLabel : training ? `Ver treino de ${dateLabel}` : `Ver ${dateLabel}, sem treino`;
        return (
          <Pressable key={day.key} accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ selected }} aria-pressed={selected}
            onPress={() => onSelect(day.key, index)} suppressWebHoverFeedback disableWebPressScale
            style={({ pressed, hovered }) => ({
              flex: 1, minHeight: metrics.touchTarget, borderRadius: radius.internal,
              alignItems: "center", justifyContent: "center", gap: metrics.smallGap,
              backgroundColor: selected ? colors.successBg : hovered ? colors.secondaryBg : "transparent",
              borderWidth: selected ? 1 : 0, borderColor: colors.successBorder, opacity: pressed ? 0.76 : 1,
            })}
          >
            <Text style={{ color: selected ? colors.success : colors.muted, fontSize: 11, fontWeight: "700" }}>{day.weekday}</Text>
            <Text style={{ color: selected ? colors.success : colors.text, fontSize: 14, fontWeight: "800" }}>{day.day}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AthleteHomeTraining({ training, density, actionLabel, onAction, emptyTitle = "Nenhum treino neste dia", emptyDescription }: {
  training: { className: string; timeLabel: string; unit: string } | null;
  density: ResponsiveDensity;
  actionLabel: string;
  onAction: () => void;
  emptyTitle?: string;
  emptyDescription: string;
}) {
  const { colors } = useAppTheme();
  if (!training) return (
    <View style={{ alignItems: "center", justifyContent: "center", gap: metrics.gap }}>
      <GoAtletaIcon name="calendar" size={metrics.iconSize} color={colors.muted} />
      <Text style={{ color: colors.text, fontSize: density.cardTitleFontSize, fontWeight: "700", textAlign: "center" }}>{emptyTitle}</Text>
      <Text style={{ color: colors.muted, fontSize: density.metadataFontSize, textAlign: "center" }}>{emptyDescription}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: metrics.gap }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap, flex: 1, minWidth: 120 }}>
        <View style={{ width: metrics.controlHeight, height: metrics.controlHeight, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.successBg }}>
          <GoAtletaIcon name="classes" size={metrics.iconSize} color={colors.success} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: colors.muted, fontSize: density.metadataFontSize }}>{training.timeLabel}</Text>
          <Text style={{ color: colors.text, fontSize: density.cardTitleFontSize, fontWeight: "800" }} numberOfLines={1}>{training.className}</Text>
          <Text style={{ color: colors.muted, fontSize: density.bodyFontSize }} numberOfLines={1}>{training.unit}</Text>
        </View>
      </View>
      <StudentAction label={actionLabel} primary onPress={onAction} />
    </View>
  );
}
