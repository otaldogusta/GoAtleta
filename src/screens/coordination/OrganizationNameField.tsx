import { useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import { TextInput } from "../../ui/KeyboardAwareFields";
import { useOrganization } from "../../providers/organization-context";
import { compactUiMetrics } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { OperationalText as Text } from "../../ui/OperationalText";
import { useAppTheme } from "../../ui/app-theme";
import { useSaveToast } from "../../ui/save-toast";

export function OrganizationNameField({ organizationId, visible }: { organizationId: string; visible: boolean }) {
  const { activeOrganization, canRenameActiveOrganization, renameOrganization } = useOrganization();
  const { colors } = useAppTheme();
  if (activeOrganization?.id !== organizationId) return null;
  return (
    <View style={{ display: visible ? "flex" : "none", paddingHorizontal: 4, gap: compactUiMetrics.smallGap }}>
      <Text style={{ color: colors.muted, fontSize: compactUiMetrics.metadataFontSize, fontWeight: "700" }}>Nome oficial da instituição</Text>
      {canRenameActiveOrganization ? (
        <OrganizationNameEditor key={organizationId} organizationId={organizationId} officialName={activeOrganization.name} renameOrganization={renameOrganization} />
      ) : <Text style={{ color: colors.text, fontSize: compactUiMetrics.bodyFontSize }}>{activeOrganization.name}</Text>}
    </View>
  );
}

function OrganizationNameEditor({ organizationId, officialName, renameOrganization }: {
  organizationId: string;
  officialName: string;
  renameOrganization: (orgId: string, name: string) => Promise<string>;
}) {
  const { colors } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { request.current = null; }, []);

  const value = draft ?? officialName;
  const name = value.trim();
  const canSave = Boolean(name) && name !== officialName.trim() && !saving;
  const save = async () => {
    if (!canSave || request.current) return;
    const pending = Symbol();
    request.current = pending;
    setSaving(true);
    setError("");
    try {
      await renameOrganization(organizationId, name);
      if (request.current !== pending) return;
      setDraft(null);
      showSaveToast({ variant: "success", message: "Nome da instituição atualizado." });
    } catch {
      if (request.current === pending) setError("Não foi possível salvar o nome da instituição. Tente novamente.");
    } finally {
      if (request.current === pending) {
        request.current = null;
        setSaving(false);
      }
    }
  };

  return (
    <>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: compactUiMetrics.gap, maxWidth: 540 }}>
          <View style={{ flexGrow: 1, flexBasis: 170, minWidth: 0, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.inputBg }}>
            <TextInput accessibilityLabel="Nome oficial da instituição" value={value} editable={!saving}
              returnKeyType="done" onSubmitEditing={() => void save()}
              onChangeText={next => { setDraft(next); setError(""); }}
              style={{ minHeight: compactUiMetrics.modalFieldHeight - 2, paddingVertical: 0, borderRadius: 0, color: colors.inputText, fontSize: compactUiMetrics.bodyFontSize }} />
          </View>
          <Button label="Salvar nome" disabled={!canSave} loading={saving} loadingLabel="Salvando…" onPress={() => void save()} />
        </View>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: compactUiMetrics.bodyFontSize }}>{error}</Text> : null}
    </>
  );
}
