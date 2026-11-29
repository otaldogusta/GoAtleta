import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import {
  emptyOrganizationBranding, getOrganizationBranding, isOrganizationBrandingUnavailable, saveOrganizationBranding,
  type OrganizationBranding, type OrganizationImage, type OrganizationImageKind,
} from "../../db/organization-branding";
import { compactUiMetrics as metrics, radius } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { OperationalText as Text } from "../../ui/OperationalText";
import { useAppTheme } from "../../ui/app-theme";
import { useSaveToast } from "../../ui/save-toast";
import { WebCameraCaptureModal } from "../../ui/WebCameraCaptureModal";
import { ProfileImageAction, ProfileImageSheet, ProfileImageSources } from "../profiles/ProfileImageSheet";
import { usesDesktopProfileImagePicker } from "../profiles/profile-image-source";

export function useOrganizationBranding(organizationId: string, visible: boolean) {
  const [loaded, setLoaded] = useState<{ id: string; value: OrganizationBranding }>();
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ organizationId, visible, attempt }), [organizationId, visible, attempt]);
  const [failure, setFailure] = useState<{ request: typeof request; unavailable: boolean }>();
  useEffect(() => {
    if (!request.visible) return;
    let current = true;
    void getOrganizationBranding(request.organizationId).then(value => {
      if (current) setLoaded({ id: request.organizationId, value });
    }, error => {
      if (current) setFailure({ request, unavailable: isOrganizationBrandingUnavailable(error) });
    });
    return () => { current = false; };
  }, [request]);
  const error = failure?.request === request ? failure : undefined;
  return {
    value: loaded?.id === organizationId ? loaded.value : emptyOrganizationBranding,
    ready: loaded?.id === organizationId && !error,
    error: error ? (error.unavailable
      ? "A edição de imagens ainda não está disponível neste ambiente."
      : "Não foi possível carregar as imagens da instituição.") : "",
    canRetry: Boolean(error && !error.unavailable),
    retry: () => setAttempt(value => value + 1),
    onSaved: (value: OrganizationBranding) => setLoaded({ id: organizationId, value }),
  };
}

export function OrganizationBrandingEditor({ organizationId, kind, branding, onClose, initialImage, initialError }: {
  organizationId: string;
  kind: OrganizationImageKind;
  branding: ReturnType<typeof useOrganizationBranding>;
  onClose: () => void;
  initialImage?: OrganizationImage;
  initialError?: string;
}) {
  const { colors } = useAppTheme();
  const { showSaveToast } = useSaveToast();
  const [draft, setDraft] = useState<OrganizationImage | null | undefined>(initialImage);
  const [error, setError] = useState(initialError ?? "");
  const [saving, setSaving] = useState(false);
  const [camera, setCamera] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [conflict, setConflict] = useState(false);
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isCover = kind === "cover";
  const label = isCover ? "capa" : "foto";
  const title = isCover ? "Capa da instituição" : "Foto da instituição";
  const savedUri = isCover ? branding.value.coverUrl : branding.value.avatarUrl;
  const hasSavedImage = isCover ? branding.value.hasCover : branding.value.hasAvatar;
  const previewUri = draft === undefined ? savedUri : draft?.uri;
  const close = () => { if (!busy.current) onClose(); };
  const selectImage = (image: OrganizationImage) => {
    if (!mounted.current) return;
    setError("");
    setDraft(image);
  };
  const pick = async (source: "camera" | "library") => {
    if (source === "camera") {
      setError("");
      setCamera(true);
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], exif: false });
      const image = result.assets?.[0];
      if (!result.canceled && image?.uri) {
        selectImage({ uri: image.uri, mimeType: image.mimeType, width: image.width, height: image.height });
      }
    } catch {
      if (mounted.current) setError("Não foi possível selecionar a imagem.");
    }
  };
  const save = async () => {
    if (!branding.ready || draft === undefined || busy.current || conflict) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const value = await saveOrganizationBranding(organizationId, kind, draft, branding.value.revision);
      if (!mounted.current) return;
      branding.onSaved(value);
      const previewAvailable = isCover ? value.coverUrl : value.avatarUrl;
      showSaveToast({ variant: "success", message: draft && !previewAvailable ? "Imagem salva. A prévia está indisponível."
        : isCover ? "Capa atualizada." : "Foto atualizada." });
      onClose();
    } catch (cause) {
      if (!mounted.current) return;
      const changed = cause instanceof Error && /\b40001\b/.test(cause.message);
      setConflict(changed);
      setError(changed ? "A imagem foi alterada em outra sessão. Reabra a edição para atualizar."
        : cause instanceof Error && /^(Escolha |Não foi possível (ler|enviar|processar))/.test(cause.message)
          ? cause.message : "Não foi possível salvar a imagem. Tente novamente.");
      if (changed) branding.retry();
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const editing = draft !== undefined;
  const disabled = saving || !branding.ready || conflict;
  const sourceListVisible = !editing && (showSources || !hasSavedImage);
  const preview = previewUri && !sourceListVisible ? <Image source={{ uri: previewUri }}
    testID={isCover ? "organization-cover-preview" : undefined}
    accessibilityLabel={isCover ? "Prévia da capa da instituição" : undefined} accessible={isCover || undefined}
    style={{ width: "100%", height: 240, borderRadius: radius.internal, backgroundColor: colors.secondaryBg }}
    contentFit="contain" cachePolicy="memory" /> : null;

  return <>
    <ProfileImageSheet title={editing ? (draft ? `Prévia da ${label}` : `Remover ${label}`) : title}
      dialogLabel={title} closeLabel={isCover ? "Fechar capa da instituição" : "Fechar foto da instituição"}
      visible={!camera} onClose={close} busy={saving}
      actions={hasSavedImage && !editing ? <>
        <ProfileImageAction label={isCover ? "Alterar capa" : `Editar ${label}`} icon="pencil" expanded={showSources} disabled={disabled}
          onPress={() => {
            setError("");
            if (isCover && usesDesktopProfileImagePicker()) void pick("library");
            else setShowSources(value => !value);
          }} />
        <ProfileImageAction label={`Remover ${label}`} icon="trash" danger disabled={disabled}
          onPress={() => { setError(""); setDraft(null); }} />
      </> : undefined}>
      {branding.error || error ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{branding.error || error}</Text> : null}
      {branding.canRetry ? <Button label="Tentar novamente" variant="outline" onPress={branding.retry} /> : null}
      {sourceListVisible ? <ProfileImageSources disabled={disabled} onSelect={source => void pick(source)} /> : preview}
      {!editing && !sourceListVisible && !savedUri ? <Text style={{ color: colors.muted }}>Prévia indisponível.</Text> : null}
      {editing ? <>
        <Text style={{ color: colors.muted }}>{draft ? "A imagem aparece na busca para pessoas logadas."
          : "O perfil voltará a usar a imagem padrão."}</Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: metrics.gap }}>
          <Button label="Cancelar" variant="ghost" disabled={saving} onPress={() => {
            if (initialImage) close();
            else { setDraft(undefined); setError(""); }
          }} />
          <Button label="Salvar imagem" disabled={disabled} loading={saving} onPress={() => void save()} />
        </View>
      </> : null}
    </ProfileImageSheet>
    {camera ? <WebCameraCaptureModal visible title={title} subtitle="Enquadre a imagem antes de capturar."
      onClose={() => setCamera(false)} onCapture={image => { selectImage(image); setCamera(false); }} /> : null}
  </>;
}
