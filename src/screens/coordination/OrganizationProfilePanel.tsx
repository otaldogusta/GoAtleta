import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Switch, View, type ViewStyle } from "react-native";
import { TextInput } from "../../ui/KeyboardAwareFields";
import { fetchGoogleUnitProfileContent, resolveGoogleUnitPlace, type GoogleUnitProfileContent } from "../../api/organization-unit-places";
import { isGeoapifyUnitPlaceReference, organizationUnitGoogleMapsUrl } from "../../core/organization-unit-location";
import { createProfileRequestId } from "../../core/profile-request-id";
import { canonicalizeUnitLabel } from "../../core/unit-label";
import { normalizeUnitKey } from "../../core/unit-key";
import {
  addOrganizationUnit, getOrganizationProfile, isOrganizationProfileUnavailable,
  isValidOrganizationCnpj, listOrganizationUnits, listOrganizationUnitPlaces,
  type OrganizationProfile,
} from "../../db/organization-profile";
import { getOrganizationUnitProfile, isOrganizationUnitProfileUnavailable, saveOrganizationUnitProfile, type OrganizationUnitProfile as UnitProfileRecord } from "../../db/organization-unit-profile";
import {
  getOrganizationDiscoverySettings, saveOrganizationDiscoverySettings,
  type OrganizationDiscoveryFields, type OrganizationDiscoverySettings,
} from "../../db/organization-discovery-profile";
import { useOrganization } from "../../providers/organization-context";
import type { OrganizationImage, OrganizationImageKind } from "../../db/organization-branding";
import { compactUiMetrics as metrics, radius, spacing } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { OperationalText as Text } from "../../ui/OperationalText";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { useSaveToast } from "../../ui/save-toast";
import { OrganizationUnitPlaceEditor, PlacesAttribution, UnitPlaceLink, UnitPlaceSummary, type InlineUnitLocation, type UnitPlaceSelection } from "./OrganizationUnitPlaceEditor";
import { Pressable } from "../../ui/Pressable";
import { UnderlineTabs } from "../../ui/UnderlineTabs";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";
import { ProfileCover } from "../profiles/ProfileCover";
import { usesDesktopProfileImagePicker } from "../profiles/profile-image-source";
import { OrganizationNameField } from "./OrganizationNameField";
import { OrganizationDiscoveryUnitSettings } from "./OrganizationDiscoveryUnitSettings";
import { OrganizationUnitProfile } from "./OrganizationUnitProfile";
import { OrganizationUnitDiscoveryPreview } from "./OrganizationUnitDiscoveryPreview";
import { OrganizationBrandingEditor, useOrganizationBranding } from "./OrganizationBrandingEditor";

type Props = { organizationId: string; visible: boolean; splitLayout?: boolean };

const capaoDaImbuiaPreview = {
  organizationId: "e8622a02-1c6c-49a1-a2c9-b2a5fb9ee934",
  unitKey: "capao da imbuia",
};
type ConfirmedGooglePreview = { placeId: string };

function ProfileField({ label, value, onChange, editable, maxLength, placeholder, inputMode }: {
  label: string; value: string; onChange: (next: string) => void;
  editable: boolean; maxLength: number; placeholder?: string; inputMode?: "tel" | "url";
}) {
  const { colors } = useAppTheme();
  return <View style={{ gap: metrics.smallGap }}>
    <Text style={{ color: colors.muted, fontWeight: "700", fontSize: metrics.metadataFontSize }}>{label}</Text>
    <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.internal, backgroundColor: colors.inputBg, paddingHorizontal: 14 }}>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} editable={editable}
        placeholder={placeholder} placeholderTextColor={colors.placeholder} maxLength={maxLength}
        inputMode={inputMode} autoCapitalize={inputMode ? "none" : label === "CNPJ" ? "characters" : "sentences"}
        style={{ minHeight: metrics.modalFieldHeight - 2, paddingVertical: 0, borderRadius: 0, color: colors.inputText, fontSize: metrics.bodyFontSize }} />
    </View>
  </View>;
}

