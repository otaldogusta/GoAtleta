// perf-check: ignore-measure -- profile reads hydrated auth state only.
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { TextInput } from "../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../auth/auth";
import { useRole } from "../../auth/role";
import type { SelectableUserRole } from "../../auth/role-types";
import {
  getProfileNameValidationError,
  normalizeProfileName,
  PROFILE_NAME_FALLBACK,
  resolveProfileNameFromMetadata,
} from "../../core/profile-name";
import { markRender } from "../../observability/perf";
import { compactUiMetrics as metrics, radius } from "../../theme/tokens";
import { Pressable } from "../../ui/Pressable";
import { ModalSheet } from "../../ui/ModalSheet";
import { useAppTheme } from "../../ui/app-theme";
import { useConfirmDialog } from "../../ui/confirm-dialog";
import { getFriendlyErrorMessage } from "../../ui/error-messages";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";
import { PersonProfilePage } from "../profiles/PersonProfilePage";
import { FamilyButton, FamilySurface } from "./FamilyUi";
import { GuardianAthleteInvite } from "./GuardianAthleteInvite";

const roleLabel: Record<SelectableUserRole, string> = {
  trainer: "Área profissional",
  student: "Minha jornada",
  family: "Família",
};

export function FamilyProfileScreen() {
  markRender("screen.familyProfile.render.root");
  const router = useRouter();
  const { colors } = useAppTheme();
  const layout = useResponsiveLayout("dashboard");
  const padding = layout.density.cardPadding;
  const { session, signOut, updateProfileName } = useAuth();
  const { confirm } = useConfirmDialog();
  const {
    availableRoles,
    familyContexts,
    selectedFamilyStudent,
    setActiveFamilyStudent,
    setActiveRole,
  } = useRole();
  const otherRoles = availableRoles.filter((role) => role !== "family");
  const [pendingRelationship, setPendingRelationship] = useState<string | null>(null);
  const [relationshipError, setRelationshipError] = useState(false);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const selectionPending = useRef(false);
  const nameSavePending = useRef(false);
  const accountName = resolveProfileNameFromMetadata(session?.user.user_metadata, session?.user.email);
  const activeGuardian = familyContexts.find((context) =>
    context.relationshipId === selectedFamilyStudent?.relationshipId && context.relationshipType === "guardian",
  );

  const switchRole = async (role: SelectableUserRole) => {
    const changed = await setActiveRole(role);
    if (changed) router.replace("/" as never);
  };

  const openRelationship = async (relationshipId: string, studentId: string, canOpenProfile: boolean) => {
    if (selectionPending.current) return;
    if (selectedFamilyStudent?.relationshipId === relationshipId) {
      if (canOpenProfile) router.navigate("/family/athlete");
      return;
    }
    selectionPending.current = true;
    setPendingRelationship(relationshipId);
    setRelationshipError(false);
    try {
      const changed = await setActiveFamilyStudent(studentId);
      setRelationshipError(!changed);
      if (changed && canOpenProfile) router.navigate("/family/athlete");
    } catch {
      setRelationshipError(true);
    } finally {
      selectionPending.current = false;
      setPendingRelationship(null);
    }
  };

  const closeNameEditor = () => {
    if (nameSavePending.current) return;
    if (normalizeProfileName(nameDraft) === accountName) {
      setNameDraft(null);
      return;
    }
    void confirm({
      title: "Descartar alteração?",
      message: "O nome digitado não será salvo.",
      confirmLabel: "Descartar",
      cancelLabel: "Continuar editando",
      tone: "danger",
      onConfirm: () => setNameDraft(null),
    });
  };

  const saveName = async () => {
    if (nameSavePending.current || nameDraft === null) return;
    const issue = getProfileNameValidationError(nameDraft);
    if (issue) {
      setNameError(issue);
      return;
    }
    const name = normalizeProfileName(nameDraft);
    if (name === accountName) return;
    nameSavePending.current = true;
    setSavingName(true);
    setNameError(null);
    try {
      await updateProfileName(name);
      setNameDraft(null);
    } catch (error) {
      setNameError(getFriendlyErrorMessage(error, "Não foi possível atualizar o nome."));
    } finally {
      nameSavePending.current = false;
      setSavingName(false);
    }
  };

  const familyLinks = (
    <View style={{ gap: metrics.gap }}>
      <FamilySurface
        title="Vínculos familiares"
        padding={padding}
        accessory={<FamilyButton label="Vincular outro atleta" onPress={() => router.push({
          pathname: "/pending", params: { returnTo: "/family/profile" },
        })} />}
      >
        {familyContexts.length ? familyContexts.map((context) => {
          const selected = context.relationshipId === selectedFamilyStudent?.relationshipId;
          const canOpenProfile = Boolean(session && context.relationshipType === "guardian" && context.canViewProfile);
          const label = `${context.studentName}, ${context.relationshipLabel}, ${context.organizationName}`;
          const actionLabel = canOpenProfile ? `Abrir perfil de ${label}` : selected ? label : `Acompanhar ${label}`;
          return (
            <Pressable
              key={context.relationshipId}
              accessibilityRole="button"
              accessibilityLabel={selected ? `${actionLabel}, vínculo em uso` : actionLabel}
              accessibilityState={{ busy: pendingRelationship === context.relationshipId }}
              disabled={pendingRelationship !== null || (selected && !canOpenProfile)}
              onPress={() => void openRelationship(context.relationshipId, context.studentId, canOpenProfile)}
              suppressWebHoverFeedback
              disableWebPressScale
              style={({ pressed, hovered }) => ({
                minHeight: metrics.touchTarget,
                flexDirection: "row",
                alignItems: "center",
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.border,
                borderRadius: radius.internal,
                padding: metrics.gap,
                gap: metrics.gap,
                backgroundColor: pressed || hovered ? colors.secondaryBg : colors.card,
              })}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, lineHeight: metrics.bodyLineHeight, fontWeight: "700" }}>
                  {context.studentName}
                </Text>
                <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize, lineHeight: metrics.metadataLineHeight }}>
                  {context.relationshipLabel} · {context.organizationName}
                </Text>
              </View>
              {selected ? <Text style={{ color: colors.successText, fontSize: metrics.metadataFontSize, fontWeight: "700" }}>Em uso</Text> : null}
              <GoAtletaIcon name={selected && !canOpenProfile ? "checkmarkCircle" : "chevronRight"}
                size={metrics.iconSize} color={selected && !canOpenProfile ? colors.successText : colors.muted} />
            </Pressable>
          );
        }) : (
          <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize, lineHeight: metrics.bodyLineHeight }}>
            Nenhum atleta vinculado. Peça um convite à instituição ou use a opção de vincular outro atleta.
          </Text>
        )}
        {relationshipError ? (
          <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>
            Não foi possível trocar de vínculo. Tente novamente.
          </Text>
        ) : null}
      </FamilySurface>
      {activeGuardian ? (
        <FamilySurface padding={padding}>
          <GuardianAthleteInvite
            key={activeGuardian.relationshipId}
            organizationId={activeGuardian.organizationId}
            studentId={activeGuardian.studentId}
          />
        </FamilySurface>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.background }}>
      <PersonProfilePage
        name={accountName || PROFILE_NAME_FALLBACK}
        role="Responsável"
        email={session?.user.email}
        joinedAt={session?.user.created_at}
        joinedLabel="Conta desde"
        density="compact"
        ownProfile
        classes={[]}
        classesTabLabel="Vínculos"
        classesContent={familyLinks}
        summary={false}
        testID="family-own-profile"
        onBack={() => router.navigate("/family/home")}
        onEditProfile={session ? () => { setNameError(null); setNameDraft(accountName); } : undefined}
        settingsContent={
          <View style={{ gap: metrics.gap }}>
            {otherRoles.length ? (
              <FamilySurface title="Alternar perfil" padding={padding}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.smallGap }}>
                  {otherRoles.map((role) => (
                    <FamilyButton key={role} label={roleLabel[role]} onPress={() => void switchRole(role)} />
                  ))}
                </View>
              </FamilySurface>
            ) : null}
            <FamilySurface title="Conta" padding={padding}>
              {session?.user.email ? <Text selectable style={{ color: colors.text, fontSize: metrics.bodyFontSize }}>{session.user.email}</Text> : null}
              <FamilyButton label="Sair da conta" variant="danger" onPress={() => void signOut()} />
            </FamilySurface>
          </View>
        }
      />
      <ModalSheet visible={nameDraft !== null} dialogLabel="Editar meu perfil" onClose={closeNameEditor} position="center"
        cardStyle={{ width: "100%", maxWidth: 440, borderRadius: radius.container, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, padding, gap: metrics.gap }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: metrics.titleFontSize, fontWeight: "700" }}>Editar meu perfil</Text>
        <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Nome completo</Text>
        <View style={{ minHeight: 50, borderRadius: 12, paddingHorizontal: 14, backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.border, justifyContent: "center" }}>
          <TextInput accessibilityLabel="Nome completo" value={nameDraft ?? ""} editable={!savingName}
            onChangeText={(value) => { setNameDraft(value); setNameError(null); }}
            autoCapitalize="words" maxLength={80} returnKeyType="done" onSubmitEditing={() => void saveName()}
            style={{ minHeight: 44, borderRadius: 0, fontSize: metrics.bodyFontSize, color: colors.inputText }} />
        </View>
        {nameError ? <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>{nameError}</Text> : null}
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: metrics.gap }}>
          <FamilyButton label="Cancelar" disabled={savingName} onPress={closeNameEditor} />
          <FamilyButton label="Salvar" variant="primary" loading={savingName}
            disabled={Boolean(getProfileNameValidationError(nameDraft)) || normalizeProfileName(nameDraft) === accountName} onPress={() => void saveName()} />
        </View>
      </ModalSheet>
    </SafeAreaView>
  );
}
