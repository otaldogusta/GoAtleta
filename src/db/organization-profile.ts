import { assertSessionIdentity, getSessionIdentity, SessionIdentityChangedError } from "../auth/session";
import { normalizeUnitKey } from "../core/unit-key";
import { canonicalizeUnitLabel } from "../core/unit-label";
import { getClasses } from "./classes";
import { getActiveOrganizationId, getReadCacheGeneration, supabasePost, supabaseRequest } from "./client";

export type OrganizationProfile = { name: string; cnpj: string; address: string };

type ProfileRow = OrganizationProfile & { organization_id: string };

export function isOrganizationProfileUnavailable(error: unknown) {
  return error instanceof Error && (/\bPGRST202\b/.test(error.message) || directoryUnavailable(error) ||
    (/\b(PGRST205|42P01)\b/.test(error.message) && error.message.includes("organization_unit_places")));
}

function directoryUnavailable(error: Error) {
  return /\b(PGRST205|42P01)\b/.test(error.message) && error.message.includes("organization_unit_directory");
}

function normalizedCnpj(value: string) {
  return value.trim().toUpperCase().replace(/[.\/\-]/g, "");
}

export function isValidOrganizationCnpj(value: string) {
  if (!value.trim()) return true;
  const cnpj = normalizedCnpj(value);
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj) || /^(.)\1{13}$/.test(cnpj)) return false;
  for (const position of [12, 13]) {
    let sum = 0;
    for (let i = 0; i < position; i++) {
      sum += (cnpj.charCodeAt(i) - 48) * (2 + (position - 1 - i) % 8);
    }
    const remainder = sum % 11;
    if (Number(cnpj[position]) !== (remainder < 2 ? 0 : 11 - remainder)) return false;
  }
  return true;
}

export async function organizationScope(organizationId: string) {
  const identity = getSessionIdentity();
  const generation = getReadCacheGeneration();
  const assertCurrent = () => {
    assertSessionIdentity(identity);
    if (!identity.userId || generation !== getReadCacheGeneration()) throw new SessionIdentityChangedError();
  };
  assertCurrent();
  if (!organizationId || await getActiveOrganizationId() !== organizationId) throw new SessionIdentityChangedError();
  assertCurrent();
  return { identity, assertCurrent };
}

function confirmedProfile(rows: ProfileRow[], organizationId: string) {
  const row = rows[0];
  if (rows.length !== 1 || row?.organization_id !== organizationId ||
      typeof row.name !== "string" || typeof row.cnpj !== "string" || typeof row.address !== "string") {
    throw new Error("Não foi possível confirmar a ficha da instituição.");
  }
  return { name: row.name, cnpj: row.cnpj, address: row.address };
}

export async function getOrganizationProfile(organizationId: string): Promise<OrganizationProfile> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const rows = await supabasePost<ProfileRow[]>("/rpc/get_organization_profile",
    { p_organization_id: organizationId }, undefined, identity, assertCurrent);
  assertCurrent();
  return confirmedProfile(rows, organizationId);
}

export async function saveOrganizationProfile(organizationId: string, profile: OrganizationProfile, expected: OrganizationProfile) {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const name = profile.name.trim();
  const address = profile.address.trim();
  if (!name || name.length > 200) throw new Error("Informe o nome da instituição com até 200 caracteres.");
  if (address.length > 500) throw new Error("Use até 500 caracteres no endereço.");
  if (!isValidOrganizationCnpj(profile.cnpj)) throw new Error("Confira os dígitos do CNPJ.");
  try {
    const rows = await supabasePost<ProfileRow[]>("/rpc/save_organization_profile", {
      p_organization_id: organizationId, p_name: name, p_cnpj: normalizedCnpj(profile.cnpj), p_address: address,
      p_expected_name: expected.name, p_expected_cnpj: expected.cnpj, p_expected_address: expected.address,
    }, undefined, identity, assertCurrent);
    assertCurrent();
    return confirmedProfile(rows, organizationId);
  } catch (error) {
    if (error instanceof Error && /\b40001\b/.test(error.message)) {
      throw new Error("A ficha foi alterada. Reabra a ficha para carregar os dados atuais.");
    }
    throw error;
  }
}

