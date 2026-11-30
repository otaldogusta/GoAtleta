import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Image, KeyboardAvoidingView, Platform, View, useWindowDimensions } from "react-native";
import { ScrollView, TextInput } from "../../ui/KeyboardAwareFields";
import { normalizeUnitKey } from "../../core/unit-key";
import type { OrganizationUnitProfileFields } from "../../db/organization-unit-profile";
import type { UnitDiscoveryCoverControls } from "./OrganizationUnitDiscoveryPreview";
import { compactUiMetrics as metrics, radius, spacing } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { Button } from "../../ui/Button";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { UnderlineTabs } from "../../ui/UnderlineTabs";
import { ProfileImageAction } from "../profiles/ProfileImageSheet";

export type UnitEditTab = "general" | "structure" | "media";
export type UnitEditDraft = Omit<OrganizationUnitProfileFields, "amenities"> & { amenities: string };

type Props = {
  unit: string;
  organizationName: string;
  draft: UnitEditDraft;
  savedWhatsApp?: string;
  imageUri?: string | null;
  saving: boolean;
  dirty: boolean;
  saveDisabled?: boolean;
  error: string;
  errorField?: keyof UnitEditDraft | "organizationName";
  tab: UnitEditTab;
  onTabChange: (tab: UnitEditTab) => void;
  onChange: (field: keyof UnitEditDraft, value: string) => void;
  onOrganizationNameChange: (value: string) => void;
  onPickImage: () => void;
  onClose: () => void;
  onCancel: () => void;
  onSave: () => void;
  locationField?: ReactNode;
  renderDiscoveryPreview?: (controls?: UnitDiscoveryCoverControls) => ReactNode;
  mediaImageChanged?: boolean;
  linkedAddress?: string;
  linkedAddressAttribution?: ReactNode;
};

const defaultCover = require("../../../assets/images/welcome_carousel_volei_quadra.jpg");
const tabs = [
  { value: "general", label: "Geral" },
  { value: "structure", label: "Estrutura" },
  { value: "media", label: "Mídia" },
] as const;
const floorOptions = ["Madeira", "Concreto", "Piso emborrachado", "Piso modular", "Areia"];
const amenityOptions = ["Estacionamento", "Vestiários", "Banheiros", "Bebedouro", "Arquibancada", "Acessibilidade", "Quadra coberta", "Iluminação"];
const amenityKeys = new Set(amenityOptions.map(normalizeUnitKey));
const maxDescription = 2000;
const maxAmenities = 12;
const maxAmenityLength = 60;

type AmenityInput = { serialized: string; chosen: string[]; extra: string };

function formatWhatsApp(value: string) {
  const digits = value.replace(/\D/g, "");
  const brazilianCountryCode = digits.startsWith("55") && (digits.length === 12 || digits.length === 13);
  const localDigits = brazilianCountryCode ? digits.slice(2) : digits;
  if ((!brazilianCountryCode && value.trim().startsWith("+")) || !/^[+\d .()-]+$/.test(value) ||
      (localDigits.length !== 10 && localDigits.length !== 11)) return value;
  return `(${localDigits.slice(0, 2)}) ${localDigits.slice(2, -4)}-${localDigits.slice(-4)}`;
}