function formatCnpj(value: string) {
  return value.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

function DiscoverySettings({ organizationId, savedAddress }: { organizationId: string; savedAddress: string }) {
  const { colors } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const [settings, setSettings] = useState<OrganizationDiscoverySettings>();
  const [draft, setDraft] = useState<OrganizationDiscoveryFields>();
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    getOrganizationDiscoverySettings(organizationId).then(value => {
      if (current) { setSettings(value); setDraft(value); }
    }, () => {
      if (current) setError("Não foi possível carregar a ficha da busca.");
    });
    return () => { current = false; };
  }, [organizationId, attempt]);

  const reload = () => { setError(""); setConflict(false); setSettings(undefined); setAttempt(n => n + 1); };
  if (!settings || !draft) return error ? <View style={{ alignItems: "flex-start", gap: metrics.gap }}>
    <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text>
    <Button label="Recarregar ficha da busca" variant="outline" onPress={reload} />
  </View> : <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Carregando ficha da busca…</Text>;

  const change = (fields: Partial<OrganizationDiscoveryFields>) => {
    if (!conflict) setError("");
    setDraft(current => current ? { ...current, ...fields } : current);
  };
  const dirty = draft.address.trim() !== settings.address || draft.coverUrl.trim() !== settings.coverUrl ||
    draft.phone.trim() !== settings.phone || draft.published !== settings.published;
  const save = async () => {
    if (savingRef.current || !dirty || conflict) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const next = await saveOrganizationDiscoverySettings(organizationId, draft, settings.revision);
      if (!mounted.current) return;
      setSettings(next);
      setDraft(next);
      showSaveToast({ variant: "success", message: next.published ? "Ficha publicada na busca." : "Ficha da busca atualizada." });
    } catch (cause) {
      if (!mounted.current) return;
      const changed = cause instanceof Error && /\b40001\b/.test(cause.message);
      setConflict(changed);
      setError(changed ? "A ficha mudou. Recarregue para conferir os dados salvos."
        : cause instanceof Error && /^Informe /.test(cause.message) ? cause.message : "Não foi possível salvar a ficha da busca.");
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  return <View style={{ gap: metrics.gap }}>
    <ProfileField label="Endereço na busca" value={draft.address} onChange={address => change({ address })} editable={!saving} maxLength={500} />
    {savedAddress && savedAddress !== draft.address ? <View style={{ alignSelf: "flex-start" }}>
      <Button label="Usar endereço da instituição" variant="ghost" disabled={saving} onPress={() => change({ address: savedAddress })} />
    </View> : null}
    <ProfileField label="Link da foto oficial" value={draft.coverUrl} onChange={coverUrl => change({ coverUrl })}
      editable={!saving} maxLength={2048} inputMode="url" placeholder="https://…" />
    <ProfileField label="Telefone oficial" value={draft.phone} onChange={phone => change({ phone })}
      editable={!saving} maxLength={32} inputMode="tel" placeholder="DDD e número" />
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: metrics.gap, minHeight: metrics.touchTarget }}>
      <View style={{ flex: 1, gap: metrics.smallGap }}>
        <Text style={{ color: colors.text, fontWeight: "700" }}>Exibir os dados da instituição</Text>
        <Text style={{ color: colors.muted }}>Pessoas logadas podem ver estes dados antes de pedir vínculo.</Text>
      </View>
      <Switch accessibilityLabel="Exibir os dados da instituição" value={draft.published} disabled={saving}
        trackColor={{ false: colors.border, true: colors.primaryBg }} onValueChange={published => change({ published })} />
    </View>
    {error ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text> : null}
    <View style={{ alignSelf: "flex-start" }}>
      {conflict ? <Button label="Recarregar ficha da busca" variant="outline" onPress={reload} />
        : <Button label="Salvar ficha da busca" disabled={!dirty} loading={saving} onPress={() => void save()} />}
    </View>
  </View>;
}

type ProfilePanelLayout = { activeTab: string; tabId: string; panelStyle: ViewStyle };

function ProfileSection({ tab, activeTab, tabId, panelStyle, title, children }: ProfilePanelLayout & {
  tab: string;
  title?: string;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();
  return (
    <View role="tabpanel" nativeID={`${tabId}-${tab}-panel`} aria-labelledby={`${tabId}-${tab}`}
      style={[panelStyle, activeTab !== tab && { display: "none" }]}>
      {title ? <Text accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.titleFontSize, fontWeight: "700" }}>{title}</Text> : null}
      {children}
    </View>
  );
}

