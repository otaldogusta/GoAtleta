import type { FamilyAthleteFields, FamilyAthletePatch, FamilyAthleteProfile } from "../../api/family-athlete-profile";
import { normalizeProfileName } from "../../core/profile-name";

export function buildFamilyAthleteChange(profile: FamilyAthleteProfile, draft: FamilyAthleteFields) {
  const patch: FamilyAthletePatch = {};
  const expected: FamilyAthletePatch = {};
  const add = <K extends keyof FamilyAthleteFields>(key: K, value: FamilyAthleteFields[K]) => {
    if (value === profile[key]) return;
    patch[key] = value;
    expected[key] = profile[key];
  };
  if (draft.name !== profile.name) add("name", normalizeProfileName(draft.name));
  if (draft.phone !== profile.phone) add("phone", draft.phone?.trim() ?? "");
  add("photo_url", draft.photo_url);
  if (profile.can_manage_health) {
    add("health_issue", draft.health_issue);
    add("medication_use", draft.medication_use);
    if (draft.health_issue !== profile.health_issue || draft.health_issue_notes !== profile.health_issue_notes) {
      const value = draft.health_issue ? draft.health_issue_notes?.trim() || null : null;
      add("health_issue_notes", value);
    }
    if (draft.medication_use !== profile.medication_use || draft.medication_notes !== profile.medication_notes) {
      const value = draft.medication_use ? draft.medication_notes?.trim() || null : null;
      add("medication_notes", value);
    }
    if (draft.health_observations !== profile.health_observations) {
      add("health_observations", draft.health_observations?.trim() || null);
    }
  }
  return { patch, expected };
}

export function validateFamilyAthleteChange(patch: FamilyAthletePatch) {
  if (patch.name !== undefined && (!patch.name || patch.name.includes("@") || patch.name.length > 160)) {
    return "Informe um nome válido para o atleta.";
  }
  if (patch.phone && (!/^\+?[0-9() .-]+$/.test(patch.phone) || !/^\d{8,15}$/.test(patch.phone.replace(/\D/g, "")))) {
    return "Confira o telefone com DDD.";
  }
  return null;
}
