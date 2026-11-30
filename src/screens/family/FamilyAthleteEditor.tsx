import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, BackHandler, Platform, View, useWindowDimensions, type TextInputProps } from "react-native";
import { TextInput } from "../../ui/KeyboardAwareFields";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FamilyAthleteAccessError,
  FamilyAthleteConflictError,
  getFamilyAthleteProfile,
  updateFamilyAthleteProfile,
  type FamilyAthleteFields,
  type FamilyAthleteProfile,
} from "../../api/family-athlete-profile";
import type { FamilyStudentContext } from "../../api/family-access";
import { getFamilyAthletePhotoAccessUrl, uploadFamilyAthletePhoto } from "../../api/student-photo-storage";
import { assertSessionIdentity, getSessionIdentity } from "../../auth/session";
import { registerBrowserPendingEdits } from "../../navigation/browser-pending-edits";
import { registerPendingEditsNavigation } from "../../navigation/pending-edits-navigation";
import { compactUiMetrics as metrics, radius } from "../../theme/tokens";
import { AnimatedFieldDetails } from "../../ui/AnimatedFieldDetails";
import { FloatingSaveBar } from "../../ui/FloatingSaveBar";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { SettingsRow } from "../../ui/SettingsRow";
import { WebCameraCaptureModal } from "../../ui/WebCameraCaptureModal";
import { useAppTheme } from "../../ui/app-theme";
import { useConfirmDialog } from "../../ui/confirm-dialog";
import { GoAtletaIcon, type GoAtletaIconName } from "../../ui/icon-registry";
import { useSaveToast } from "../../ui/save-toast";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";
import { cropProfilePhoto, type ProfilePhotoCrop } from "../../utils/profile-photo";
import { PersonProfilePage } from "../profiles/PersonProfilePage";
import { ProfileImageAction, ProfileImageSheet, ProfileImageSources } from "../profiles/ProfileImageSheet";
import { ProfilePhotoCropEditor } from "../profiles/ProfilePhotoCropEditor";
import { FamilyButton, FamilyEmptyState, FamilySurface } from "./FamilyUi";
import { buildFamilyAthleteChange, validateFamilyAthleteChange } from "./family-athlete-draft";

function Field({ label, ...input }: TextInputProps & { label: string }) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: metrics.smallGap }}>
      <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{label}</Text>
      <View style={{ minHeight: 50, paddingHorizontal: 14, justifyContent: "center", borderRadius: 12,
        borderWidth: 1, borderColor: focused ? colors.primaryBg : colors.border, backgroundColor: colors.inputBg }}>
        <TextInput {...input} accessibilityLabel={label} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          style={{ minHeight: input.multiline ? 66 : 44, borderRadius: 0, color: colors.inputText, fontSize: 14,
            textAlignVertical: input.multiline ? "top" : "center", paddingVertical: input.multiline ? 10 : 0,
            ...(Platform.OS === "web" ? { outlineStyle: "none" } as never : {}) }} />
      </View>
    </View>
  );
}

function HealthSwitch({ label, value, disabled, onChange }: {
  label: string; value: boolean; disabled: boolean; onChange: (value: boolean) => void;
}) {
  const { colors } = useAppTheme();
  return (
    <SettingsRow icon="engagement" iconBg="transparent" label={label} subtitle={value ? "Sim" : "Não"}
      checked={value} onPress={disabled ? undefined : () => onChange(!value)} rightContent={
      <View pointerEvents="none" style={{ width: 44, height: 26, borderRadius: 13, paddingHorizontal: 3,
        justifyContent: "center", alignItems: value ? "flex-end" : "flex-start", borderWidth: 1,
        borderColor: value ? colors.primaryBg : colors.border, backgroundColor: value ? colors.primaryBg : colors.secondaryBg }}>
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: value ? colors.primaryText : colors.muted }} />
      </View>
    } />
  );
}

