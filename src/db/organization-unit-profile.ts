import { normalizeUnitKey } from "../core/unit-key";
import { canonicalizeUnitLabel } from "../core/unit-label";
import { supabasePost, supabaseRequest } from "./client";
import { resolveOrganizationUnitCover, uploadOrganizationUnitCover, type OrganizationImage } from "./organization-branding";
import { organizationScope } from "./organization-profile";

export type OrganizationUnitProfileFields = {
  description: string;
  address: string;
  surface: string;
  amenities: string[];
  whatsapp: string;
  instagram: string;
  coverUrl: string;
  displayName?: string;
};

export type OrganizationUnitProfile = OrganizationUnitProfileFields & {
  revision: number;
  coverPath?: string | null;
  coverMediaUrl?: string | null;
};

export type OrganizationUnitProfileSaveOptions = {
  image?: OrganizationImage | null;
  coverPath?: string | null;
  expectedOrganizationName?: string;
  organizationName?: string;
  place?: { reference: string; expectedReference: string | null };
};

export const emptyOrganizationUnitProfile: OrganizationUnitProfileFields = {
  description: "", address: "", surface: "", amenities: [], whatsapp: "", instagram: "", coverUrl: "",
};

type ProfileRow = Omit<OrganizationUnitProfile, "coverUrl" | "displayName" | "coverPath" | "coverMediaUrl"> & {
  organization_id: string;
  unit_key: string;
  cover_url: string;
  display_name?: string;
  cover_path?: string | null;
};

export function isOrganizationUnitProfileUnavailable(error: unknown): boolean {
  return error instanceof Error &&
    (/\bPGRST202\b/.test(error.message) ||
      (/\b(?:PGRST205|42P01)\b/.test(error.message) && error.message.includes("organization_unit_profiles")));
}

export function normalizeOrganizationUnitCoverUrl(value: string): string | null {
  try {
    const input = value.trim();
    if (!/^https:\/\//i.test(input) || /[\s\\\u0000-\u001f\u007f]/.test(input)) return null;
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !/^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/.test(url.hostname) || url.href.length > 2048) return null;
    return url.href;
  } catch {
    return null;
  }
}

function cleanFields(draft: OrganizationUnitProfileFields): OrganizationUnitProfileFields {
  const description = draft.description.trim();
  const address = draft.address.trim();
  const surface = draft.surface.trim();
  const amenitiesByName = new Map<string, string>();
  for (const value of draft.amenities) {
    const amenity = value.trim();
    if (amenity && !amenitiesByName.has(normalizeUnitKey(amenity))) {
      amenitiesByName.set(normalizeUnitKey(amenity), amenity);
    }
  }
  const amenities = [...amenitiesByName.values()];
  const enteredPhone = draft.whatsapp.trim();
  const digits = enteredPhone.replace(/\D/g, "");
  const whatsapp = !enteredPhone.startsWith("+") && (digits.length === 10 || digits.length === 11)
    ? "55" + digits : digits;
  const instagram = draft.instagram.trim().replace(/^@/, "").toLowerCase();
  const enteredCover = draft.coverUrl.trim();
  const coverUrl = enteredCover ? normalizeOrganizationUnitCoverUrl(enteredCover) : "";
  const displayName = draft.displayName?.trim();

  if (description.length > 2000) throw new Error("Use até 2.000 caracteres na descrição.");
  if (address.length > 500) throw new Error("Use até 500 caracteres no endereço.");
  if (surface.length > 80) throw new Error("Use até 80 caracteres no tipo de piso.");
  if (amenities.length > 12 || amenities.some(item => item.length > 60)) {
    throw new Error("Use até 12 itens de estrutura, com até 60 caracteres cada.");
  }
  if (enteredPhone && (!/^\+?[\d .()-]+$/.test(enteredPhone) || !/^[1-9]\d{9,14}$/.test(whatsapp))) {
    throw new Error("Informe um WhatsApp válido com DDD.");
  }
  if (instagram && !/^[a-z0-9_][a-z0-9_.]{0,29}$/.test(instagram)) {
    throw new Error("Informe o usuário do Instagram com até 30 caracteres.");
  }
  if (coverUrl === null) throw new Error("Informe um link HTTPS válido para a foto de capa.");
  if (displayName && displayName.length > 120) throw new Error("Use até 120 caracteres no nome da unidade.");
  return { description, address, surface, amenities, whatsapp, instagram, coverUrl, displayName };
}

function unitLabel(value: string) {
  const label = canonicalizeUnitLabel(value).replace(/\s+/g, " ");
  if (!label || normalizeUnitKey(label) === "sem unidade" || label.length > 120) {
    throw new Error("Selecione uma unidade válida.");
  }
  return label;
}

function directoryUnitKey(label: string) {
  // Match the existing generated name_key so accented names outside this set
  // (such as Ohayō) are looked up by the key the database actually wrote.
  return label.toLowerCase().replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g,
    letter => letter.normalize("NFD")[0]);
}

export function getOrganizationUnitDirectoryKey(unitName: string) {
  return directoryUnitKey(unitLabel(unitName));
}

