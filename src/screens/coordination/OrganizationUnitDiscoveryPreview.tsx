import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { emptyOrganizationBranding, getOrganizationBranding } from "../../db/organization-branding";
import { getOrganizationDiscoveryProfile } from "../../db/organization-discovery-profile";
import { listOrganizationDiscoveryUnits } from "../../db/organization-discovery-units";
import { getOrganizationUnitDirectoryKey } from "../../db/organization-unit-profile";
import { spacing } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { Button } from "../../ui/Button";
import { OperationalText as Text } from "../../ui/OperationalText";
import { OrganizationDiscoveryCard } from "../auth/OrganizationDiscoveryCard";

export type UnitDiscoverySnapshot = { unitName: string; whatsapp: string; address: string; coverUrl: string };
export type UnitDiscoveryCoverControls = {
  coverAction?: ReactNode;
  fallbackCover?: ReactNode;
  draftCover?: { uri: string; onError: () => void };
};
type Props = UnitDiscoveryCoverControls & {
  organizationId: string; organizationName: string; unit: string; revision?: number; savedValues?: UnitDiscoverySnapshot;
};

function PublishedPreview({ organizationId, organizationName, unit, revision, savedValues, coverAction, fallbackCover, draftCover }: Props) {
  const { colors } = useAppTheme();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    profile: Awaited<ReturnType<typeof getOrganizationDiscoveryProfile>>;
    units: Awaited<ReturnType<typeof listOrganizationDiscoveryUnits>>;
    branding: Awaited<ReturnType<typeof getOrganizationBranding>>;
  } | null>();
  useEffect(() => {
    let current = true;
    void Promise.all([
      getOrganizationDiscoveryProfile(organizationId),
      listOrganizationDiscoveryUnits(organizationId),
      getOrganizationBranding(organizationId).catch(() => emptyOrganizationBranding),
    ]).then(([profile, units, branding]) => {
      if (current) setResult({ profile, units, branding });
    }, () => {
      if (current) setResult(null);
    });
    return () => { current = false; };
  }, [organizationId, attempt, revision]);

  const retry = () => { setResult(undefined); setAttempt(value => value + 1); };
  const unitKey = getOrganizationUnitDirectoryKey(unit);
  if (result === undefined) return <View style={{ gap: spacing.xs }}>
    {fallbackCover}
    <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Carregando prévia…</Text>
  </View>;
  if (result === null) return <View style={{ alignItems: "flex-start", gap: spacing.xs }}>
    {fallbackCover}
    <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>Não foi possível carregar a prévia.</Text>
    <Button label="Tentar novamente" variant="outline" onPress={retry} />
  </View>;
  const published = result?.units.some(option => option.key === unitKey);
  const saved = !published ? savedValues : undefined;
  if (!published && !saved) return (
    <View style={{ gap: spacing.xs }}>
      {fallbackCover}
      <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>
        Esta unidade não aparece na busca. Confira a publicação em Configurações → Ficha na busca.
      </Text>
    </View>
  );
  const units = saved ? [{ key: unitKey, name: saved.unitName,
    address: saved.address, phone: saved.whatsapp, coverUrl: saved.coverUrl }] : result.units;
  return <View style={{ width: "100%", maxWidth: 408, alignSelf: "center", gap: spacing.xs }}>
    {saved ? <Text style={{ color: colors.muted }}>Esta unidade não aparece na busca.</Text> : null}
    <OrganizationDiscoveryCard organizationName={organizationName}
      profile={result?.profile} units={units}
      initialUnitKey={unitKey} initialUnitCoverAction={coverAction} initialUnitDraftCover={draftCover}
      avatarUrl={result?.branding.avatarUrl} institutionCoverUrl={result?.branding.coverUrl}
      loading={false} failed={false} onRetry={retry} />
  </View>;
}

export function OrganizationUnitDiscoveryPreview(props: Props) {
  return <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
    <PublishedPreview key={JSON.stringify([props.organizationId, props.unit, props.revision])} {...props} />
  </View>;
}
