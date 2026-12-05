import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(__dirname, "../../..");

describe("profile unsaved feedback", () => {
  const source = fs.readFileSync(path.join(repoRoot, "app/profile.tsx"), "utf8");

  it("switches cards without confirming or discarding the shared draft", () => {
    const toggle = source.slice(source.indexOf("const toggleMobileSection"), source.indexOf("const profileMutationInFlight"));
    expect(toggle).toContain("setExpandedSection((current)");
    expect(toggle).not.toContain("confirm(");
    expect(toggle).not.toContain(".discard()");
  });

  it("uses one save action per presentation for both personal and modality changes", () => {
    expect(source.match(/<FloatingSaveBar/g)).toHaveLength(1);
    expect(source).toContain('(mobileProfileHasChanges || mobileSportsHasChanges || athleteModalities.dirty)');
    expect(source).not.toContain('<Button label={athleteModalities.saving');
    expect(source).toContain('const profileFormSaving = savingMobileProfile || athleteModalities.saving;');
    expect(source).toContain('const profileSaveBar = !editingOwnProfile ? (');
    expect(source).toContain('<ProfileEditorSaveButton saving={profileFormSaving} disabled={!profileFormDirty || profileFormDisabled}');
    expect(source).not.toContain(': "Salvar posições"');
  });

  it("does not show a warning toast merely because a field was edited", () => {
    expect(source).not.toContain("previousMobileDirtyRef");
    expect(source).not.toContain('message: "Você tem alterações não salvas.",');
  });

  it("still confirms before abandoning an edited profile", () => {
    expect(source).toContain('title: "Sair sem salvar?"');
    expect(source).toContain('message: "Você tem alterações não salvas no perfil."');
    expect(source).toContain('window.addEventListener("beforeunload", handleBeforeUnload)');
    expect(source).toContain('confirmLabel: "Descartar alterações"');
    expect(source).toContain('setMobileGuardianNameDraft(mobileProfileBaseline.guardianName)');
    expect(source).toContain('setMobileHealthObservationsDraft(mobileSportsBaseline.healthObservations)');
    expect(source).toContain('athleteModalities.discard()');
    expect(source).toContain('settingsPage || inlineProfile ? <ProfileSettingsNavigationGuard');
    expect(source).not.toContain('onBack={leaveMobileProfile}');
  });

  it("reveals the unsaved guardian card after continuing and clears its hint on edits", () => {
    expect(source).toContain('pendingMessage={pendingNoticeFor("guardian")}');
    expect(source).toContain('setMobileExpandedSection(section)');
    expect(source).toContain('pendingProfileNotice?.[section]?.snapshot === pendingCardSnapshot(section)');
    expect(source).toContain('Object.entries(pendingCardFields)');
    expect(source).toContain('`Não salvo: ${changed.join(", ")}.`');
    expect(source).toContain('bottom={responsiveLayout.isMobile ? insets.bottom + 104 : 18}');
  });

  it("shows the web save action as a floating control only after a real edit", () => {
    expect(source).toContain('import { FloatingSaveBar } from "../src/ui/FloatingSaveBar";');
    expect(source).toContain('Platform.OS === "web"');
    expect(source).toContain('mobileExpandedSection === "personal"');
    expect(source).toContain('(mobileProfileHasChanges || mobileSportsHasChanges || athleteModalities.dirty)');
    expect(source).toContain('? "Revise os dados informados"');
    expect(source).toContain(': "Salvar alterações"}');
  });

  it("prefers the confirmed account phone and marks it verified only when it matches the displayed number", () => {
    expect(source).toContain("resolvePhoneDraft(authenticatedPhone || student?.phone)");
    expect(source).toContain("const authenticatedPhone = getConfirmedPhone(session?.user);");
    expect(source).toContain("const verifiedPhoneE164 = authenticatedPhone;");
    expect(source).toContain("mobilePhoneE164 && verifiedPhoneE164 && mobilePhoneE164 === verifiedPhoneE164");
    expect(source).toContain('accessibilityLabel="Remover número de celular"');
    expect(source).toContain('<GoAtletaIcon name="trash"');
    expect(source).toContain('"O número atual será desvinculado da conta. Depois, você poderá cadastrar outro."');
  });

  it("enables phone verification through WhatsApp without presenting it as SMS", () => {
    expect(source).toContain("const phoneVerificationEnabled = true;");
    expect(source).toContain("setShowPhoneVerificationModal(true)");
    expect(source).toContain('"Validar celular pelo WhatsApp"');
    expect(source).toContain("Digite o código recebido pelo WhatsApp.");
    expect(source.match(/accessibilityLabel="Código de confirmação do celular"/g)).toHaveLength(1);
    expect(source).toContain("visible={showPhoneVerificationModal && phoneVerificationRequested}");
    expect(source).toContain("setShowPhoneVerificationModal(false)");
    expect(source).not.toContain("Código enviado por SMS.");
  });

  it("keeps the country flag selector in student and professional phone fields", () => {
    expect(source.match(/accessibilityLabel="Selecionar código do país"/g)).toHaveLength(2);
    expect(source.match(/<CountryFlagIcon isoCode=\{mobileCountryIso\}/g)).toHaveLength(2);
    expect(source).not.toContain('accessibilityLabel="Código do país"');
  });

  it("uses the shared responsive profile sections for the professional profile", () => {
    expect(source).toContain('title="Preferências"');
    expect(source).toContain('title="Conta e segurança"');
    expect(source).toContain('title="Integrações"');
    expect(source).toContain('<ProfileToggle enabled={notificationsEnabled} />');
    expect(source).toContain('<ProfileToggle enabled={mode === "dark"} />');
  });

  it("reuses the complete account and security card across profile types", () => {
    expect(source).toContain("const accountSecuritySectionContent = (fieldMinHeight?: number) => (");
    expect(source.match(/\{\(\) => accountSecuritySectionContent\(desktop(?:Settings|Staff)FieldMinHeight\)\}/g)).toHaveLength(2);
    expect(source).toContain("<SecurityContactFields");
    expect(source).toContain('label="Nova senha"');
    expect(source).toContain('label="Confirmar nova senha"');
    expect(source).not.toContain('subtitle="E-mail, contato de segurança e senha"');
  });

  it("opens personal data in the dedicated editor and handles Android back before route navigation", () => {
    expect(source).toContain('testID={editingOwnProfile ? "profile-editor" : "profile-settings-page"}');
    expect(source.match(/onEditProfile=\{openProfileEditor\}/g)).toHaveLength(2);
    expect(source).toContain('BackHandler.addEventListener("hardwareBackPress", () => {\n      closeProfileEditorHandler.current?.();\n      return true;');
    expect(source).toMatch(/const closeProfileEditor = \(\) => confirmLeaveProfileChanges\(\(\) => \{[\s\S]*?setProfileEditorOpen\(false\)/);
    expect(source).toContain('<ProfileEditorTabs tabs={isStudentMobileProfile ? athleteEditorTabs : staffEditorTabs}');
  });

  it("keeps personal data, address and account security in the staff editor and app preferences in settings", () => {
    const tabs = source.match(/const staffEditorTabs = \[([\s\S]*?)\];/)?.[1] ?? "";
    expect(tabs).toMatch(/ownProfileTab\("personal", "Dados pessoais"\)[\s\S]*addressEditorTab[\s\S]*ownProfileTab\("account", "Conta e segurança"\)/);
    expect(source).toContain('const addressEditorTab = ownProfileTab("address", "Endereço")');
    expect(source).toMatch(/<OwnProfileEditorPanel editorKey="address" title="Endereço" keepMounted[\s\S]*?<PostalAddressField/);
    expect(source).toMatch(/\{editingOwnProfile \? addressEditorPanel : null\}[\s\S]*?title="Conta e segurança"/);
    expect(source).toMatch(/\{editingOwnProfile \? null : <>\s*<MobileProfileSection\s+icon="management"\s+title="Preferências"/);
    expect(source).toContain('expanded={professionalSettingsExpandedSection === "integrations"}');

    const start = source.indexOf("const selectProfileEditorSection = ");
    const switchTab = source.slice(start, source.indexOf("const closeProfileEditor = ", start));
    expect(switchTab).toContain("setProfessionalExpandedSection(section)");
    expect(switchTab).not.toMatch(/confirm|discard|reset/i);
  });

  it("embeds the student form without repeating the profile identity", () => {
    const studentProfile = source.slice(
      source.indexOf("{isStudentMobileProfile ? ("),
      source.indexOf('maxWidth: 1168', source.indexOf("{isStudentMobileProfile ? (")),
    );

    expect(studentProfile).not.toContain('key="student-identity"');
    expect(studentProfile).toContain('key="student-settings"');
    expect(studentProfile).not.toContain("maxWidth: responsiveLayout.isMobile ? undefined : 760");
  });

  it("validates supplied values without requiring empty profile fields", () => {
    expect(source).not.toContain("(obrigatório)");
    expect(source).toContain("!mobileBirthDraft.trim() || parseStudentBirthDate(mobileBirthDraft)");
    expect(source).toContain("if (!mobilePhoneDraft.trim()) return null;");
    expect(source).not.toContain("Os demais dados são opcionais.");
    expect(source).toContain('message: "Revise os campos inválidos destacados."');
    expect(source).toContain("mobileRequiredValidationAttempted && mobileProfileHasRequiredErrors");
    expect(source).toContain('"Revise os dados informados"');
    expect(source).toContain("validateCpf(mobileCpfDraft)");
    expect(source).toContain("<FloatingFieldError message={fieldError} />");
    expect(source).toContain("setMobileExpandedSection(\"personal\")");
    expect(source).not.toContain('Alert.alert(\n        "Complete os dados obrigatórios"');
  });
});