async function parseProfile(rows: ProfileRow[], organizationId: string, unitKey: string,
  scope: Awaited<ReturnType<typeof organizationScope>>): Promise<OrganizationUnitProfile> {
  const row = rows[0];
  if (rows.length !== 1 || !row || row.organization_id !== organizationId ||
      row.unit_key !== unitKey || !Number.isInteger(row.revision) || row.revision < 1 ||
      [row.description, row.address, row.surface, row.whatsapp, row.instagram, row.cover_url]
        .some(value => typeof value !== "string") ||
      !Array.isArray(row.amenities) || row.amenities.some(item => typeof item !== "string") ||
      (row.display_name !== undefined && typeof row.display_name !== "string") ||
      (row.cover_path !== undefined && row.cover_path !== null && typeof row.cover_path !== "string")) {
    throw new Error("Não foi possível confirmar a ficha do local.");
  }
  const { description, address, surface, amenities, whatsapp, instagram, cover_url, revision } = row;
  const coverUrl = normalizeOrganizationUnitCoverUrl(cover_url) ?? "";
  const coverMediaUrl = row.cover_path ? await resolveOrganizationUnitCover(row.cover_path, organizationId, scope) : null;
  scope.assertCurrent();
  return { description, address, surface, amenities, whatsapp, instagram, coverUrl, revision,
    ...(row.display_name !== undefined ? { displayName: row.display_name } : {}),
    ...(row.cover_path !== undefined ? { coverPath: row.cover_path, coverMediaUrl } : {}),
  };
}

export async function getOrganizationUnitProfile(organizationId: string, unitName: string): Promise<OrganizationUnitProfile | null> {
  const scope = await organizationScope(organizationId);
  const { identity, assertCurrent } = scope;
  const key = getOrganizationUnitDirectoryKey(unitName);
  const query = "/organization_unit_profiles?organization_id=eq." + encodeURIComponent(organizationId) +
    "&unit_key=eq." + encodeURIComponent(key) +
    "&select=organization_id,unit_key,description,address,surface,amenities,whatsapp,instagram,cover_url,revision";
  let text: string;
  try {
    text = await supabaseRequest("GET", query + ",cover_path,display_name&limit=2", undefined, undefined, identity, assertCurrent);
  } catch (error) {
    assertCurrent();
    if (!(error instanceof Error && /\b(42703|PGRST204)\b/.test(error.message))) throw error;
    text = await supabaseRequest("GET", query + "&limit=2", undefined, undefined, identity, assertCurrent);
  }
  assertCurrent();
  const rows: ProfileRow[] = JSON.parse(text);
  return rows.length === 0 ? null : parseProfile(rows, organizationId, key, scope);
}

export async function saveOrganizationUnitProfile(
  organizationId: string, unitName: string, draft: OrganizationUnitProfileFields, expectedRevision: number | null,
  options?: OrganizationUnitProfileSaveOptions,
): Promise<OrganizationUnitProfile> {
  const scope = await organizationScope(organizationId);
  const { identity, assertCurrent } = scope;
  const name = unitLabel(unitName);
  const fields = cleanFields(draft);
  const place = options?.place;
  if (place && (!place.reference || /[\s\u0000-\u001f\u007f]/.test(place.reference))) {
    throw new Error("Selecione um local válido.");
  }
  const organizationName = options?.organizationName?.trim();
  if (options?.organizationName !== undefined && (!organizationName || organizationName.length > 200)) {
    throw new Error("Informe o nome da instituição com até 200 caracteres.");
  }
  if ((organizationName === undefined) !== (options?.expectedOrganizationName === undefined)) {
    throw new Error("Reabra a ficha para conferir o nome atual da instituição.");
  }
  const args = {
    p_organization_id: organizationId, p_unit_name: name,
    p_description: fields.description, p_address: fields.address, p_surface: fields.surface,
    p_amenities: fields.amenities, p_whatsapp: fields.whatsapp, p_instagram: fields.instagram,
    p_cover_url: fields.coverUrl, p_expected_revision: expectedRevision,
  };
  const needsExtendedSave = fields.displayName !== undefined || options?.image !== undefined ||
    options?.coverPath !== undefined || organizationName !== undefined || place !== undefined;
  try {
    const coverPath = options?.image ? await uploadOrganizationUnitCover(organizationId, options.image, scope)
      : options?.image === null ? null : options?.coverPath ?? null;
    assertCurrent();
    const extendedArgs = {
      ...args, p_display_name: fields.displayName ?? "", p_cover_path: coverPath,
      p_expected_organization_name: options?.expectedOrganizationName ?? null, p_organization_name: organizationName ?? null,
    };
    const rows = place
      ? await supabasePost<ProfileRow[]>("/rpc/save_organization_unit_profile_with_place", {
        ...extendedArgs, p_place_id: place.reference, p_expected_place_id: place.expectedReference,
      }, undefined, identity, assertCurrent)
      : needsExtendedSave
        ? await supabasePost<ProfileRow[]>("/rpc/save_organization_unit_profile_with_preview", extendedArgs, undefined, identity, assertCurrent)
        : await supabasePost<ProfileRow[]>("/rpc/save_organization_unit_profile", args, undefined, identity, assertCurrent);
    assertCurrent();
    if (needsExtendedSave && (rows[0]?.display_name !== (fields.displayName ?? "") || rows[0]?.cover_path !== coverPath)) {
      throw new Error("Não foi possível confirmar a ficha do local.");
    }
    return await parseProfile(rows, organizationId, directoryUnitKey(name), scope);
  } catch (error) {
    if (error instanceof Error && /\b40001\b/.test(error.message)) {
      throw new Error("A ficha do local foi alterada. Reabra a ficha para carregar os dados atuais.");
    }
    if (needsExtendedSave && error instanceof Error && /\bPGRST202\b/.test(error.message)) {
      throw new Error(place ? "Salvar a ficha e o ponto juntos ainda não está disponível neste ambiente."
        : "A edição do nome e da foto da unidade ainda não está disponível neste ambiente.");
    }
    throw error;
  }
}