function Details({ organizationId, unitCatalogVersion, splitLayout, onViewUnits, onManageCover, ...layout }: ProfilePanelLayout & {
  organizationId: string;
  unitCatalogVersion: number;
  splitLayout: boolean;
  onViewUnits: () => void;
  onManageCover?: () => void;
}) {
  const { updateOrganizationProfile } = useOrganization();
  const { colors } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const [profile, setProfile] = useState<OrganizationProfile>();
  const [draft, setDraft] = useState<OrganizationProfile>();
  const [readError, setReadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [showDiscoverySettings, setShowDiscoverySettings] = useState<boolean>();
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    getOrganizationProfile(organizationId).then(value => {
      if (current) {
        setProfile(value);
        setDraft(undefined);
        setSaveError("");
      }
    }, cause => {
      if (current) setReadError(isOrganizationProfileUnavailable(cause)
        ? "O cadastro de CNPJ e endereço ainda está indisponível nesta instituição."
        : "Não foi possível carregar o cadastro da instituição.");
    });
    return () => { current = false; };
  }, [organizationId, attempt]);

  if (!profile) {
    const status = readError ? <>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{readError}</Text>
      <View style={{ alignSelf: "flex-start" }}>
        <Button label="Tentar novamente" variant="outline" onPress={() => { setReadError(""); setAttempt(n => n + 1); }} />
      </View>
    </> : <Text style={{ color: colors.muted }}>Carregando cadastro…</Text>;
    return <>
      <ProfileSection {...layout} tab="overview" title="Dados da instituição">
        {status}
      </ProfileSection>
      <ProfileSection {...layout} tab="settings" title="Dados da instituição">
        {readError ? <OrganizationNameField organizationId={organizationId} visible /> : null}
        {status}
      </ProfileSection>
    </>;
  }

  const value = draft ?? { ...profile, cnpj: formatCnpj(profile.cnpj) };
  const next = { name: value.name.trim(), cnpj: value.cnpj.toUpperCase().replace(/[.\/\s-]/g, ""), address: value.address.trim() };
  const validCnpj = isValidOrganizationCnpj(next.cnpj);
  const dirty = next.name !== profile.name || next.cnpj !== profile.cnpj || next.address !== profile.address;
  const canSave = dirty && next.name.length > 0 && validCnpj && !saving;
  const change = (key: keyof OrganizationProfile, text: string) => {
    setSaveError("");
    setDraft({ ...value, [key]: text });
  };
  const save = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const updated = await updateOrganizationProfile(organizationId, next, profile);
      if (!mounted.current) return;
      setProfile(updated);
      setDraft(undefined);
      showSaveToast({ variant: "success", message: "Perfil da instituição atualizado." });
    } catch (error) {
      if (mounted.current) setSaveError(error instanceof Error && error.message.includes("A ficha foi alterada")
        ? "O cadastro mudou. Recarregue a ficha para conferir os dados atuais."
        : "Não foi possível salvar o perfil. Confira a conexão e tente novamente.");
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const fields = [
    { label: "Nome oficial", value: profile.name },
    { label: "CNPJ", value: formatCnpj(profile.cnpj) },
    { label: "Endereço", value: profile.address, wide: true },
  ];
  return <>
    <ProfileSection {...layout} tab="overview" title="Dados da instituição">
      <View style={{ gap: spacing.sm, ...(splitLayout ? { flexDirection: "row", flexWrap: "wrap" } : {}) }}>
        {fields.map(field => (
          <View key={field.label} style={{ gap: metrics.smallGap, minWidth: 0,
            ...(splitLayout ? { flexBasis: 180, flexGrow: field.wide ? 2 : 1 } : {}) }}>
            <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{field.label}</Text>
            <Text selectable style={{ color: colors.text, fontSize: metrics.bodyFontSize }}>
              {field.value || "Não informado"}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ alignSelf: "flex-start" }}>
        <Button label="Ver unidades" variant="secondary" onPress={onViewUnits} />
      </View>
    </ProfileSection>
    <ProfileSection {...layout} tab="settings" title="Dados da instituição">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap }}>
        <View style={{ flexBasis: 250, flexGrow: 2, minWidth: 0 }}><ProfileField label="Nome oficial da instituição" value={value.name}
          onChange={text => change("name", text)} editable={!saving} maxLength={200} /></View>
        <View style={{ flexBasis: 180, flexGrow: 1, minWidth: 0 }}><ProfileField label="CNPJ" value={value.cnpj}
          onChange={text => change("cnpj", text.toUpperCase())} editable={!saving} maxLength={18} placeholder="00.000.000/0000-00" /></View>
      </View>
      {!validCnpj ? <Text accessibilityLiveRegion="polite" style={{ color: colors.dangerText, fontSize: metrics.metadataFontSize }}>Confira o CNPJ informado.</Text> : null}
      <ProfileField label="Endereço" value={value.address} onChange={text => change("address", text)}
        editable={!saving} maxLength={500} placeholder="Rua, número, bairro, cidade e CEP" />
      {saveError ? <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>{saveError}</Text> : null}
      {saveError.includes("Recarregue") ? <View style={{ alignSelf: "flex-start" }}><Button label="Recarregar cadastro" variant="outline" onPress={() => { setProfile(undefined); setAttempt(n => n + 1); }} /></View> : null}
      <View style={{ alignSelf: "flex-start" }}><Button label="Salvar perfil" onPress={() => void save()} disabled={!canSave} loading={saving} /></View>
      {onManageCover ? <View style={{ alignSelf: "flex-start" }}>
        <Button label="Gerenciar capa" variant="ghost" onPress={onManageCover} />
      </View> : null}
      <View style={{ gap: metrics.gap, borderTopWidth: 1, borderColor: colors.border, paddingTop: metrics.gap }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Ficha na busca" accessibilityState={{ expanded: Boolean(showDiscoverySettings) }}
          onPress={() => setShowDiscoverySettings(value => !value)}
          style={{ minHeight: metrics.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: metrics.gap }}>
          <Text style={{ color: colors.text, fontWeight: "700" }}>Ficha na busca</Text>
          <GoAtletaIcon name={showDiscoverySettings ? "chevronUp" : "chevronDown"} color={colors.muted} size={metrics.iconSize} />
        </Pressable>
        {showDiscoverySettings !== undefined ? <View style={showDiscoverySettings ? { gap: metrics.gap } : { display: "none" }}>
          <DiscoverySettings organizationId={organizationId} savedAddress={profile.address} />
          <OrganizationDiscoveryUnitSettings key={unitCatalogVersion} organizationId={organizationId} />
        </View> : null}
      </View>
    </ProfileSection>
  </>;
}

