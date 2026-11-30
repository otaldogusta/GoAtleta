import { Image as RemoteImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { usesDesktopProfileImagePicker } from "../profiles/profile-image-source";
import { Link } from "expo-router";
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Image, Platform, View, useWindowDimensions } from "react-native";
import { ScrollView } from "../../ui/KeyboardAwareFields";
import type { GoogleUnitProfileContent, resolveGoogleUnitPlace } from "../../api/organization-unit-places";
import type { OrganizationImage } from "../../db/organization-branding";
import { isGeoapifyUnitPlaceReference, organizationUnitGoogleMapsUrl } from "../../core/organization-unit-location";
import {
  emptyOrganizationUnitProfile, normalizeOrganizationUnitCoverUrl,
  type OrganizationUnitProfile as SavedProfile, type OrganizationUnitProfileFields, type OrganizationUnitProfileSaveOptions,
} from "../../db/organization-unit-profile";
import { compactUiMetrics as metrics, radius, spacing, typography } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { Button } from "../../ui/Button";
import { useConfirmDialog } from "../../ui/confirm-dialog";
import { isAuthSessionError, isNetworkConnectionError } from "../../ui/error-messages";
import { GoAtletaIcon, type GoAtletaIconName } from "../../ui/icon-registry";
import { ModalSheet } from "../../ui/ModalSheet";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { WebCameraCaptureModal } from "../../ui/WebCameraCaptureModal";
import { ProfileImageSheet, ProfileImageSources } from "../profiles/ProfileImageSheet";
import type { UnitDiscoveryCoverControls, UnitDiscoverySnapshot } from "./OrganizationUnitDiscoveryPreview";
import { OrganizationUnitEditForm, type UnitEditDraft, type UnitEditTab } from "./OrganizationUnitEditForm";
import { getUnitPlaceReference, GooglePlacesAttribution, PlacesAttribution, type InlineUnitLocation,
  type UnitPlaceSelection } from "./OrganizationUnitPlaceEditor";

type Props = {
  unit: string;
  profile: SavedProfile | null | undefined;
  canEdit: boolean;
  placeReference?: string;
  linkedPlace?: Awaited<ReturnType<typeof resolveGoogleUnitPlace>>;
  googleContent?: GoogleUnitProfileContent;
  loadingGoogleContent?: boolean;
  googleContentFeedback?: { message: string; failed?: boolean };
  onGooglePhotoError?: (uri: string) => void;
  organizationName?: string;
  onSave: (fields: OrganizationUnitProfileFields, expectedRevision: number | null,
    options?: OrganizationUnitProfileSaveOptions) => Promise<SavedProfile>;
  onClose: () => void;
  renderLocationField?: (location: InlineUnitLocation) => ReactNode;
  onPlaceSaved?: (place: UnitPlaceSelection, reference: string) => void;
  renderDiscoveryPreview?: (savedValues?: UnitDiscoverySnapshot, controls?: UnitDiscoveryCoverControls) => ReactNode;
  openForEditing?: boolean;
  loadError?: string;
  onRetry?: () => void;
};

type Draft = UnitEditDraft;
type Edit = { draft: Draft; baseline: OrganizationUnitProfileFields; revision: number | null;
  organizationName: string; originalOrganizationName: string; image?: OrganizationImage;
  selectedPlace?: UnitPlaceSelection; expectedPlaceReference?: string | null };
const MAX_AMENITIES = 12;
const MAX_AMENITY_LENGTH = 60;

function fieldsFromDraft(draft: Draft): OrganizationUnitProfileFields {
  return {
    description: draft.description.trim(),
    address: draft.address.trim(),
    surface: draft.surface.trim(),
    amenities: draft.amenities.split("\n").map(item => item.trim()).filter(Boolean),
    whatsapp: draft.whatsapp.trim(),
    instagram: draft.instagram.trim().replace(/^@/, ""),
    coverUrl: draft.coverUrl.trim(),
    ...(draft.displayName !== undefined ? { displayName: draft.displayName.trim() } : {}),
  };
}

function saveErrorMessage(error: unknown) {
  if (isAuthSessionError(error)) return "Sessão expirada. Entre novamente.";
  if (isNetworkConnectionError(error)) return "Falha de conexão. Verifique sua internet.";
  if (error instanceof Error && /^(Use até |Informe |Escolha |Não foi possível (enviar|processar) |A ficha do local foi alterada\.|A edição do nome e da foto|Salvar a ficha e o ponto juntos)/.test(error.message)) return error.message;
  return "Não foi possível salvar o perfil do local.";
}

