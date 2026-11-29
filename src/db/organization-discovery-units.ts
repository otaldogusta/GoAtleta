import { assertSessionIdentity, getSessionIdentity, SessionIdentityChangedError } from "../auth/session";
import { supabasePost } from "./client";
import { resolveOrganizationUnitCover } from "./organization-branding";
import { normalizeOrganizationDiscoveryPhone, type OrganizationDiscoveryProfile } from "./organization-discovery-profile";
import { organizationScope } from "./organization-profile";
import { normalizeOrganizationUnitCoverUrl } from "./organization-unit-profile";

export type OrganizationDiscoveryUnit = OrganizationDiscoveryProfile & { key: string; name: string };
export type OrganizationDiscoveryUnitSetting = {
  key: string;
  name: string;
  published: boolean;
  hasDetails: boolean;
};

type UnitRow = { unit_key: string; name: string };
type VisitorRow = UnitRow & { address: string; cover_url: string; cover_path?: string | null; phone: string };
type SettingsRow = UnitRow & { published: boolean; has_details: boolean };

function unitIdentity(row: UnitRow) {
  if (typeof row?.unit_key !== "string" || !row.unit_key ||
      typeof row.name !== "string" || !row.name.trim()) {
    throw new Error("Não foi possível conferir a unidade na busca.");
  }
  return { key: row.unit_key, name: row.name };
}

export async function listOrganizationDiscoveryUnits(organizationId: string): Promise<OrganizationDiscoveryUnit[]> {
  const identity = getSessionIdentity();
  const assertCurrent = () => {
    if (!identity.userId) throw new SessionIdentityChangedError();
    assertSessionIdentity(identity);
  };
  assertCurrent();
  let rows: VisitorRow[];
  try {
    rows = await supabasePost<VisitorRow[]>("/rpc/list_organization_discovery_units_with_cover", {
      p_organization_id: organizationId,
    }, undefined, identity, assertCurrent);
  } catch (error) {
    assertCurrent();
    if (!(error instanceof Error && /\bPGRST202\b/.test(error.message))) throw error;
    try {
      rows = await supabasePost<VisitorRow[]>("/rpc/list_organization_discovery_units", {
        p_organization_id: organizationId,
      }, undefined, identity, assertCurrent);
    } catch (legacyError) {
      assertCurrent();
      if (legacyError instanceof Error && /\bPGRST202\b/.test(legacyError.message)) return [];
      throw legacyError;
    }
  }
  assertCurrent();
  const units = await Promise.all(rows.map(async row => {
    const unit = unitIdentity(row);
    if (typeof row.address !== "string" || typeof row.cover_url !== "string" || typeof row.phone !== "string" ||
      (row.cover_path != null && typeof row.cover_path !== "string")) {
      throw new Error("Não foi possível conferir os dados da unidade na busca.");
    }
    const uploadedCover = row.cover_path ? await resolveOrganizationUnitCover(row.cover_path, organizationId, { identity, assertCurrent }) : null;
    const coverUrl = uploadedCover ?? normalizeOrganizationUnitCoverUrl(row.cover_url) ?? "";
    const phone = normalizeOrganizationDiscoveryPhone(row.phone) ?? "";
    // A transient signing error must leave a published, photo-only unit visible.
    if (!row.address && !coverUrl && !phone && !row.cover_path) return null;
    return { ...unit, address: row.address, coverUrl, phone };
  }));
  assertCurrent();
  return units.filter(unit => unit !== null);
}

export async function listOrganizationDiscoveryUnitSettings(organizationId: string): Promise<OrganizationDiscoveryUnitSetting[]> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const rows = await supabasePost<SettingsRow[]>("/rpc/list_organization_discovery_unit_settings", {
    p_organization_id: organizationId,
  }, undefined, identity, assertCurrent);
  assertCurrent();
  return rows.map(row => {
    const unit = unitIdentity(row);
    if (typeof row.published !== "boolean" || typeof row.has_details !== "boolean") {
      throw new Error("Não foi possível conferir a publicação da unidade.");
    }
    return { ...unit, published: row.published, hasDetails: row.has_details };
  });
}

export async function setOrganizationDiscoveryUnitPublished(
  organizationId: string, unitKey: string, published: boolean,
): Promise<void> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  await supabasePost("/rpc/set_organization_discovery_unit_published", {
    p_organization_id: organizationId,
    p_unit_key: unitKey,
    p_published: published,
  }, undefined, identity, assertCurrent);
  assertCurrent();
}