function UnitProfileSheet({ organizationId, confirmedGooglePreview, onUnitChanged, ...props }: Pick<React.ComponentProps<typeof OrganizationUnitProfile>,
  "unit" | "canEdit" | "placeReference" | "onClose" | "renderLocationField" | "onPlaceSaved" | "openForEditing"> & {
  organizationId: string; confirmedGooglePreview?: ConfirmedGooglePreview; onUnitChanged: () => void;
}) {
  const { activeOrganization, updateOrganizationUnitProfile } = useOrganization();
  const { showSaveToast } = useSaveToast();
  const [profile, setProfile] = useState<UnitProfileRecord | null>();
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [linkedPlace, setLinkedPlace] = useState<Awaited<ReturnType<typeof resolveGoogleUnitPlace>>>();
  const mapUrl = props.placeReference ? organizationUnitGoogleMapsUrl(props.placeReference) : null;
  const linkedPlaceId = props.canEdit && mapUrl ? new URL(mapUrl).searchParams.get("query_place_id") : null;
  const validatedPlaceId = linkedPlaceId && /^[A-Za-z0-9_-]{1,255}$/.test(linkedPlaceId) ? linkedPlaceId : null;
  const googlePlaceId = validatedPlaceId === props.placeReference ? validatedPlaceId : null;
  const placeId = profile !== undefined && !profile?.address ? validatedPlaceId : null;
  const contentScope = JSON.stringify([organizationId, props.unit, googlePlaceId]);
  const contentRequest = useRef<AbortController | null>(null);
  const startedPreview = useRef<ConfirmedGooglePreview>(undefined);
  const [googleContent, setGoogleContent] = useState<{
    scope: string; loading: boolean; content?: GoogleUnitProfileContent; message?: string; failed?: boolean;
  }>();
  const activeContent = googleContent?.scope === contentScope ? googleContent : undefined;
  if (googleContent && !activeContent) setGoogleContent(undefined);
  if (linkedPlace && linkedPlace.placeId !== placeId) setLinkedPlace(undefined);

  useLayoutEffect(() => () => {
    contentRequest.current?.abort();
    contentRequest.current = null;
  }, [contentScope]);

  const fetchGoogleContent = useCallback(async (fields: { photo: boolean; phone: boolean }) => {
    if (!googlePlaceId || contentRequest.current || (!fields.photo && !fields.phone)) return;
    const controller = new AbortController();
    contentRequest.current = controller;
    setGoogleContent(current => ({ ...(current?.scope === contentScope ? current : undefined),
      scope: contentScope, loading: true, message: undefined, failed: undefined }));
    try {
      const content = await fetchGoogleUnitProfileContent(organizationId, googlePlaceId, fields, controller.signal);
      if (controller.signal.aborted) return;
      if (content.placeId !== googlePlaceId) throw new Error("Local inesperado.");
      const missingPhoto = fields.photo && !content.photo;
      const missingPhone = fields.phone && !content.phone;
      const message = missingPhoto && missingPhone
        ? "O Google Maps não informou foto nem telefone."
        : missingPhoto ? "O Google Maps não informou uma foto."
          : missingPhone ? "O Google Maps não informou um telefone." : undefined;
      setGoogleContent(current => {
        if (current?.scope !== contentScope) return current;
        return { scope: contentScope, loading: false, content: { ...current.content, ...content,
          photo: content.photo ?? current.content?.photo, phone: content.phone ?? current.content?.phone },
          message };
      });
    } catch {
      if (!controller.signal.aborted) setGoogleContent(current => current?.scope === contentScope ? {
        ...current, loading: false, failed: true, message: "Não foi possível consultar o Google Maps. Tente novamente.",
      } : current);
    } finally {
      if (contentRequest.current === controller) contentRequest.current = null;
    }
  }, [organizationId, googlePlaceId, contentScope]);

  useEffect(() => {
    if (!confirmedGooglePreview || startedPreview.current === confirmedGooglePreview ||
      confirmedGooglePreview.placeId !== googlePlaceId || profile === undefined || loadError || contentRequest.current) return;
    startedPreview.current = confirmedGooglePreview;
    void fetchGoogleContent({ photo: !profile?.coverUrl && !profile?.coverPath, phone: false });
  }, [confirmedGooglePreview, fetchGoogleContent, googlePlaceId, loadError, profile]);

  function handleGooglePhotoError(uri: string) {
    setGoogleContent(current => {
      if (current?.scope !== contentScope || current.content?.photo?.uri !== uri) return current;
      return { ...current, content: { ...current.content, photo: undefined },
        message: "A foto do Google Maps não carregou.", failed: true };
    });
  }
  useEffect(() => {
    let current = true;
    getOrganizationUnitProfile(organizationId, props.unit).then(value => {
      if (current) setProfile(value);
    }, cause => {
      if (current) setLoadError(isOrganizationUnitProfileUnavailable(cause)
        ? "O perfil da unidade ainda não está disponível neste ambiente."
        : "Não foi possível carregar o perfil da unidade.");
    });
    return () => { current = false; };
  }, [organizationId, props.unit, attempt]);
  useEffect(() => {
    if (!placeId) return;
    const controller = new AbortController();
    void resolveGoogleUnitPlace(organizationId, { placeId, name: props.unit, address: "", provider: "google" },
      createProfileRequestId(), controller.signal).then(place => {
      if (!controller.signal.aborted) setLinkedPlace(place);
    }, () => { /* The saved route remains available if Google details cannot be loaded. */ });
    return () => controller.abort();
  }, [organizationId, props.unit, placeId]);
  return <OrganizationUnitProfile {...props} profile={profile} loadError={loadError}
    organizationName={activeOrganization?.name}
    renderDiscoveryPreview={props.canEdit && activeOrganization?.id === organizationId ? (savedValues, controls) => (
      <OrganizationUnitDiscoveryPreview organizationId={organizationId} organizationName={activeOrganization.name}
        unit={props.unit} revision={profile?.revision} savedValues={savedValues} {...controls} />
    ) : undefined}
    linkedPlace={placeId && linkedPlace?.placeId === placeId ? linkedPlace : undefined}
    googleContent={activeContent?.content} loadingGoogleContent={Boolean(activeContent?.loading)}
    googleContentFeedback={activeContent?.message ? { message: activeContent.message, failed: activeContent.failed } : undefined}
    onGooglePhotoError={handleGooglePhotoError}
    onRetry={() => { setLoadError(""); setProfile(undefined); setAttempt(value => value + 1); }}
    onSave={async (fields, expectedRevision, options) => {
      const saved = options?.organizationName !== undefined
        ? await updateOrganizationUnitProfile(organizationId, props.unit, fields, expectedRevision,
          { ...options, organizationName: options.organizationName })
        : options ? await saveOrganizationUnitProfile(organizationId, props.unit, fields, expectedRevision, options)
          : await saveOrganizationUnitProfile(organizationId, props.unit, fields, expectedRevision);
      setProfile(saved);
      onUnitChanged();
      showSaveToast({ variant: "success", message: "Perfil do local atualizado." });
      return saved;
    }} />;
}