function ProfileSection({ title, icon, children }: { title: string; icon: GoAtletaIconName; children: ReactNode }) {
  const { colors } = useAppTheme();
  return <View style={{ gap: metrics.gap, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap }}>
      <GoAtletaIcon name={icon} color={colors.text} size={metrics.iconSize} />
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.bodyFontSize + 2, fontWeight: "800" }}>{title}</Text>
    </View>
    {children}
  </View>;
}

function ProfileLink({ icon, label, detail, href, primary, accessibilityLabel }: {
  icon: GoAtletaIconName; label: string; detail?: string; href: string; primary?: boolean; accessibilityLabel?: string;
}) {
  const { colors } = useAppTheme();
  const textColor = primary ? colors.primaryText : colors.text;
  return <Link href={href} asChild>
    <Pressable accessibilityRole="link" accessibilityLabel={accessibilityLabel} style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap,
      flexBasis: 130, flexGrow: 1,
      minHeight: metrics.touchTarget, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
      borderRadius: radius.internal, backgroundColor: primary ? colors.primaryBg : colors.secondaryBg }}>
      <GoAtletaIcon name={icon} color={textColor} size={metrics.iconSize} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: textColor, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{label}</Text>
        {detail ? <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{detail}</Text> : null}
      </View>
    </Pressable>
  </Link>;
}