function Field({ label, value, onChange, disabled, limit, multiline, placeholder, inputMode, error, count, format, autoFocus }: {
  label: string; value: string; onChange: (value: string) => void; disabled: boolean; limit: number;
  multiline?: boolean; placeholder?: string; inputMode?: "tel" | "url" | "text"; error?: string;
  count?: boolean; format?: (value: string) => string; autoFocus?: boolean;
}) {
  const { colors } = useAppTheme();
  const errorId = useId();
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInput>(null);
  useEffect(() => {
    if (error) input.current?.focus();
  }, [error]);
  return <View style={{ gap: metrics.smallGap }}>
    <Text style={{ color: colors.text, fontSize: metrics.metadataFontSize, fontWeight: "600" }}>{label}</Text>
    <View style={{ paddingHorizontal: 14, borderRadius: radius.internal, borderWidth: 1,
      borderColor: error ? colors.dangerText : focused ? colors.primaryBg : colors.border, backgroundColor: colors.inputBg }}>
      <TextInput ref={input} accessibilityLabel={label} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} autoFocus={autoFocus}
        value={format && !focused ? format(value) : value} onChangeText={onChange}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} editable={!disabled}
        maxLength={limit} multiline={multiline} placeholder={placeholder} placeholderTextColor={colors.placeholder}
        inputMode={inputMode} autoCapitalize={inputMode ? "none" : "sentences"} autoCorrect={!inputMode}
        style={{ minHeight: multiline ? 76 : 50, paddingVertical: multiline ? spacing.xs : 0, borderRadius: 0,
          textAlignVertical: multiline ? "top" : "center", color: colors.inputText, fontSize: metrics.bodyFontSize }} />
    </View>
    <FieldFeedback error={error} id={errorId} />
    {count ? <Text accessibilityLabel={`${value.length} de ${limit} caracteres`} style={{ alignSelf: "flex-end", color: colors.muted,
      fontSize: metrics.metadataFontSize }}>{value.length}/{limit}</Text> : null}
  </View>;
}

function FieldFeedback({ error, id }: { error?: string; id?: string }) {
  const { colors } = useAppTheme();
  return error ? <Text nativeID={id} accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.metadataFontSize }}>{error}</Text> : null;
}

function SectionTitle({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  return <Text accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.bodyFontSize + 2, fontWeight: "700" }}>{children}</Text>;
}