function ProfileSection({ title, icon, expanded, onToggle, children }: {
  title: string; icon: GoAtletaIconName; expanded: boolean; onToggle: () => void; children: ReactNode;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={{ borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${expanded ? "Recolher" : "Abrir"} ${title}`}
        accessibilityState={{ expanded }} onPress={onToggle} suppressWebHoverFeedback disableWebPressScale
        style={({ pressed, hovered }) => ({ minHeight: metrics.touchTarget, margin: metrics.smallGap, borderRadius: radius.internal,
          paddingHorizontal: metrics.gap, paddingVertical: metrics.smallGap, flexDirection: "row", alignItems: "center", gap: metrics.gap,
          backgroundColor: pressed || hovered ? colors.secondaryBg : "transparent" })}>
        <View style={{ width: metrics.controlHeight, height: metrics.controlHeight, borderRadius: radius.full,
          alignItems: "center", justifyContent: "center", backgroundColor: colors.successBg }}>
          <GoAtletaIcon name={icon} size={metrics.iconSize} color={colors.primaryBg} />
        </View>
        <Text style={{ flex: 1, color: colors.text, fontWeight: "800", fontSize: metrics.bodyFontSize, lineHeight: metrics.bodyLineHeight }}>{title}</Text>
        <GoAtletaIcon name={expanded ? "chevronUp" : "chevronForward"} size={metrics.secondaryIconSize} color={colors.text} />
      </Pressable>
      <AnimatedFieldDetails open={expanded}>
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, padding: 12, gap: metrics.gap }}>{children}</View>
      </AnimatedFieldDetails>
    </View>
  );
}

type PhotoDraft = { uri: string; uploaded?: string };

function releasePhoto(uri: string | null | undefined) {
  if (Platform.OS === "web" && uri?.startsWith("blob:")) URL.revokeObjectURL(uri);
}

export function FamilyAthleteEditor({ relationship, onClose, onSaved }: {
  relationship: FamilyStudentContext; onClose: () => void; onSaved: () => void;
}) {
  const { colors } = useAppTheme();
  const navigation = useNavigation();
  const responsiveLayout = useResponsiveLayout("dashboard");
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { confirm } = useConfirmDialog();
  const { showSaveToast } = useSaveToast();
  const { relationshipId, organizationId, studentId } = relationship;
  const [identity] = useState(getSessionIdentity);
  const mounted = useRef(false);
  const busy = useRef(false);
  const allowNavigation = useRef(false);
  const galleryRequest = useRef(0);
  const stagedUri = useRef<string | null>(null);
  const [profile, setProfile] = useState<FamilyAthleteProfile | null>(null);
  const [draft, setDraft] = useState<FamilyAthleteFields | null>(null);
  const [photo, setPhoto] = useState<{ reference: string; url: string | null } | null>(null);
  const [stagedPhoto, setStagedPhoto] = useState<PhotoDraft | null>(null);
  const [pickedPhoto, setPickedPhoto] = useState<string | null>(null);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [showSources, setShowSources] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [tab, setTab] = useState("overview");
  const [section, setSection] = useState<"personal" | "health" | null>("personal");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [denied, setDenied] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const assertCurrent = useCallback(() => {
    assertSessionIdentity(identity);
    if (!mounted.current || !identity.userId) throw new FamilyAthleteAccessError();
  }, [identity]);

  const signPhoto = useCallback((reference: string | null) => {
    if (!reference) return;
    void getFamilyAthletePhotoAccessUrl(reference, { organizationId, studentId, assertCurrent })
      .then(url => {
        assertCurrent();
        setPhoto({ reference, url });
      }).catch(() => undefined);
  }, [organizationId, studentId, assertCurrent]);

  const clearStagedPhoto = useCallback(() => {
    releasePhoto(stagedUri.current);
    stagedUri.current = null;
    setStagedPhoto(null);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setConflict(false);
    setDenied(false);
    setProfile(null);
    setDraft(null);
    setPhoto(null);
    clearStagedPhoto();
    try {
      const data = await getFamilyAthleteProfile({ relationshipId, organizationId, studentId }, assertCurrent);
      assertCurrent();
      setProfile(data);
      setDraft(data);
      signPhoto(data.photo_url);
    } catch (cause) {
      if (!mounted.current) return;
      setDenied(cause instanceof FamilyAthleteAccessError);
      setError(cause instanceof FamilyAthleteAccessError
        ? "O vínculo não tem acesso a este cadastro."
        : "Não foi possível carregar o cadastro. Tente novamente.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [relationshipId, organizationId, studentId, assertCurrent, clearStagedPhoto, signPhoto]);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    void Promise.resolve().then(() => {
      if (current) return load();
    });
    return () => {
      current = false;
      mounted.current = false;
      releasePhoto(stagedUri.current);
    };
  }, [load]);

  const change = profile && draft ? buildFamilyAthleteChange(profile, draft) : null;
  const dirty = Boolean(stagedPhoto || (change && Object.keys(change.patch).length));
  const validationError = change ? validateFamilyAthleteChange(change.patch) : null;
  const setField = <K extends keyof FamilyAthleteFields>(key: K, value: FamilyAthleteFields[K]) => {
    allowNavigation.current = false;
    setDraft(current => current ? { ...current, [key]: value } : current);
    setError(null);
  };

  const closeImage = () => {
    if (busy.current) return;
    galleryRequest.current += 1;
    setPhotoSheetOpen(false);
    setPickedPhoto(null);
    setShowSources(false);
    setPhotoError(null);
  };

  const leave = useCallback((navigate: () => void) => {
    if (busy.current) return;
    if (!dirty) { navigate(); return; }
    void confirm({ title: "Descartar alterações?", message: "As mudanças no cadastro serão descartadas.",
      confirmLabel: "Descartar", cancelLabel: "Continuar editando", tone: "danger", onConfirm: () => {
        setDraft(profile);
        clearStagedPhoto();
        setError(null);
        setConflict(false);
        allowNavigation.current = true;
        navigate();
      } });
  }, [clearStagedPhoto, confirm, dirty, profile]);

  useFocusEffect(useCallback(() => { allowNavigation.current = false; }, []));
  useFocusEffect(useCallback(() => {
    const releasePrimary = registerPendingEditsNavigation(leave);
    const protectBrowser = Platform.OS === "web" && (dirty || saving);
    const releaseBrowser = protectBrowser ? registerBrowserPendingEdits(leave) : undefined;
    const hardwareBack = Platform.OS === "android" && (dirty || saving)
      ? BackHandler.addEventListener("hardwareBackPress", () => {
        leave(onClose);
        return true;
      })
      : undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    if (protectBrowser) window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      releasePrimary();
      releaseBrowser?.();
      hardwareBack?.remove();
      if (protectBrowser) window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty, saving, leave, onClose]));
  usePreventRemove(dirty || saving, ({ data }) => {
    const navigate = () => navigation.dispatch(data.action);
    if (allowNavigation.current) navigate();
    else leave(navigate);
  });

  const pickPhoto = async (source: "camera" | "library") => {
    setPhotoError(null);
    if (source === "camera") {
      setShowCamera(true);
      return;
    }
    const request = ++galleryRequest.current;
    try {
      if (Platform.OS !== "web") {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (request !== galleryRequest.current) return;
        if (!permission.granted) { setPhotoError("Permita o acesso à galeria para escolher uma foto."); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 0.85 });
      assertCurrent();
      const asset = result.assets?.[0];
      if (request === galleryRequest.current && !result.canceled && asset?.uri) setPickedPhoto(asset.uri);
    } catch {
      if (mounted.current && request === galleryRequest.current) setPhotoError("Não foi possível selecionar a foto.");
    }
  };

  const applyCrop = async (crop: ProfilePhotoCrop) => {
    if (!pickedPhoto || busy.current) return;
    busy.current = true;
    setSaving(true);
    setPhotoError(null);
    let uri: string | null = null;
    try {
      uri = await cropProfilePhoto(pickedPhoto, crop);
      assertCurrent();
      allowNavigation.current = false;
      releasePhoto(stagedUri.current);
      stagedUri.current = uri;
      setStagedPhoto({ uri });
      setPickedPhoto(null);
      setShowSources(false);
      setPhotoSheetOpen(false);
    } catch {
      releasePhoto(uri);
      if (mounted.current) setPhotoError("Não foi possível preparar a foto. Tente outra imagem.");
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const save = async () => {
    if (!profile || !draft || !change || !dirty || conflict || denied || busy.current) return;
    if (validationError) { setTab("settings"); setSection("personal"); return; }
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const patch = { ...change.patch };
      const expected = { ...change.expected };
      if (stagedPhoto) {
        const uploaded = stagedPhoto.uploaded ?? await uploadFamilyAthletePhoto({ organizationId, studentId, uri: stagedPhoto.uri, assertCurrent });
        setStagedPhoto({ ...stagedPhoto, uploaded });
        patch.photo_url = uploaded;
        expected.photo_url = profile.photo_url;
      }
      const updated = await updateFamilyAthleteProfile({ relationshipId, organizationId, studentId }, patch, expected, assertCurrent);
      assertCurrent();
      setProfile(updated);
      setDraft(updated);
      if (updated.photo_url !== profile.photo_url) {
        setPhoto(null);
        signPhoto(updated.photo_url);
      }
      clearStagedPhoto();
      showSaveToast({ message: "Perfil atualizado.", variant: "success" });
      onSaved();
    } catch (cause) {
      if (!mounted.current) return;
      if (cause instanceof FamilyAthleteConflictError) {
        setConflict(true);
        setError("O cadastro mudou enquanto você editava. Recarregue os dados para continuar.");
      } else if (cause instanceof FamilyAthleteAccessError) {
        setDenied(true);
        setProfile(null);
        setDraft(null);
        setPhoto(null);
        clearStagedPhoto();
        setError("O vínculo não tem mais acesso a este cadastro.");
      } else setError("Não foi possível salvar o cadastro. Tente novamente.");
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const photoUri = stagedPhoto?.uri ?? (photo && draft?.photo_url === photo.reference ? photo.url : null);
  const pendingSaveSpace = dirty ? 64 : 0;
  const errorMessage = error ?? validationError;
  const status = errorMessage ? (
    <FamilySurface padding={responsiveLayout.density.cardPadding}>
      <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>{errorMessage}</Text>
      {conflict ? <FamilyButton label="Recarregar cadastro" onPress={() => void load()} /> : null}
    </FamilySurface>
  ) : null;
  const settings = profile && draft ? (
    <View style={{ gap: responsiveLayout.density.pageGap, paddingBottom: pendingSaveSpace }}>
      {status}
      <ProfileSection title="Dados pessoais" icon="personSolid" expanded={section === "personal"}
        onToggle={() => setSection(current => current === "personal" ? null : "personal")}>
        <Field label="Nome do atleta" value={draft.name} maxLength={160} editable={!saving} autoCapitalize="words"
          onChangeText={value => setField("name", value)} />
        <Field label="Telefone do atleta" value={draft.phone ?? ""} maxLength={40} editable={!saving} keyboardType="phone-pad"
          onChangeText={value => setField("phone", value)} />
      </ProfileSection>
      <ProfileSection title="Saúde" icon="engagement" expanded={section === "health"}
        onToggle={() => setSection(current => current === "health" ? null : "health")}>
        {profile.can_manage_health ? (
          <>
            <HealthSwitch label="Condição de saúde" value={draft.health_issue === true} disabled={saving} onChange={value => setField("health_issue", value)} />
            <AnimatedFieldDetails open={draft.health_issue === true}>
              <Field label="Detalhes da condição" value={draft.health_issue_notes ?? ""} maxLength={2000} editable={!saving} multiline onChangeText={value => setField("health_issue_notes", value)} />
            </AnimatedFieldDetails>
            <HealthSwitch label="Usa medicamentos" value={draft.medication_use === true} disabled={saving} onChange={value => setField("medication_use", value)} />
            <AnimatedFieldDetails open={draft.medication_use === true}>
              <Field label="Detalhes dos medicamentos" value={draft.medication_notes ?? ""} maxLength={2000} editable={!saving} multiline onChangeText={value => setField("medication_notes", value)} />
            </AnimatedFieldDetails>
            <Field label="Observações de saúde" value={draft.health_observations ?? ""} maxLength={2000} editable={!saving} multiline onChangeText={value => setField("health_observations", value)} />
          </>
        ) : <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>A instituição pode liberar o acesso a esses dados no vínculo.</Text>}
      </ProfileSection>
    </View>
  ) : undefined;
  const className = profile && relationship.canViewAgenda ? relationship.className : null;
  const overview = loading ? (
    <ActivityIndicator accessibilityLabel="Carregando cadastro" color={colors.successText} />
  ) : !profile ? (
    <FamilyEmptyState icon="profile" title={denied ? "Acesso ao cadastro indisponível" : "Cadastro indisponível"}
      description={error ?? "Tente novamente para carregar o cadastro."}
      action={denied ? undefined : <FamilyButton label="Tentar novamente" onPress={() => void load()} />} />
  ) : status || className ? (
    <View style={{ gap: responsiveLayout.density.pageGap, paddingBottom: pendingSaveSpace }}>
      {status}
      {className ? (
        <FamilySurface padding={responsiveLayout.density.cardPadding}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: "800", fontSize: metrics.bodyFontSize }}>Turma atual</Text>
          <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{className}</Text>
        </FamilySurface>
      ) : null}
    </View>
  ) : null;

  const removePhoto = () => {
    void confirm({ title: "Remover foto", message: "Quer remover a foto do atleta?", confirmLabel: "Remover",
      cancelLabel: "Cancelar", tone: "danger", onConfirm: () => {
        clearStagedPhoto();
        setField("photo_url", null);
        closeImage();
      } });
  };

  return (
    <>
      <PersonProfilePage
        pageTitle="Perfil do atleta"
        context="Família"
        testID="family-athlete-profile"
        density="compact"
        name={profile?.name ?? relationship.studentName}
        role="Atleta"
        organizationName={relationship.organizationName}
        photoUri={photoUri}
        aboutItems={[
          { label: "Instituição", value: relationship.organizationName },
          { label: "Telefone", value: profile?.phone },
        ]}
        classes={[]}
        showClassesTab={false}
        classesContent={false}
        summary={false}
        overviewContent={overview}
        allowDelegatedSettings
        settingsContent={settings}
        selectedTab={tab}
        onTabChange={setTab}
        onBack={() => leave(onClose)}
        onEditProfile={profile ? () => { setTab("settings"); setSection("personal"); } : undefined}
        onEditPhoto={profile ? () => { if (!busy.current) setPhotoSheetOpen(true); } : undefined}
      />
      <FloatingSaveBar visible={Boolean(profile && dirty) && !photoSheetOpen && !showCamera}
        label="Salvar alterações" disabled={Boolean(validationError) || conflict} loading={saving} loadingLabel="Salvando…"
        onPress={() => void save()} bottom={responsiveLayout.usesWorkspaceShell ? 18 : insets.bottom + 84} />
      <ProfileImageSheet visible={photoSheetOpen && !showCamera} dialogLabel="Foto do atleta"
        title={pickedPhoto ? "Ajustar foto" : "Foto do atleta"} closeLabel="Fechar foto do atleta" onClose={closeImage} busy={saving}
        actions={!pickedPhoto && (stagedPhoto || draft?.photo_url) ? <>
          {photoUri ? <ProfileImageAction label="Editar foto" icon="pencil" expanded={showSources}
            onPress={() => { setPhotoError(null); setShowSources(current => !current); }} /> : null}
          <ProfileImageAction label="Remover foto" icon="trash" danger onPress={removePhoto} />
        </> : null}>
        {photoError ? <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>{photoError}</Text> : null}
        {pickedPhoto ? <ProfilePhotoCropEditor key={pickedPhoto} uri={pickedPhoto} saving={saving} saveLabel="Aplicar recorte"
          onCancel={closeImage} onSave={crop => void applyCrop(crop)} />
          : showSources || !photoUri ? <ProfileImageSources disabled={saving} onSelect={source => void pickPhoto(source)} />
          : <Image source={photoUri} contentFit="contain" accessible accessibilityLabel="Foto atual do atleta"
            style={{ width: "100%", height: Math.min(360, Math.max(120, height * 0.65)), borderRadius: radius.internal, backgroundColor: colors.secondaryBg }} />}
      </ProfileImageSheet>
      <WebCameraCaptureModal visible={showCamera} title="Foto do atleta" initialFacing="back" onClose={() => setShowCamera(false)}
        onCapture={({ uri }) => { setShowCamera(false); setPickedPhoto(uri); }} />
    </>
  );
}
