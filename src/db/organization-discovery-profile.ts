import { assertSessionIdentity, getSessionIdentity, SessionIdentityChangedError } from "../auth/session";
import { supabasePost } from "./client";
import { organizationScope } from "./organization-profile";
import { normalizeOrganizationUnitCoverUrl } from "./organization-unit-profile";

export type OrganizationDiscoveryProfile = { address: string; coverUrl: string; phone: string };
export type OrganizationDiscoveryFields = OrganizationDiscoveryProfile & { published: boolean };
export type OrganizationDiscoverySettings = OrganizationDiscoveryFields & { revision: number };

export function normalizeOrganizationDiscoveryPhone(value: string): string | null {
  const input = value.trim();
  if (!input) return "";
  if (!/^\+?[\d .()-]+$/.test(input)) return null;
  const digits = input.replace(/\D/g, "");
  const international = !input.startsWith("+") && (digits.length === 10 || digits.length === 11) ? `55${digits}` : digits;
  return /^[1-9][0-9]{9,14}$/.test(international) ? `+${international}` : null;
}

type DiscoveryRow = { address: string; cover_url: string; phone: string };
type SettingsRow = DiscoveryRow & { published: boolean; revision: number };

function readProfile(row: DiscoveryRow): OrganizationDiscoveryProfile {
  if (typeof row?.address !== "string" || typeof row.cover_url !== "string" || typeof row.phone !== "string") {
    throw new Error("Não foi possível conferir a ficha da busca.");
  }
  return {
    address: row.address,
    coverUrl: normalizeOrganizationUnitCoverUrl(row.cover_url) ?? "",
    phone: normalizeOrganizationDiscoveryPhone(row.phone) ?? "",
  };
}

function readSettings(rows: SettingsRow[]): OrganizationDiscoverySettings {
  const row = rows[0];
  if (rows.length !== 1 || typeof row?.published !== "boolean" || !Number.isInteger(row.revision) || row.revision < 0) {
    throw new Error("Não foi possível conferir a configuração da ficha.");
  }
  return { ...readProfile(row), published: row.published, revision: row.revision };
}

export async function getOrganizationDiscoveryProfile(organizationId: string): Promise<OrganizationDiscoveryProfile | null> {
  const identity = getSessionIdentity();
  const assertCurrent = () => {
    if (!identity.userId) throw new SessionIdentityChangedError();
    assertSessionIdentity(identity);
  };
  assertCurrent();
  try {
    const rows = await supabasePost<DiscoveryRow[]>("/rpc/get_organization_discovery_profile",
      { p_organization_id: organizationId }, undefined, identity, assertCurrent);
    assertCurrent();
    return rows.length ? readProfile(rows[0]) : null;
  } catch (error) {
    assertCurrent();
    if (error instanceof Error && /\bPGRST202\b/.test(error.message)) return null;
    throw error;
  }
}

export async function getOrganizationDiscoverySettings(organizationId: string): Promise<OrganizationDiscoverySettings> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const rows = await supabasePost<SettingsRow[]>("/rpc/get_organization_discovery_settings",
    { p_organization_id: organizationId }, undefined, identity, assertCurrent);
  assertCurrent();
  return readSettings(rows);
}

export async function saveOrganizationDiscoverySettings(
  organizationId: string, fields: OrganizationDiscoveryFields, revision: number,
): Promise<OrganizationDiscoverySettings> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const cover = fields.coverUrl.trim();
  const coverUrl = cover ? normalizeOrganizationUnitCoverUrl(cover) : "";
  if (coverUrl === null) throw new Error("Informe um link HTTPS válido para a foto.");
  const phone = normalizeOrganizationDiscoveryPhone(fields.phone);
  if (phone === null) throw new Error("Informe um telefone válido com DDD.");
  const address = fields.address.trim();
  if (fields.published && !address && !coverUrl && !phone) throw new Error("Informe ao menos um dado para exibir na busca.");
  const rows = await supabasePost<SettingsRow[]>("/rpc/save_organization_discovery_profile", {
    p_organization_id: organizationId, p_address: address, p_cover_url: coverUrl, p_phone: phone,
    p_published: fields.published, p_expected_revision: revision,
  }, undefined, identity, assertCurrent);
  assertCurrent();
  return readSettings(rows);
}
