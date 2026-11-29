import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Switch, View } from "react-native";
import {
  listOrganizationDiscoveryUnitSettings,
  setOrganizationDiscoveryUnitPublished,
} from "../../db/organization-discovery-units";
import { compactUiMetrics as metrics } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { Button } from "../../ui/Button";
import { OperationalText as Text } from "../../ui/OperationalText";
import { useSaveToast } from "../../ui/save-toast";

type Settings = Awaited<ReturnType<typeof listOrganizationDiscoveryUnitSettings>>;
type Unit = Settings[number];

export function OrganizationDiscoveryUnitSettings({ organizationId }: { organizationId: string }) {
  const { colors } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const [units, setUnits] = useState<Settings>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(false);
  const writing = useRef(false);

  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    void listOrganizationDiscoveryUnitSettings(organizationId).then(value => {
      if (current) setUnits(value);
    }, cause => {
      if (!current) return;
      setError(cause instanceof Error && /\bPGRST202\b/.test(cause.message)
        ? "A publicação de unidades ainda está indisponível neste ambiente."
        : "Não foi possível carregar as unidades da busca.");
    });
    return () => { current = false; };
  }, [organizationId, attempt]);

  const change = async (unit: Unit, published: boolean) => {
    if (writing.current) return;
    writing.current = true;
    setSaving(true);
    setError("");
    try {
      await setOrganizationDiscoveryUnitPublished(organizationId, unit.key, published);
      if (!mounted.current) return;
      setUnits(previous => previous?.map(row => row.key === unit.key ? { ...row, published } : row));
      showSaveToast({
        variant: "success",
        message: published ? `${unit.name} aparece na busca.` : `${unit.name} foi retirada da busca.`,
      });
    } catch {
      if (mounted.current) setError("Não foi possível atualizar a exibição. Recarregue as unidades e tente novamente.");
    } finally {
      writing.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  return <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: metrics.gap, gap: metrics.smallGap }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: "700" }}>Unidades na busca</Text>
    {units?.length ? <Text style={{ color: colors.muted }}>
      Pessoas logadas veem endereço, foto e telefone cadastrados nas unidades ativadas.
    </Text> : null}
    {units?.map(unit => (
      <View key={unit.key} style={{ borderBottomWidth: 1, borderColor: colors.border, flexDirection: "row",
        alignItems: "center", justifyContent: "space-between", minHeight: metrics.touchTarget, gap: metrics.gap }}>
        <View style={{ flex: 1, paddingVertical: metrics.smallGap }}>
          <Text style={{ color: colors.text }}>{unit.name}</Text>
          {!unit.hasDetails ? <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>
            Cadastre endereço, foto ou telefone na ficha da unidade.
          </Text> : null}
        </View>
        <Switch accessibilityLabel={`Exibir ${unit.name} na busca`} value={unit.published}
          disabled={saving || (!unit.hasDetails && !unit.published)} trackColor={{ false: colors.border, true: colors.primaryBg }}
          onValueChange={value => void change(unit, value)} />
      </View>
    ))}
    {units?.length === 0 ? <Text style={{ color: colors.muted }}>Nenhuma unidade cadastrada.</Text> : null}
    {!units && !error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Carregando unidades…</Text> : null}
    {saving ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Salvando exibição da unidade…</Text> : null}
    {error ? <View style={{ alignItems: "flex-start", gap: metrics.smallGap }}>
      <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text>
      <Button label="Recarregar unidades da busca" variant="outline" onPress={() => {
        setError("");
        setUnits(undefined);
        setAttempt(value => value + 1);
      }} />
    </View> : null}
  </View>;
}
