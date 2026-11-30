import { Children, type ReactNode } from "react";
import { View } from "react-native";
import { compactUiMetrics } from "../../theme/tokens";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { UnderlineTabs } from "../../ui/UnderlineTabs";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";

export function ProfileEditorFrame({ children }: { children: ReactNode }) {
  const layout = useResponsiveLayout();
  return <View style={{ flex: 1, minHeight: 0, width: "100%", maxWidth: 960, alignSelf: "center", padding: layout.isMobile ? 12 : 20 }}>{children}</View>;
}

export function ProfileEditorHeader({ name, onBack, accessory, backLabel = "Voltar ao perfil", backDisabled }: {
  name?: string | null;
  onBack?: () => void;
  accessory?: ReactNode;
  backLabel?: string;
  backDisabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack}
          disabled={backDisabled} suppressWebHoverFeedback
          style={{ minWidth: compactUiMetrics.touchTarget, minHeight: compactUiMetrics.touchTarget, justifyContent: "center", alignItems: "center", marginRight: 4 }}>
          <GoAtletaIcon name="chevronBack" size={18} color={colors.text} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
        <Text accessibilityRole="header" style={{ fontSize: compactUiMetrics.titleFontSize, fontWeight: "800", color: colors.text }}>Editar perfil</Text>
        {name ? <Text numberOfLines={2} style={{ color: colors.muted, fontSize: compactUiMetrics.bodyFontSize }}>{name}</Text> : null}
      </View>
      {accessory}
    </View>
  );
}

export function ProfileEditorTabs<T extends string>({ tabs, value, onChange }: {
  tabs: readonly { value: T; label: string; id: string; panelId: string }[];
  value: string;
  onChange: (value: T) => void;
}) {
  return <UnderlineTabs items={tabs} value={value} accessibilityLabel="Seções do perfil"
    style={{ flexWrap: "wrap", rowGap: 0 }}
    onChange={key => {
      const tab = tabs.find(item => item.value === key);
      if (tab) onChange(tab.value);
    }} />;
}

export function ProfileEditorFooter({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  return <View style={{ paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: colors.border }}>{children}</View>;
}

export function ProfileEditorFields({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const layout = useResponsiveLayout();
  if (!enabled || !layout.supportsSplitView) return <View style={{ gap: 10 }}>{children}</View>;
  const fields = Children.toArray(children);
  return (
    <View style={{ gap: 10 }}>
      {fields.flatMap((field, index) => index % 2 ? [] : [
        <View key={index} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>{field}</View>
          <View style={{ flex: 1, minWidth: 0 }}>{fields[index + 1]}</View>
        </View>,
      ])}
    </View>
  );
}

export function ProfileEditorPhoto({ avatar, hasPhoto, onOpen, onSelect }: {
  avatar: ReactNode;
  hasPhoto: boolean;
  onOpen: () => void;
  onSelect: (source: "library" | "camera") => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={hasPhoto ? "Opções da foto do perfil" : "Adicionar foto"}
        onPress={onOpen} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.secondaryBg,
          borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {avatar}
      </Pressable>
      <View style={{ gap: 6 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
          {hasPhoto ? "Alterar foto" : "Adicionar foto"}
        </Text>
        <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
          {([["library", "Galeria"], ["camera", "Tirar foto"]] as const).map(([source, label]) => (
            <Pressable key={source} accessibilityRole="button" onPress={() => onSelect(source)}
              suppressWebHoverFeedback disableWebPressScale>
              {state => (
                <Text style={{ fontSize: 12, color: colors.text, fontWeight: "700",
                  textDecorationLine: "hovered" in state && state.hovered ? "underline" : "none" }}>
                  {label}
                </Text>
              )}
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

export function ProfileEditorSaveButton({ saving, disabled, onPress, inline = true }: {
  saving: boolean;
  disabled: boolean;
  onPress: () => void;
  inline?: boolean;
}) {
  const { colors } = useAppTheme();
  const layout = useResponsiveLayout();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={saving ? "Salvando" : "Salvar"}
      accessibilityState={{ busy: saving }} onPress={onPress} disabled={saving || disabled}
      style={{ alignSelf: inline && !layout.isMobile ? "flex-end" : "stretch", minWidth: 144, borderRadius: 12,
        backgroundColor: colors.primaryBg, paddingVertical: 11, alignItems: "center",
        opacity: saving ? 0.7 : disabled ? 0.45 : 1 }}>
      <Text style={{ color: colors.primaryText, fontWeight: "700" }}>{saving ? "Salvando..." : "Salvar"}</Text>
    </Pressable>
  );
}