function Selection({ label, selected, disabled, kind, tabIndex, onPress }: {
  label: string; selected: boolean; disabled: boolean; kind: "radio" | "checkbox"; tabIndex?: 0 | -1; onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityLabel={label} accessibilityRole={kind} accessibilityState={{ checked: selected, disabled }}
    tabIndex={tabIndex} onPress={onPress} disabled={disabled} style={{ flexDirection: "row", minHeight: metrics.touchTarget, alignItems: "center", gap: spacing.xs }}>
    <View pointerEvents="none" style={{ width: 18, height: 18, borderRadius: kind === "radio" ? radius.full : metrics.smallGap,
      alignItems: "center", justifyContent: "center", borderColor: selected ? colors.primaryBg : colors.muted, borderWidth: 1.5,
      backgroundColor: selected && kind === "checkbox" ? colors.primaryBg : "transparent" }}>
      {selected && (kind === "radio" ? <View style={{ width: 8, height: 8, borderRadius: radius.full, backgroundColor: colors.primaryBg }} />
        : <GoAtletaIcon name="checkmark" color={colors.primaryText} size={metrics.secondaryIconSize} />)}
    </View>
    <Text style={{ flex: 1, color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: selected ? "700" : "400" }}>{label}</Text>
  </Pressable>;
}

function Cover({ uri, compact, action, onPreviewError }: { uri?: string | null; compact?: boolean; action?: ReactNode; onPreviewError?: (uri: string) => void }) {
  const { colors } = useAppTheme();
  const [failedUri, setFailedUri] = useState<string>();
  const failed = Boolean(uri && failedUri === uri);
  const source = uri && !failed ? { uri } : defaultCover;
  return <View style={{ gap: metrics.smallGap, width: "100%" }}>
    <View>
      <Image source={source} accessible accessibilityLabel={uri && !failed ? "Foto de capa atual" : "Ilustração padrão do Go Atleta"}
        resizeMode="cover" onError={() => { if (uri) { setFailedUri(uri); onPreviewError?.(uri); } }} style={{ width: "100%", height: compact ? 128 : 212,
          borderRadius: radius.internal, backgroundColor: colors.secondaryBg }} />
      {action}
    </View>
    {failed && !compact ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>
      A foto de capa não pôde ser carregada.
    </Text> : null}
  </View>;
}

export function OrganizationUnitEditForm({ unit, organizationName, draft, savedWhatsApp, imageUri, saving, dirty, saveDisabled, error, errorField,
  tab, onTabChange, onChange, onOrganizationNameChange, onPickImage, onClose, onCancel, onSave,
  locationField, renderDiscoveryPreview, mediaImageChanged, linkedAddress, linkedAddressAttribution }: Props) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 620;
  const tabId = useId();
  const scroll = useRef<ScrollView>(null);
  const title = useRef<Text>(null);
  const floorGroup = useRef<View>(null);
  const [showCustomFloor, setShowCustomFloor] = useState(false);
  const [coverLinkOpen, setCoverLinkOpen] = useState(false);
  const [previewCoverUri, setPreviewCoverUri] = useState<string>();
  const [failedPreviewUri, setFailedPreviewUri] = useState<string>();
  useEffect(() => {
    if (!mediaImageChanged || !imageUri) return;
    const timer = setTimeout(() => setPreviewCoverUri(imageUri), 300);
    return () => clearTimeout(timer);
  }, [imageUri, mediaImageChanged]);
  const [amenityInput, setAmenityInput] = useState<AmenityInput>();
  const currentFloor = floorOptions.find(option => normalizeUnitKey(option) === normalizeUnitKey(draft.surface));
  const customFloor = showCustomFloor || (!currentFloor && Boolean(draft.surface));
  const selectFloor = (option: string) => {
    const useOther = option === "Outro";
    setShowCustomFloor(useOther);
    if (!useOther || (!customFloor && currentFloor)) onChange("surface", useOther ? "" : option);
  };
  const lines = draft.amenities.split("\n");
  const { chosen: chosenAmenities, extra: extraAmenities } = amenityInput?.serialized === draft.amenities ? amenityInput : {
    chosen: lines.filter(value => amenityKeys.has(normalizeUnitKey(value))),
    extra: lines.filter(value => !amenityKeys.has(normalizeUnitKey(value))).join("\n"),
  };
  const setAmenities = (chosen: string[], extra: string) => {
    // Keep typed lines editable even when a partial entry matches a predefined option.
    const chosenKeys = new Set(chosen.map(normalizeUnitKey));
    const custom = extra ? extra.split("\n").filter(value => !chosenKeys.has(normalizeUnitKey(value))) : [];
    const serialized = [...chosen, ...custom].join("\n");
    setAmenityInput({ serialized, chosen, extra });
    onChange("amenities", serialized);
  };
  const fieldError = (field: Props["errorField"]) => errorField === field ? error : undefined;
  const toggleAmenity = (option: string) => {
    const key = normalizeUnitKey(option);
    const selected = chosenAmenities.some(value => normalizeUnitKey(value) === key);
    const next = selected ? chosenAmenities.filter(value => normalizeUnitKey(value) !== key) : [...chosenAmenities, option];
    setAmenities(next, extraAmenities);
  };
  const whatsapp = draft.whatsapp === savedWhatsApp && /^[0-9]{10,11}$/.test(draft.whatsapp) ? `+${draft.whatsapp}` : draft.whatsapp;

  useLayoutEffect(() => {
    if (Platform.OS === "web") (title.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || tab !== "structure" || saving) return;
    const group = floorGroup.current as unknown as HTMLElement | null;
    if (!group?.addEventListener) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      const options = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
      const index = options.indexOf((event.target as HTMLElement).closest<HTMLElement>('[role="radio"]')!);
      if (index < 0) return;
      event.preventDefault();
      const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
      const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 :
        (index + (forward ? 1 : -1) + options.length) % options.length;
      options[next]?.focus();
      options[next]?.click();
    };
    group.addEventListener("keydown", onKeyDown);
    return () => group.removeEventListener("keydown", onKeyDown);
  }, [tab, saving]);

  const coverLinkError = fieldError("coverUrl");
  const coverLinkVisible = coverLinkOpen || Boolean(coverLinkError);
  const draftCoverUri = mediaImageChanged && previewCoverUri === imageUri ? previewCoverUri : undefined;
  const coverPreviewError = draftCoverUri && failedPreviewUri === draftCoverUri
    ? "Não foi possível carregar a imagem deste link." : undefined;
  const coverAction = <View pointerEvents="box-none" style={{ position: "absolute", top: spacing.xs, left: spacing.xs, right: spacing.xs, alignItems: "flex-end" }}>
    <View style={{ flexDirection: "row", gap: metrics.smallGap }}>
      <ProfileImageAction label="Editar link da foto de capa" icon="link" expanded={coverLinkVisible}
        disabled={saving} onPress={() => setCoverLinkOpen(!coverLinkVisible)} />
      <ProfileImageAction label="Alterar foto de capa" icon="camera" disabled={saving} onPress={onPickImage} />
    </View>
    {coverLinkVisible ? <View style={{ position: "absolute", top: metrics.touchTarget + metrics.smallGap, right: 0,
      width: "100%", maxWidth: 344, padding: spacing.xs, borderRadius: radius.internal,
      backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }}>
      <Field label="Link da foto de capa" value={draft.coverUrl} onChange={value => {
        setCoverLinkOpen(true);
        onChange("coverUrl", value);
      }} disabled={saving} limit={2048} inputMode="url" placeholder="https://…" autoFocus={coverLinkOpen}
        error={coverLinkError || coverPreviewError} />
    </View> : null}
  </View>;
  const editorCover = <Cover uri={mediaImageChanged ? draftCoverUri : imageUri} action={coverAction}
    onPreviewError={mediaImageChanged ? setFailedPreviewUri : undefined} />;
  const discoveryPreview = tab === "media" ? renderDiscoveryPreview?.({ coverAction, fallbackCover: editorCover,
    draftCover: draftCoverUri ? { uri: draftCoverUri, onError: () => setFailedPreviewUri(draftCoverUri) } : undefined,
  }) : null;

  const content = <>
    <View style={{ flexShrink: 0, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: metrics.gap }}>
        <View style={{ flex: 1, minWidth: 0, gap: metrics.smallGap }}>
          <Text ref={title} tabIndex={-1} accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.titleFontSize,
            lineHeight: metrics.titleLineHeight, fontWeight: "800" }}>Editar perfil do local</Text>
          <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{unit}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar perfil do local" disabled={saving} onPress={onClose}
          style={{ width: metrics.touchTarget, height: metrics.touchTarget, borderRadius: radius.full,
            alignItems: "center", justifyContent: "center", backgroundColor: colors.secondaryBg }}>
          <GoAtletaIcon name="close" size={metrics.iconSize} color={colors.text} />
        </Pressable>
      </View>
      <UnderlineTabs value={tab} onChange={value => {
        if (saveDisabled) return;
        scroll.current?.scrollTo({ y: 0, animated: false });
        onTabChange(value as UnitEditTab);
      }} accessibilityLabel="Seções do perfil do local"
        items={tabs.map(item => ({ ...item, id: `${tabId}-${item.value}`, panelId: `${tabId}-${item.value}-panel` }))} />
    </View>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled"
      style={{ flexShrink: 1, minHeight: 0 }}
      contentContainerStyle={{ padding: spacing.md }}>
      <View role="tabpanel" nativeID={`${tabId}-${tab}-panel`} aria-labelledby={`${tabId}-${tab}`} style={{ gap: spacing.md }}>
        {tab === "general" ? <>
          <Cover uri={imageUri} compact />
          <SectionTitle>Informações gerais</SectionTitle>
          <View style={{ flexDirection: wide ? "row" : "column", gap: spacing.sm }}>
            <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}><Field label="Nome da organização" value={organizationName}
              onChange={onOrganizationNameChange} disabled={saving} limit={200} error={fieldError("organizationName")} /></View>
            <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}><Field label="Nome do local" value={draft.displayName ?? unit}
              onChange={value => onChange("displayName", value)} disabled={saving} limit={120} error={fieldError("displayName")} /></View>
          </View>
          <View style={{ flexDirection: wide ? "row" : "column", gap: spacing.sm }}>
            <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}><Field label="WhatsApp" value={whatsapp}
              onChange={value => onChange("whatsapp", value)} format={formatWhatsApp} disabled={saving} limit={32}
              inputMode="tel" placeholder="DDD e número" error={fieldError("whatsapp")} /></View>
            <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}><Field label="Instagram" value={draft.instagram}
              onChange={value => onChange("instagram", value)} disabled={saving} limit={31}
              inputMode="text" placeholder="@perfil" error={fieldError("instagram")} /></View>
          </View>
          <View style={{ gap: metrics.gap }}>
            {locationField ?? <Field label="Localização" value={draft.address} onChange={value => onChange("address", value)} disabled={saving}
              limit={500} placeholder="Rua, número, bairro e cidade" error={fieldError("address")} />}
            {linkedAddress && !draft.address.trim() ? <View style={{ gap: metrics.smallGap }}>
              <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{linkedAddress}</Text>
              {linkedAddressAttribution}
            </View> : null}
          </View>
          <Field label="Sobre o local" value={draft.description} onChange={value => onChange("description", value)}
            disabled={saving} limit={maxDescription} multiline count placeholder="Descreva o espaço e as informações úteis para visitantes."
            error={fieldError("description")} />
        </> : tab === "structure" ? <>
          <SectionTitle>Estrutura esportiva</SectionTitle>
          <View ref={floorGroup} accessibilityRole="radiogroup" accessibilityLabel="Tipo de piso" style={{ gap: metrics.smallGap }}>
            <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>Tipo de piso</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: spacing.sm }}>
              {[...floorOptions, "Outro"].map((option, index) => {
                const selected = option === "Outro" ? customFloor : !customFloor && option === currentFloor;
                return <View key={option} style={{ flexBasis: wide ? "46%" : "100%" }}>
                  <Selection kind="radio" label={option} selected={selected} disabled={saving}
                    tabIndex={selected || (index === 0 && !currentFloor && !customFloor) ? 0 : -1} onPress={() => selectFloor(option)} />
                </View>;
              })}
            </View>
          </View>
          {customFloor ? <Field label="Tipo de piso personalizado" value={draft.surface} onChange={value => onChange("surface", value)}
            disabled={saving} limit={80} placeholder="Informe o tipo de piso" error={fieldError("surface")} />
            : <FieldFeedback error={fieldError("surface")} />}
          <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.md, gap: metrics.gap }}>
            <SectionTitle>Comodidades</SectionTitle>
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: spacing.sm }}>
              {amenityOptions.map(option => <View key={option} style={{ flexBasis: wide ? "46%" : "100%" }}>
                <Selection kind="checkbox" label={option} disabled={saving}
                  selected={chosenAmenities.some(value => normalizeUnitKey(value) === normalizeUnitKey(option))}
                  onPress={() => toggleAmenity(option)} />
              </View>)}
            </View>
            <Field label="Outras comodidades" value={extraAmenities} disabled={saving}
              onChange={value => setAmenities(chosenAmenities, value)}
              limit={maxAmenities * (maxAmenityLength + 1)} multiline placeholder="Uma comodidade por linha"
              error={fieldError("amenities")} />
          </View>
        </> : <>
          {!discoveryPreview ? <><SectionTitle>Foto de capa</SectionTitle>{editorCover}</> : null}
          {discoveryPreview ? <View style={{ gap: metrics.gap }}>
            <SectionTitle>Prévia na busca</SectionTitle>
            {discoveryPreview}
          </View> : null}
        </>}
      </View>
    </ScrollView>
    <View style={{ flexShrink: 0, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs,
      borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
      {!errorField ? <FieldFeedback error={error} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: spacing.xs }}>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>
          {dirty ? "Alterações pendentes" : "Sem alterações"}
        </Text>
        <View style={{ alignItems: "center", flexDirection: "row", gap: metrics.smallGap, marginLeft: "auto" }}>
          <Button label="Cancelar" variant="ghost" disabled={saving} onPress={onCancel} />
          <Button label="Salvar alterações" disabled={!dirty || saveDisabled} loading={saving} loadingLabel="Salvando…" onPress={onSave} />
        </View>
      </View>
    </View>
  </>;
  return Platform.OS === "ios"
    ? <KeyboardAvoidingView behavior="padding" style={{ flexGrow: width < 480 ? 1 : 0, flexShrink: 1, minHeight: 0 }}>{content}</KeyboardAvoidingView>
    : content;
}