function Units({ organizationId, canEdit, visible, onUnitChanged }: {
  organizationId: string; canEdit: boolean; visible: boolean; onUnitChanged: () => void;
}) {
  const { colors } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const [units, setUnits] = useState<string[]>();
  const [places, setPlaces] = useState<Record<string, string>>();
  const [placeError, setPlaceError] = useState("");
  const [placeAttempt, setPlaceAttempt] = useState(0);
  const [editingUnit, setEditingUnit] = useState("");
  const [profileUnit, setProfileUnit] = useState("");
  const [confirmedGooglePreview, setConfirmedGooglePreview] = useState<ConfirmedGooglePreview>();
  const [confirmed, setConfirmed] = useState<{ unit: string; place: UnitPlaceSelection; reference: string }>();
  const [error, setError] = useState("");
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(false);
  const showingUnits = useRef(visible);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useLayoutEffect(() => { showingUnits.current = visible; }, [visible]);
  const [previouslyVisible, setPreviouslyVisible] = useState(visible);
  if (previouslyVisible !== visible) {
    setPreviouslyVisible(visible);
    if (!visible) setConfirmedGooglePreview(undefined);
  }
  useEffect(() => {
    let current = true;
    listOrganizationUnits(organizationId).then(names => {
      if (current) setUnits(names);
    }, () => { if (current) setReadFailed(true); });
    return () => { current = false; };
  }, [organizationId, attempt]);
  useEffect(() => {
    let current = true;
    listOrganizationUnitPlaces(organizationId).then(bindings => {
      if (current) setPlaces(bindings);
    }, cause => {
      if (current) setPlaceError(isOrganizationProfileUnavailable(cause)
        ? "Os locais de unidades ainda não estão habilitados neste ambiente."
        : "Não foi possível carregar os locais das unidades.");
    });
    return () => { current = false; };
  }, [organizationId, placeAttempt]);
  const reloadPlaces = () => {
    setEditingUnit("");
    setConfirmed(undefined);
    setPlaces(undefined);
    setPlaceError("");
    setPlaceAttempt(n => n + 1);
  };
  const byKey = new Map<string, string>();
  for (const unit of units ?? []) {
    const label = canonicalizeUnitLabel(unit);
    if (label) byKey.set(normalizeUnitKey(label), label);
  }
  const options = [...byKey.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const profileKey = normalizeUnitKey(profileUnit);
  const applySavedPlace = (unit: string, place: UnitPlaceSelection, reference: string) => {
    if (!mounted.current) return;
    const key = normalizeUnitKey(unit);
    setPlaces(current => ({ ...current, [key]: reference }));
    setConfirmed({ unit: key, place, reference });
    if (showingUnits.current && place.provider === "google" && organizationId === capaoDaImbuiaPreview.organizationId &&
      key === capaoDaImbuiaPreview.unitKey) {
      setConfirmedGooglePreview({ placeId: reference });
      setProfileUnit(unit);
    }
  };
  const renderPlaceEditor = (unit: string, close?: () => void, inline?: InlineUnitLocation) => {
    const key = normalizeUnitKey(unit);
    return <OrganizationUnitPlaceEditor organizationId={organizationId} unit={unit} previousPlaceId={places?.[key] ?? null}
      onCancel={close} onReload={reloadPlaces} inline={inline}
      onSaved={(place, reference) => {
        if (!mounted.current) return;
        onUnitChanged();
        applySavedPlace(unit, place, reference);
        close?.();
        showSaveToast({ variant: "success", message: "Local da unidade atualizado." });
      }} />;
  };
  const label = canonicalizeUnitLabel(name);
  const duplicate = byKey.has(normalizeUnitKey(label));
  const add = async () => {
    if (!canEdit || !label || duplicate || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const created = await addOrganizationUnit(organizationId, label);
      if (!mounted.current) return;
      onUnitChanged();
      setUnits(current => [...(current ?? []), created]);
      setAdding(false);
      setName("");
      setEditingUnit(normalizeUnitKey(created));
      showSaveToast({ variant: "success", message: "Unidade adicionada." });
    } catch (cause) {
      if (mounted.current) setError(isOrganizationProfileUnavailable(cause)
        ? "O cadastro de novas unidades ainda está indisponível nesta instituição."
        : "Não foi possível adicionar a unidade. Confira a conexão e tente novamente.");
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  return <View style={{ gap: metrics.gap }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.titleFontSize, fontWeight: "700" }}>Unidades</Text>
    {options.map(unit => {
      const key = normalizeUnitKey(unit);
      const placeReference = places?.[key];
      const confirmedPlace = confirmed?.unit === key && confirmed.reference === placeReference ? confirmed.place : undefined;
      const editing = editingUnit === key && visible && canEdit && places !== undefined;
      const action = placeReference ? "Alterar local" : "Definir local";
      return <View key={key} style={{ borderBottomWidth: 1, borderColor: colors.border }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap, minHeight: metrics.touchTarget }}>
          {canEdit ? <Pressable accessibilityRole="button" accessibilityLabel={`Editar perfil de ${unit}`}
            onPress={() => { setEditingUnit(""); setConfirmedGooglePreview(undefined); setProfileUnit(unit); }} style={{ flex: 1, minWidth: 0, minHeight: metrics.touchTarget,
              flexDirection: "row", alignItems: "center", gap: metrics.smallGap }}>
            <GoAtletaIcon name="location" size={metrics.secondaryIconSize} color={colors.muted} />
            <Text style={{ flex: 1, color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{unit}</Text>
            <GoAtletaIcon name="chevronRight" size={metrics.secondaryIconSize} color={colors.muted} />
          </Pressable> : <>
            <GoAtletaIcon name="location" size={metrics.secondaryIconSize} color={colors.muted} />
            <Text style={{ flex: 1, color: colors.text, fontSize: metrics.bodyFontSize }}>{unit}</Text>
          </>}
          {canEdit && places && !editing ? <Pressable accessibilityRole="button" accessibilityLabel={`${action} de ${unit}`}
            onPress={() => { setEditingUnit(key); setAdding(false); }} style={{ minHeight: metrics.touchTarget, justifyContent: "center", paddingHorizontal: metrics.smallGap }}>
            <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{action}</Text>
          </Pressable> : null}
        </View>
        {editing ? renderPlaceEditor(unit, () => setEditingUnit(current => current === key ? "" : current)) : placeReference ? <>
          {confirmedPlace ? <UnitPlaceSummary place={confirmedPlace} /> : null}
          <UnitPlaceLink name={unit} placeReference={placeReference} />
          {!confirmedPlace && isGeoapifyUnitPlaceReference(placeReference) ? <PlacesAttribution /> : null}
        </> : null}
      </View>;
    })}
    {profileUnit && visible && canEdit ? <UnitProfileSheet key={profileKey} organizationId={organizationId}
      unit={profileUnit} canEdit={canEdit} openForEditing placeReference={places?.[profileKey]} confirmedGooglePreview={confirmedGooglePreview}
      onUnitChanged={onUnitChanged}
      onClose={() => { setConfirmedGooglePreview(undefined); setProfileUnit(""); }}
      renderLocationField={places ? location => renderPlaceEditor(profileUnit, undefined, location) : undefined}
      onPlaceSaved={(place, reference) => applySavedPlace(profileUnit, place, reference)} /> : null}
    {placeError ? <View style={{ alignItems: "flex-start", gap: metrics.smallGap }}>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{placeError}</Text>
      <Button label="Recarregar locais" variant="outline" onPress={reloadPlaces} />
    </View> : null}
    {!options.length && !readFailed ? <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{units ? "Nenhuma unidade cadastrada." : "Carregando unidades…"}</Text> : null}
    {readFailed ? <View style={{ alignItems: "flex-start", gap: metrics.smallGap }}>
      <Text accessibilityRole="alert" style={{ color: colors.muted }}>Não foi possível carregar todas as unidades.</Text>
      <Button label="Recarregar unidades" variant="outline" onPress={() => { setReadFailed(false); setAttempt(n => n + 1); }} />
    </View> : null}
    {canEdit && adding ? <View style={{ gap: metrics.gap }}>
      <ProfileField label="Nome da unidade" value={name} onChange={text => { setName(text); setError(""); }} editable={!saving} maxLength={120} />
      {duplicate || error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.dangerText, fontSize: metrics.metadataFontSize }}>{duplicate ? "Essa unidade já está cadastrada." : error}</Text> : null}
      <View style={{ flexDirection: "row", gap: metrics.gap }}>
        <Button label="Salvar unidade" disabled={!label || duplicate || saving} loading={saving} onPress={() => void add()} />
        <Button label="Cancelar" variant="ghost" disabled={saving} onPress={() => { setAdding(false); setName(""); setError(""); }} />
      </View>
    </View> : canEdit ? <View style={{ alignSelf: "flex-start" }}><Button label="Adicionar unidade" variant="outline" onPress={() => { setEditingUnit(""); setAdding(true); }} /></View> : null}
  </View>;
}

export function OrganizationProfilePanel({ organizationId, visible, splitLayout = false }: Props) {
  const { activeOrganization, canRenameActiveOrganization } = useOrganization();
  const { colors } = useAppTheme();
  const { usesWorkspaceShell } = useResponsiveLayout("content");
  const tabId = useId();
  const [visited, setVisited] = useState(false);
  const [tab, setTab] = useState("overview");
  const [unitCatalogVersion, setUnitCatalogVersion] = useState(0);
  const validOrganization = Boolean(organizationId && activeOrganization?.id === organizationId);
  const branding = useOrganizationBranding(organizationId, visible && validOrganization);
  const [mediaEdit, setMediaEdit] = useState<{ id: string; kind: OrganizationImageKind; image?: OrganizationImage; error?: string }>();
  const coverPickerRequest = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { coverPickerRequest.current = null; }, [organizationId, visible, validOrganization, canRenameActiveOrganization]);
  const [failedAvatar, setFailedAvatar] = useState<string>();
  if (visible && !visited) setVisited(true);
  if ((!visited && !visible) || !organizationId || activeOrganization?.id !== organizationId) return null;
  const activeTab = tab === "settings" && !canRenameActiveOrganization ? "overview" : tab;
  const tabs = [
    { value: "overview", label: "Visão geral" },
    { value: "units", label: "Unidades" },
    ...(canRenameActiveOrganization ? [{ value: "settings", label: "Configurações" }] : []),
  ].map(item => ({ ...item, id: `${tabId}-${item.value}`, panelId: `${tabId}-${item.value}-panel` }));
  const openTab = (nextTab: string) => {
    setTab(nextTab);
    if (typeof document !== "undefined") document.getElementById(`${tabId}-${nextTab}`)?.focus();
  };
  const compact = !usesWorkspaceShell;
  const avatarSize = compact ? 56 : 64;
  const avatarUrl = branding.value.avatarUrl;
  const avatarContent = avatarUrl && avatarUrl !== failedAvatar
    ? <Image source={{ uri: avatarUrl }} style={{ width: "100%", height: "100%", borderRadius: avatarSize / 2 }}
      contentFit="cover" cachePolicy="memory" onError={() => setFailedAvatar(avatarUrl)} />
    : <GoAtletaIcon name="organization" size={compact ? 22 : 24} color="#1C3045" />;
  const avatarStyle = { width: avatarSize, height: avatarSize, marginTop: -24, borderRadius: avatarSize / 2,
    borderWidth: 5, borderColor: colors.card, backgroundColor: "#B8C9DA", alignItems: "center", justifyContent: "center" } as const;
  const cover = <ProfileCover compact={compact} testID="organization-profile-cover" imageUrl={branding.value.coverUrl} />;
  const editMedia = (kind: OrganizationImageKind) => setMediaEdit({ id: organizationId, kind });
  const pickCover = async () => {
    if (!usesDesktopProfileImagePicker()) {
      editMedia("cover");
      return;
    }
    const request = Symbol();
    coverPickerRequest.current = request;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], exif: false });
      const asset = result.assets?.[0];
      if (coverPickerRequest.current !== request || result.canceled || !asset?.uri) return;
      const image = { uri: asset.uri, mimeType: asset.mimeType, width: asset.width, height: asset.height };
      setMediaEdit({ id: organizationId, kind: "cover", image });
    } catch {
      if (coverPickerRequest.current === request) {
        setMediaEdit({ id: organizationId, kind: "cover", error: "Não foi possível selecionar a imagem." });
      }
    }
  };
  const card = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.card };
  const panelStyle = { ...card, padding: splitLayout ? spacing.lg : spacing.md, gap: metrics.gap };
  const panelLayout = { activeTab, tabId, panelStyle };
  return (
    <View style={{ display: visible ? "flex" : "none", width: "100%", maxWidth: 1120, alignSelf: "center", gap: spacing.sm, paddingBottom: spacing.lg }}>
      <View style={{ ...card, overflow: "hidden" }}>
        {canRenameActiveOrganization ? (
          <View>
            <Pressable accessibilityRole="button" accessibilityLabel="Ver capa da instituição"
              onPress={() => editMedia("cover")} suppressWebHoverFeedback disableWebPressScale>
              {cover}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Editar capa da instituição"
              onPress={() => void pickCover()} suppressWebHoverFeedback disableWebPressScale
              style={{ position: "absolute", top: spacing.xs, right: spacing.xs, width: metrics.touchTarget, height: metrics.touchTarget,
                alignItems: "center", justifyContent: "center", borderRadius: radius.full }}>
              <View pointerEvents="none" style={{ width: 30, height: 30, borderRadius: 15,
                alignItems: "center", justifyContent: "center", backgroundColor: colors.secondaryBg }}>
                <GoAtletaIcon name="camera" size={metrics.iconSize} color={colors.text} />
              </View>
            </Pressable>
          </View>
        ) : cover}
        <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm, gap: metrics.gap }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
            {canRenameActiveOrganization ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Editar foto da instituição" onPress={() => editMedia("avatar")}
                suppressWebHoverFeedback disableWebPressScale style={avatarStyle}>
                {avatarContent}
                <View pointerEvents="none" style={{ position: "absolute", bottom: -3, right: -3, width: 28, height: 28,
                  borderWidth: 3, borderColor: colors.card, backgroundColor: colors.primaryBg, alignItems: "center",
                  justifyContent: "center", borderRadius: 14 }}>
                  <GoAtletaIcon name="camera" size={12} color={colors.primaryText} />
                </View>
              </Pressable>
            ) : <View style={avatarStyle}>{avatarContent}</View>}
            {canRenameActiveOrganization ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Editar perfil" onPress={() => openTab("settings")}
                suppressWebHoverFeedback disableWebPressScale
                style={{ minHeight: metrics.touchTarget, alignItems: "center", justifyContent: "center" }}>
                {state => {
                  const { pressed, hovered, focused } = state as typeof state & { hovered?: boolean; focused?: boolean };
                  return <View pointerEvents="none" style={{ minHeight: metrics.controlHeight, paddingHorizontal: metrics.gap,
                    flexDirection: "row", alignItems: "center", gap: metrics.smallGap, borderRadius: radius.internal,
                    backgroundColor: pressed || hovered || focused ? colors.inputBg : colors.secondaryBg }}>
                    <GoAtletaIcon name="pencil" size={metrics.iconSize} color={colors.text} />
                    <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "600" }}>Editar perfil</Text>
                  </View>;
                }}
              </Pressable>
            ) : null}
          </View>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: compact ? 18 : 20, fontWeight: "800" }}>
            {activeOrganization.name}
          </Text>
        </View>
        <UnderlineTabs value={activeTab} onChange={setTab} items={tabs} accessibilityLabel="Perfil da instituição"
          style={{ paddingHorizontal: spacing.md }} />
      </View>
      {canRenameActiveOrganization
        ? <Details key={organizationId} organizationId={organizationId} unitCatalogVersion={unitCatalogVersion}
          {...panelLayout} splitLayout={splitLayout} onViewUnits={() => openTab("units")}
          onManageCover={branding.value.hasCover && usesDesktopProfileImagePicker() ? () => editMedia("cover") : undefined} />
        : <ProfileSection {...panelLayout} tab="overview" title="Dados da instituição">
          <OrganizationNameField organizationId={organizationId} visible />
        </ProfileSection>}
      <ProfileSection {...panelLayout} tab="units">
        <Units key={organizationId + String(canRenameActiveOrganization)} organizationId={organizationId} canEdit={canRenameActiveOrganization}
          visible={visible && activeTab === "units"} onUnitChanged={() => setUnitCatalogVersion(version => version + 1)} />
      </ProfileSection>
      {visible && canRenameActiveOrganization && mediaEdit?.id === organizationId ? (
        <OrganizationBrandingEditor key={organizationId + mediaEdit.kind} organizationId={organizationId} kind={mediaEdit.kind}
          branding={branding} initialImage={mediaEdit.image} initialError={mediaEdit.error} onClose={() => setMediaEdit(undefined)} />
      ) : null}
    </View>
  );
}
