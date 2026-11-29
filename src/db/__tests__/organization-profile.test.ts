import {
  addOrganizationUnit, getOrganizationProfile, isValidOrganizationCnpj,
  listOrganizationUnits, listRegisteredOrganizationUnits, saveOrganizationProfile,
  listOrganizationUnitPlaces, saveOrganizationUnitPlace,
} from "../organization-profile";
import { getClasses } from "../classes";
import { getActiveOrganizationId, supabasePost, supabaseRequest } from "../client";

let mockGeneration = 1;
jest.mock("../../auth/session", () => ({
  getSessionIdentity: () => ({userId: "user-a", generation: 1}),
  assertSessionIdentity: jest.fn(),
  SessionIdentityChangedError: class extends Error {},
}));
jest.mock("../client", () => ({
  getReadCacheGeneration: () => mockGeneration,
  getActiveOrganizationId: jest.fn(),
  supabasePost: jest.fn(),
  supabaseRequest: jest.fn(),
}));
jest.mock("../classes", () => ({ getClasses: jest.fn() }));

const current = {name: "Escola", cnpj: "", address: ""};
beforeEach(() => {
  jest.resetAllMocks();
  mockGeneration = 1;
  jest.mocked(getActiveOrganizationId).mockResolvedValue("org-a");
});

it("writes the canonical name and optional fields together using the snapshot loaded by the user", async () => {
  const saved = {...current, name:"Escola nova", cnpj:"04252011000110",address:"Rua A, 22"};
  jest.mocked(supabasePost).mockResolvedValue([{...saved, organization_id:"org-a"}]);
  expect(await saveOrganizationProfile("org-a", {...saved,cnpj:"04.252.011/0001-10"}, current)).toEqual(saved);
  expect(supabasePost).toHaveBeenCalledWith("/rpc/save_organization_profile", {
    p_organization_id:"org-a", p_name:saved.name, p_address:saved.address, p_cnpj:saved.cnpj,
    p_expected_name:current.name, p_expected_cnpj:"",p_expected_address:"",
  },undefined,expect.anything(),expect.any(Function));
});

it("accepts numeric and alphanumeric CNPJ with real check digits and rejects malformed values", () => {
  expect(["","04.252.011/0001-10","12.ABC.345/01DE-35"].map(isValidOrganizationCnpj)).toEqual([true,true,true]);
  expect(["00.000.000/0000-00","04.252.011/0001-11","12?ABC34501DE35","..."].some(isValidOrganizationCnpj)).toBe(false);
});

it("only returns confirmed data for the current organization and session", async () => {
  await expect(getOrganizationProfile("org-b")).rejects.toThrow();
  expect(supabasePost).not.toHaveBeenCalled();
  jest.mocked(supabasePost).mockImplementationOnce(async () => {mockGeneration++;return [{...current, organization_id:"org-a"}];});
  await expect(getOrganizationProfile("org-a")).rejects.toThrow();
  jest.mocked(supabasePost).mockResolvedValue([{...current, organization_id:"org-b"}]);
  await expect(getOrganizationProfile("org-a")).rejects.toThrow("confirmar");
});

it("combines current class units with standalone organization units, folds aliases and ignores other organizations", async () => {
  jest.mocked(supabaseRequest).mockResolvedValue('[{"name":"Nova"},{"name":"Pinhais"}]');
  jest.mocked(getClasses).mockResolvedValue([
    {organizationId:"org-a",unit:"Rede Esportes Pinhais"},
    {organizationId:"org-a",unit:"Centro"},
    {organizationId:"org-a",unit:"Sem unidade"},
    {organizationId:"org-b",unit:"Privada"},
  ] as Awaited<ReturnType<typeof getClasses>>);
  await expect(listOrganizationUnits("org-a")).resolves.toEqual(["Centro","Nova","Pinhais"]);
  expect(supabaseRequest).toHaveBeenCalledWith("GET",expect.stringContaining("organization_id=eq.org-a"),undefined,undefined,expect.anything(),expect.any(Function));
});

it("keeps legacy class options when only the new directory is missing and surfaces permission errors", async () => {
  jest.mocked(supabaseRequest).mockRejectedValueOnce(new Error("404 PGRST205 Could not find the table 'public.organization_unit_directory' in the schema cache"));
  await expect(listRegisteredOrganizationUnits("org-a")).resolves.toEqual([]);
  jest.mocked(supabaseRequest).mockRejectedValueOnce(new Error("403 42501"));
  await expect(listRegisteredOrganizationUnits("org-a")).rejects.toThrow("403");
});

it("registers a unit without a class and confirms the persisted spelling on retries", async () => {
  await expect(addOrganizationUnit("org-a","SEM   UNIDADE")).rejects.toThrow();
  expect(supabasePost).not.toHaveBeenCalled();
  jest.mocked(supabasePost).mockResolvedValue([]);
  jest.mocked(supabaseRequest).mockResolvedValue('[{"name":"Centro"}]');
  await expect(addOrganizationUnit("org-a"," centro ")).resolves.toBe("Centro");
  expect(supabasePost).toHaveBeenCalledWith(expect.stringContaining("/organization_unit_directory?"),
    {organization_id:"org-a", name:"centro"},expect.anything(),expect.anything(),expect.anything());
  expect(getClasses).not.toHaveBeenCalled();
});


it("loads place IDs for the active organization and indexes them by canonical unit key", async () => {
  jest.mocked(supabaseRequest).mockResolvedValue('[{"unit_key":"centro","place_id":"selected-id"}]');
  expect(await listOrganizationUnitPlaces("org-a")).toEqual({centro:"selected-id"});
  expect(supabaseRequest).toHaveBeenCalledWith("GET",expect.stringContaining("/organization_unit_places?organization_id=eq.org-a&"),
    undefined,undefined,expect.anything(),expect.any(Function));
  await expect(listOrganizationUnitPlaces("org-b")).rejects.toThrow();
});

it("persists only the selected place ID and confirms the canonical binding before success", async () => {
  jest.mocked(supabasePost).mockResolvedValueOnce([{organization_id:"org-a",unit_name:"Pinhais",place_id:"new-id"}]);
  expect(await saveOrganizationUnitPlace("org-a","Rede Esportes Pinhais","new-id","old-id")).toBe("new-id");
  expect(supabasePost).toHaveBeenCalledWith("/rpc/save_organization_unit_place", {
    p_organization_id:"org-a", p_unit_name:"Pinhais", p_place_id:"new-id", p_expected_place_id:"old-id",
  },undefined,expect.anything(),expect.any(Function));
  jest.mocked(supabasePost).mockResolvedValueOnce([{organization_id:"org-b",unit_name:"Pinhais",place_id:"new-id"}]);
  await expect(saveOrganizationUnitPlace("org-a","Pinhais","new-id",null)).rejects.toThrow("confirmar");
  jest.mocked(supabasePost).mockRejectedValueOnce(new Error("409 40001"));
  await expect(saveOrganizationUnitPlace("org-a","Pinhais","new-id",null)).rejects.toThrow("local da unidade mudou");
});