function mergeUnitNames(names: string[]) {
  const unique = new Map<string, string>();
  for (const value of names) {
    const label = canonicalizeUnitLabel(value);
    const key = normalizeUnitKey(label);
    if (key && key !== "sem unidade" && !unique.has(key)) unique.set(key, label);
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export async function listRegisteredOrganizationUnits(organizationId: string): Promise<string[]> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const path = "/organization_unit_directory?organization_id=eq." + encodeURIComponent(organizationId)
    + "&select=name&order=name_key.asc";
  const result: string[] = [];
  const size = 200;
  for (let offset = 0; ; offset += size) {
    try {
      const text = await supabaseRequest("GET", path + "&limit=" + size + "&offset=" + offset, undefined, undefined, identity, assertCurrent);
      assertCurrent();
      const rows: {name: string}[] = JSON.parse(text);
      for (const row of rows) result.push(row.name);
      if (rows.length < size) return mergeUnitNames(result);
    } catch (error) {
      assertCurrent();
      if (error instanceof Error && directoryUnavailable(error)) return [];
      throw error;
    }
  }
}

export async function listOrganizationUnits(organizationId: string): Promise<string[]> {
  const { assertCurrent } = await organizationScope(organizationId);
  const [registered, classes] = await Promise.all([
    listRegisteredOrganizationUnits(organizationId), getClasses({ organizationId }),
  ]);
  assertCurrent();
  return mergeUnitNames([...registered, ...classes.filter(item => item.organizationId === organizationId).map(item => item.unit)]);
}

export async function addOrganizationUnit(organizationId: string, input: string): Promise<string> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const name = canonicalizeUnitLabel(input).replace(/\s+/g, " ");
  if (!name || normalizeUnitKey(name) === "sem unidade" || name.length > 120) throw new Error("Informe o nome da unidade com até 120 caracteres.");
  // Ignore a duplicate insertion; the persisted spelling wins, including for concurrent submissions.
  await supabasePost("/organization_unit_directory?on_conflict=organization_id,name_key",
    { organization_id: organizationId, name }, { Prefer: "resolution=ignore-duplicates,return=minimal" },
    identity, assertCurrent);
  assertCurrent();
  const saved = (await listRegisteredOrganizationUnits(organizationId)).find(unit => normalizeUnitKey(unit) === normalizeUnitKey(name));
  assertCurrent();
  if (!saved) throw new Error("Não foi possível confirmar o cadastro da unidade.");
  return saved;
}

type OrganizationUnitPlaceRow = { unit_key: string; place_id: string };

export async function listOrganizationUnitPlaces(organizationId: string): Promise<Record<string, string>> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const byUnit: Record<string, string> = Object.create(null);
  const path = "/organization_unit_places?organization_id=eq." + encodeURIComponent(organizationId)
    + "&select=unit_key,place_id&order=unit_key.asc";
  const size = 200;
  for (let offset = 0; ; offset += size) {
    const text = await supabaseRequest("GET", path + "&limit=" + size + "&offset=" + offset,
      undefined, undefined, identity, assertCurrent);
    assertCurrent();
    const rows: OrganizationUnitPlaceRow[] = JSON.parse(text);
    for (const row of rows) byUnit[normalizeUnitKey(canonicalizeUnitLabel(row.unit_key))] = row.place_id;
    if (rows.length < size) return byUnit;
  }
}

export async function saveOrganizationUnitPlace(
  organizationId: string, unitName: string, placeId: string, expectedPlaceId: string | null,
): Promise<string> {
  const { identity, assertCurrent } = await organizationScope(organizationId);
  const name = canonicalizeUnitLabel(unitName).replace(/\s+/g, " ");
  if (!name || normalizeUnitKey(name) === "sem unidade" || name.length > 120 || !placeId || /\s/.test(placeId)) {
    throw new Error("Selecione a unidade e um local válido.");
  }
  try {
    const rows = await supabasePost<{organization_id: string; unit_name: string; place_id: string}[]>(
      "/rpc/save_organization_unit_place", {
        p_organization_id: organizationId, p_unit_name: name, p_place_id: placeId, p_expected_place_id: expectedPlaceId,
      }, undefined, identity, assertCurrent);
    assertCurrent();
    const row = rows[0];
    if (rows.length !== 1 || row?.organization_id !== organizationId || row.place_id !== placeId
        || normalizeUnitKey(row.unit_name) !== normalizeUnitKey(name)) {
      throw new Error("Não foi possível confirmar o local da unidade.");
    }
    return row.place_id;
  } catch (error) {
    if (error instanceof Error && /\b40001\b/.test(error.message)) {
      throw new Error("O local da unidade mudou. Reabra a ficha para carregar os dados atuais.");
    }
    throw error;
  }
}
