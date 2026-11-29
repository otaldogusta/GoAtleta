import type { FamilyAthleteProfile } from "../../../api/family-athlete-profile";
import { buildFamilyAthleteChange, validateFamilyAthleteChange } from "../family-athlete-draft";

const profile: FamilyAthleteProfile = {
  relationship_id: "relationship-a", organization_id: "org-a", student_id: "student-a",
  name: "Maria Atleta", phone: "(41) 99999-0000", photo_url: null, can_manage_health: true,
  health_issue: true, health_issue_notes: "Observação do cadastro", medication_use: false,
  medication_notes: null, health_observations: null,
};

describe("cadastro do atleta no vínculo familiar", () => {
  it("envia apenas os campos alterados com a versão em que a edição começou", () => {
    expect(buildFamilyAthleteChange(profile, { ...profile, name: "  Maria   Silva " })).toEqual({
      patch: { name: "Maria Silva" }, expected: { name: "Maria Atleta" },
    });
    expect(buildFamilyAthleteChange(profile, { ...profile, phone: "" })).toEqual({
      patch: { phone: "" }, expected: { phone: "(41) 99999-0000" },
    });
  });

  it("fecha a edição de saúde quando o vínculo não a permite", () => {
    expect(buildFamilyAthleteChange({ ...profile, can_manage_health: false }, {
      ...profile, health_issue: false, health_observations: "Observação nova",
    })).toEqual({ patch: {}, expected: {} });
  });

  it("limpa o detalhe ao desligar a condição, preservando a comparação da nota", () => {
    expect(buildFamilyAthleteChange(profile, { ...profile, health_issue: false })).toEqual({
      patch: { health_issue: false, health_issue_notes: null },
      expected: { health_issue: true, health_issue_notes: "Observação do cadastro" },
    });
  });

  it("valida contato editado com DDD e aceita limpar o telefone", () => {
    expect(validateFamilyAthleteChange({ phone: "1-2" })).toBeTruthy();
    expect(validateFamilyAthleteChange({ phone: "+55 (41) 99999-0000" })).toBeNull();
    expect(validateFamilyAthleteChange({ phone: "" })).toBeNull();
  });
});
