import type { ReactNode } from "react";
import { View } from "react-native";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon, type GoAtletaIconName } from "../../ui/icon-registry";
import { ModalSheet } from "../../ui/ModalSheet";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { useModalCardStyle } from "../../ui/use-modal-card-style";
import { radius } from "../../theme/tokens";

export function ProfileImageAction({ label, icon, onPress, disabled, expanded, danger }: {
  label: string;
  icon: GoAtletaIconName;
  onPress: () => void;
  disabled?: boolean;
  expanded?: boolean;
  danger?: boolean;
}) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }}
    disabled={disabled} onPress={onPress} style={{ width: 44, height: 44, borderRadius: radius.full,
      backgroundColor: colors.secondaryBg, alignItems: "center", justifyContent: "center" }}>
    <GoAtletaIcon name={icon} size={18} color={danger ? colors.dangerText : colors.text} />
  </Pressable>;
}

type PickerOption = { label: string; icon: GoAtletaIconName; onPress: () => void };

export function ProfileImageSources({ onSelect, disabled, extraSource }: {
  onSelect: (source: "camera" | "library") => void; disabled?: boolean;
  extraSource?: PickerOption;
}) {
  const { colors } = useAppTheme();
  const sources: PickerOption[] = [
    { label: "Câmera", icon: "camera", onPress: () => onSelect("camera") },
    { label: "Galeria", icon: "gallery", onPress: () => onSelect("library") },
  ];
  if (extraSource) sources.push(extraSource);
  return <View style={{ gap: 12 }}>
    {sources.map(item => <Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label}
      disabled={disabled} onPress={item.onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14,
        backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.secondaryBg,
        alignItems: "center", justifyContent: "center" }}>
        <GoAtletaIcon name={item.icon} size={18} color={colors.text} />
      </View>
      <Text style={{ color: colors.text, fontWeight: "600" }}>{item.label}</Text>
    </Pressable>)}
  </View>;
}

export function ProfileImageSheet({ title, dialogLabel, closeLabel, visible, onClose, busy, actions, children }: {
  title: string; dialogLabel?: string; closeLabel: string; visible: boolean; onClose: () => void;
  busy?: boolean; actions?: ReactNode; children: ReactNode;
}) {
  const { colors } = useAppTheme();
  const cardStyle = useModalCardStyle({ maxHeight: "92%", maxWidth: 400, radius: 22 });
  return <ModalSheet visible={visible} onClose={onClose} dialogLabel={dialogLabel ?? title} cardStyle={cardStyle} position="center">
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <ProfileImageAction label={closeLabel} icon="close" onPress={onClose} disabled={busy} />
      <Text style={{ flex: 1, color: colors.text, fontWeight: "700" }}>{title}</Text>
      {actions}
    </View>
    {children}
  </ModalSheet>;
}