export function OrganizationUnitProfile({
  unit, profile, canEdit, placeReference, linkedPlace, googleContent, loadingGoogleContent, googleContentFeedback,
  onGooglePhotoError, onSave, onClose, renderLocationField, onPlaceSaved, renderDiscoveryPreview, openForEditing = false,
  organizationName = "", loadError, onRetry,
}: Props) {
  const { colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const { confirm } = useConfirmDialog();
  const scroll = useRef<ScrollView>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<Edit>();
  const [directEditStarted, setDirectEditStarted] = useState(false);
  const [tab, setTab] = useState<UnitEditTab>("general");
  const [imagePicker, setImagePicker] = useState<"source" | "camera">();
  const [resolvingPlace, setResolvingPlace] = useState(false);
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<keyof Draft | "organizationName">();
  const [failedCover, setFailedCover] = useState<string>();
  const mode = edit ? "edit" : "view";
  const previousMode = useRef(mode);
  const titleRef = useRef<Text>(null);
  const editActionRef = useRef<View>(null);

  useLayoutEffect(() => {
    const previous = previousMode.current;
    previousMode.current = mode;
    if (Platform.OS !== "web" || mode === previous || mode === "edit") return;
    const trigger = (editActionRef.current as unknown as HTMLElement | null)?.querySelector<HTMLElement>('button, [role="button"]');
    if (trigger) trigger.focus();
    else (titleRef.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, [mode]);

  const alias = edit?.draft.displayName?.trim();
  const publicName = alias === unit && edit?.baseline.displayName !== undefined ? "" : alias === unit ? undefined : alias;
  const fields = edit ? fieldsFromDraft({ ...edit.draft, displayName: publicName }) : null;
  const coverLinkChanged = Boolean(edit && fields?.coverUrl !== edit.baseline.coverUrl);
  const nameChanged = Boolean(edit && edit.organizationName.trim() !== edit.originalOrganizationName);
  const selectedPlaceReference = edit?.selectedPlace ? getUnitPlaceReference(edit.selectedPlace) : undefined;
  const placeChanged = selectedPlaceReference !== undefined && selectedPlaceReference !== edit?.expectedPlaceReference;
  const dirty = Boolean(edit && (JSON.stringify(fields) !== JSON.stringify(edit.baseline) || edit.image || nameChanged || placeChanged));
  const data = profile ?? emptyOrganizationUnitProfile;
  const linkedAddress = data.address ? "" : linkedPlace?.address ?? "";
  const placeUrl = placeReference ? organizationUnitGoogleMapsUrl(placeReference, unit) : null;
  const instagram = data.instagram.replace(/^@/, "");
  const instagramUrl = /^[\w][\w.]{0,29}$/.test(instagram) ? `https://www.instagram.com/${instagram}/` : null;
  const googlePhoto = data.coverUrl || profile?.coverMediaUrl ? undefined : googleContent?.photo;
  const hasStructure = Boolean(data.surface || data.amenities.length);
  const hasContact = Boolean(data.whatsapp || instagramUrl);
  const address = data.address || linkedAddress;
  const hasLocation = Boolean(address || placeUrl);
  const wide = width >= 1200;
  const ownerCover = profile?.coverMediaUrl || (data.coverUrl ? normalizeOrganizationUnitCoverUrl(data.coverUrl) : null);
  const coverUri = ownerCover || googlePhoto?.uri;
  const showCover = Boolean(coverUri && coverUri !== failedCover && (!renderDiscoveryPreview || googlePhoto));
  const splitCover = wide && showCover;
  const showEdit = canEdit && profile !== undefined && !loadError;
  const directEdit = openForEditing && canEdit;
  const coverStyle = { width: "100%" as const, aspectRatio: splitCover ? 1.15 : 1.6,
    backgroundColor: colors.secondaryBg, borderRadius: splitCover ? radius.internal : 0 };
  const shownGoogleAddress = linkedAddress ? linkedPlace : undefined;
  const shownGoogleContent = googlePhoto ? googleContent : undefined;
  const googleAttribution = shownGoogleAddress || shownGoogleContent ? <GooglePlacesAttribution inline
    providers={[...(shownGoogleAddress?.attributions ?? []), ...(shownGoogleContent?.attributions ?? [])]}
    links={[...(shownGoogleAddress?.attributionLinks ?? []), ...(shownGoogleContent?.attributionLinks ?? [])]} /> : null;

  const clearError = () => {
    setError("");
    setErrorField(undefined);
  };

  const makeEdit = (record: SavedProfile | null | undefined, name: string, expectedPlaceReference?: string | null): Edit => {
    const details = record ?? emptyOrganizationUnitProfile;
    const baseline = fieldsFromDraft({ ...details, amenities: details.amenities.join("\n") });
    return { baseline, draft: { ...baseline, amenities: baseline.amenities.join("\n"), displayName: baseline.displayName || unit },
      revision: record?.revision ?? null, organizationName: name, originalOrganizationName: name, expectedPlaceReference };
  };
  const currentPlaceReference = renderLocationField ? placeReference ?? null : undefined;
  if (directEdit && showEdit && !directEditStarted) {
    setDirectEditStarted(true);
    setEdit(makeEdit(profile, organizationName, currentPlaceReference));
  }

  const startEdit = () => {
    if (!showEdit || edit) return;
    clearError();
    setTab("general");
    setEdit(makeEdit(profile, organizationName, currentPlaceReference));
  };

  const stopEdit = async (after: () => void) => {
    if (savingRef.current) return;
    if (dirty) {
      const accepted = await confirm({ title: "Descartar alterações?", message: "As alterações recentes serão descartadas.",
        confirmLabel: "Descartar", cancelLabel: "Continuar editando", onConfirm: () => {} });
      if (!accepted) return;
    }
    setEdit(undefined);
    clearError();
    after();
  };

  const close = () => void stopEdit(onClose);

  const showFieldError = (message: string, field?: keyof Draft | "organizationName") => {
    setError(message);
    setErrorField(field);
    if (field) setTab(field === "coverUrl" ? "media" : field === "surface" || field === "amenities" ? "structure" : "general");
  };

  const save = async () => {
    if (!fields || !edit || !dirty || !canEdit || savingRef.current || resolvingPlace) return;
    if (nameChanged && !edit.organizationName.trim()) {
      showFieldError("Informe o nome da instituição.", "organizationName");
      return;
    }
    if (fields.coverUrl && !normalizeOrganizationUnitCoverUrl(fields.coverUrl)) {
      showFieldError("Informe um link HTTPS válido para a foto.", "coverUrl");
      return;
    }
    if (fields.amenities.length > MAX_AMENITIES || fields.amenities.some(item => item.length > MAX_AMENITY_LENGTH)) {
      showFieldError("Informe até 12 itens de estrutura, com no máximo 60 caracteres por item.", "amenities");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    clearError();
    try {
      const options = edit.image || nameChanged || profile?.coverPath || selectedPlaceReference
        ? { image: edit.image, coverPath: coverLinkChanged ? null : profile?.coverPath,
          ...(nameChanged ? { expectedOrganizationName: edit.originalOrganizationName, organizationName: edit.organizationName.trim() } : {}),
          ...(selectedPlaceReference ? { place: { reference: selectedPlaceReference, expectedReference: edit.expectedPlaceReference ?? null } } : {}) }
        : undefined;
      // Stored international 10/11-digit numbers need their DDI kept when another field changes.
      const keepCountryCode = fields.whatsapp === edit.baseline.whatsapp && /^[0-9]{10,11}$/.test(fields.whatsapp);
      const payload = keepCountryCode ? { ...fields, whatsapp: "+" + fields.whatsapp } : fields;
      const saved = options ? await onSave(payload, edit.revision, options) : await onSave(payload, edit.revision);
      if (edit.selectedPlace && selectedPlaceReference) onPlaceSaved?.(edit.selectedPlace, selectedPlaceReference);
      setEdit(directEdit ? makeEdit(saved, edit.organizationName.trim(), selectedPlaceReference ?? currentPlaceReference) : undefined);
    } catch (cause) {
      const message = saveErrorMessage(cause);
      const field = /WhatsApp/.test(message) ? "whatsapp" : /Instagram/.test(message) ? "instagram"
        : /nome da (unidade|instituição)/.test(message) ? (/instituição/.test(message) ? "organizationName" : "displayName")
        : /link HTTPS|enviar a imagem|processar a imagem|Escolha uma imagem/.test(message) ? "coverUrl" : undefined;
      showFieldError(message, field);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const change = (field: keyof Draft, value: string) => {
    clearError();
    setEdit(current => current ? {
      ...current,
      ...(field === "coverUrl" ? { image: undefined } : {}),
      draft: { ...current.draft, [field]: value },
    } : current);
  };

  const editAddress = (address?: string) => {
    clearError();
    setEdit(current => current ? { ...current, selectedPlace: undefined,
      draft: address === undefined ? current.draft : { ...current.draft, address } } : current);
  };

  const selectPlace = (place: UnitPlaceSelection) => {
    clearError();
    setEdit(current => current ? { ...current, selectedPlace: place,
      expectedPlaceReference: current.expectedPlaceReference === undefined ? placeReference ?? null : current.expectedPlaceReference,
      draft: place.provider !== "google-maps" && place.address
        ? { ...current.draft, address: place.address } : current.draft } : current);
  };

  const chooseImage = (image: OrganizationImage) => {
    clearError();
    setEdit(current => current ? { ...current, image } : current);
    setImagePicker(undefined);
  };
  const pickImage = async (source: "camera" | "library") => {
    if (source === "camera") {
      setImagePicker("camera");
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], exif: false });
      const image = result.assets?.[0];
      if (!result.canceled && image?.uri) {
        chooseImage({ uri: image.uri, mimeType: image.mimeType, width: image.width, height: image.height });
      }
    } catch {
      setImagePicker(undefined);
      showFieldError("Não foi possível selecionar a foto.", "coverUrl");
    }
  };
  const openImagePicker = () => {
    if (usesDesktopProfileImagePicker()) {
      void pickImage("library");
    } else {
      setImagePicker("source");
    }
  };
  const previewSnapshot = profile !== undefined && !loadError ? {
    unitName: data.displayName || unit, whatsapp: data.whatsapp, address: data.address, coverUrl: ownerCover || "",
  } : undefined;
  const preview = !directEdit && mode === "view" ? renderDiscoveryPreview?.(previewSnapshot) : null;

  const closeButton = <Pressable accessibilityRole="button"
    accessibilityLabel="Fechar perfil do local"
    disabled={saving} onPress={close} style={{ width: metrics.touchTarget, height: metrics.touchTarget,
      borderRadius: radius.full, alignItems: "center", justifyContent: "center", backgroundColor: colors.secondaryBg,
      borderColor: colors.border, borderWidth: 1 }}>
    <GoAtletaIcon name="close" color={colors.text} size={metrics.iconSize} />
  </Pressable>;

  const profileCover = showCover && coverUri ? (ownerCover
    ? <Image key={ownerCover} source={{ uri: ownerCover }} resizeMode="cover" accessibilityIgnoresInvertColors accessible
      accessibilityLabel="Foto do local" style={coverStyle} onError={() => setFailedCover(ownerCover)} />
    : <RemoteImage key={coverUri} source={{ uri: coverUri }} contentFit="cover" cachePolicy="none" accessible
      accessibilityLabel="Foto do local no Google Maps" style={coverStyle} onError={() => {
        if (onGooglePhotoError) onGooglePhotoError(coverUri);
        else setFailedCover(coverUri);
      }} />) : null;
  const editAction = showEdit ? <View ref={editActionRef} style={{ alignSelf: "flex-start" }}>
    <Button label="Editar perfil do local" variant="ghost" onPress={startEdit} />
  </View> : null;

  const editImageUri = edit?.image?.uri || (!coverLinkChanged && profile?.coverMediaUrl) ||
    normalizeOrganizationUnitCoverUrl(edit?.draft.coverUrl ?? "");
  const editorLayout = directEdit || mode === "edit";
  const fullScreenEditor = width < 480 && editorLayout;
  const availableHeight = Math.max(180, height - spacing.xxl * 2);
  return <><ModalSheet visible={imagePicker === undefined} onClose={close} position="center" dialogLabel={`Perfil de ${unit}`}
    containerPadding={fullScreenEditor ? 0 : undefined}
    cardStyle={{ width: "100%", maxWidth: editorLayout ? 660 : splitCover ? 840 : 620,
      height: fullScreenEditor ? "100%" : editorLayout ? Math.min(744, availableHeight) : undefined,
      maxHeight: fullScreenEditor ? "100%" : availableHeight,
      backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1,
      borderRadius: fullScreenEditor ? 0 : radius.container, overflow: "hidden", padding: 0, paddingBottom: 0, gap: 0 }}>
    {mode === "edit" && edit ? (
      <OrganizationUnitEditForm unit={unit} organizationName={edit.organizationName} draft={edit.draft}
        savedWhatsApp={edit.baseline.whatsapp}
        imageUri={editImageUri} saving={saving} dirty={dirty} saveDisabled={resolvingPlace} error={error} errorField={errorField}
        tab={tab} onTabChange={setTab} onChange={change}
        onOrganizationNameChange={value => {
          clearError();
          setEdit(current => current ? { ...current, organizationName: value } : current);
        }}
        onPickImage={openImagePicker} onClose={close}
        onCancel={() => void stopEdit(directEdit ? onClose : () => undefined)} onSave={() => void save()}
        renderDiscoveryPreview={renderDiscoveryPreview ? controls => renderDiscoveryPreview(previewSnapshot, controls) : undefined}
        mediaImageChanged={Boolean(edit.image || coverLinkChanged)}
        locationField={canEdit && renderLocationField ? <Fragment key={edit.revision}>{renderLocationField({
          address: edit.draft.address, selection: edit.selectedPlace, onEditAddress: editAddress, onSelectPlace: selectPlace,
          disabled: saving, onResolvingChange: setResolvingPlace,
        })}</Fragment> : undefined}
        linkedAddress={!edit.selectedPlace && linkedAddress ? linkedAddress : undefined}
        linkedAddressAttribution={linkedAddress ? googleAttribution : undefined} />
    ) : directEdit ? <View style={{ padding: spacing.md, paddingRight: spacing.xxl * 2, gap: metrics.gap }}>
      <View style={{ position: "absolute", top: spacing.sm, right: spacing.sm }}>{closeButton}</View>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.titleFontSize, fontWeight: "800" }}>Editar perfil do local</Text>
      <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{unit}</Text>
      {loadError ? <View style={{ alignItems: "flex-start", gap: metrics.gap }}>
        <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{loadError}</Text>
        {onRetry ? <Button label="Tentar novamente" variant="outline" onPress={onRetry} /> : null}
      </View> : <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Carregando perfil…</Text>}
    </View> : <>
    <View style={{ position: "absolute", top: spacing.sm, right: spacing.sm, zIndex: 1 }}>{closeButton}</View>
    <ScrollView ref={scroll} style={{ flexShrink: 1, minHeight: 0 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: splitCover ? "row" : "column", alignItems: "stretch" }}>
        {profileCover ? <View style={splitCover ? { width: "44%", padding: spacing.md, paddingRight: 0 } : undefined}>
          {profileCover}
          {googlePhoto ? <View style={{ paddingHorizontal: splitCover ? 0 : spacing.md, paddingTop: metrics.smallGap,
            flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: metrics.gap }}>
            {googleAttribution}
            {googlePhoto.authors.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap }}>
              {googlePhoto.authors.map(({ name, url }, index) => {
                const style = { color: colors.muted, fontSize: metrics.metadataFontSize };
                return url ? <Link key={`${name}:${index}`} href={url} style={{ ...style, textDecorationLine: "underline" }}>{name}</Link>
                  : <Text key={`${name}:${index}`} style={style}>{name}</Text>;
              })}
            </View> : null}
          </View> : null}
        </View> : null}
        <View style={{ flex: splitCover ? 1 : undefined, minWidth: 0, gap: spacing.md, padding: spacing.md }}>
          <View style={{ gap: metrics.smallGap, paddingRight: splitCover || !showCover ? metrics.touchTarget : 0 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: metrics.smallGap }}>
              <Text ref={titleRef} tabIndex={-1} accessibilityRole="header"
                style={{ flexShrink: 1, fontSize: 26, lineHeight: 32, fontWeight: "900", color: colors.text,
                  fontFamily: Platform.OS === "web" ? typography.display.fontFamily : undefined }}>{unit}</Text>
              {wide ? editAction : null}
            </View>
            {address && (!renderDiscoveryPreview || linkedAddress) ? <View style={{ flexDirection: "row", alignItems: "flex-start", gap: metrics.gap }}>
              <GoAtletaIcon name="location" color={colors.muted} size={metrics.iconSize} />
              <Text style={{ flex: 1, color: colors.muted, fontSize: metrics.bodyFontSize, lineHeight: metrics.bodyLineHeight }}>{address}</Text>
            </View> : null}
          </View>
          {!renderDiscoveryPreview && instagramUrl ? <ProfileLink icon="instagram" label="Instagram" detail={`@${instagram}`} href={instagramUrl} /> : null}
          {!wide ? editAction : null}
          {placeUrl && placeReference && isGeoapifyUnitPlaceReference(placeReference) ? <PlacesAttribution /> : null}
          {(!googlePhoto || !showCover) ? googleAttribution : null}
          {failedCover && failedCover === coverUri ? <Text accessibilityLiveRegion="polite"
            style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>A foto do local está indisponível.</Text> : null}
          {loadError ? <View style={{ gap: metrics.gap, alignItems: "flex-start" }}>
            <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>{loadError}</Text>
            {onRetry ? <Button label="Tentar novamente" variant="outline" onPress={onRetry} /> : null}
          </View> : profile === undefined ?
            <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Carregando perfil…</Text>
            : !data.description && !hasStructure && !hasLocation && !hasContact && !showCover ?
              <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{canEdit ? "Adicione informações sobre a unidade." : "Esta unidade ainda não tem informações de perfil."}</Text> : null}
          {!renderDiscoveryPreview && data.description ? <ProfileSection title="Sobre o local" icon="info">
            <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, lineHeight: metrics.bodyLineHeight }}>{data.description}</Text>
          </ProfileSection> : null}
          {!renderDiscoveryPreview && hasStructure ? <ProfileSection title="Estrutura" icon="volleyballCourt">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap }}>
              {[data.surface, ...data.amenities].filter(Boolean).map((item, index) =>
                <Text key={`${item}:${index}`} style={{ color: colors.text, fontSize: metrics.bodyFontSize, backgroundColor: colors.secondaryBg,
                  borderRadius: radius.internal, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm }}>{item}</Text>)}
            </View>
          </ProfileSection> : null}
          {loadingGoogleContent || googleContentFeedback ? <Text accessibilityLiveRegion="polite"
            style={{ color: googleContentFeedback?.failed ? colors.dangerText : colors.muted, fontSize: metrics.metadataFontSize }}>
            {loadingGoogleContent ? "Consultando Google Maps…" : googleContentFeedback?.message}
          </Text> : null}
        </View>
      </View>
      {preview}
    </ScrollView>
    </>}
  </ModalSheet>
  {imagePicker === "source" ? <ProfileImageSheet visible title="Foto da unidade" closeLabel="Fechar seletor de foto"
    onClose={() => setImagePicker(undefined)}><ProfileImageSources onSelect={source => void pickImage(source)} /></ProfileImageSheet> : null}
  {imagePicker === "camera" ? <WebCameraCaptureModal visible title="Foto da unidade" subtitle="Enquadre o local antes de capturar."
    onClose={() => setImagePicker("source")} onCapture={chooseImage} /> : null}
  </>;
}
