import { listOrganizationDiscoveryUnits } from "../organization-discovery-units";
import { resolveOrganizationUnitCover } from "../organization-branding";
import { supabasePost } from "../client";

jest.mock("../../auth/session", () => ({
  getSessionIdentity: () => ({ userId: "visitor", generation: 1 }),
  assertSessionIdentity: jest.fn(),
  SessionIdentityChangedError: class extends Error {},
}));
jest.mock("../client", () => ({ supabasePost: jest.fn() }));
jest.mock("../classes", () => ({ getClasses: jest.fn() }));
jest.mock("../organization-branding", () => ({ resolveOrganizationUnitCover: jest.fn() }));

const row = {
  unit_key: "capao", name: "Capão Centro", address: "", cover_url: "https://example.com/old.jpg",
  phone: "", cover_path: "org-a/unit-cover/next.jpg",
};

beforeEach(() => jest.resetAllMocks());

it("shows the returned display name and signs the published uploaded cover", async () => {
  jest.mocked(supabasePost).mockResolvedValue([row]);
  jest.mocked(resolveOrganizationUnitCover).mockResolvedValue("https://example.com/new.jpg");
  await expect(listOrganizationDiscoveryUnits("org-a")).resolves.toEqual([{
    key: "capao", name: "Capão Centro", address: "", phone: "", coverUrl: "https://example.com/new.jpg",
  }]);
  expect(resolveOrganizationUnitCover).toHaveBeenCalledWith(row.cover_path, "org-a",
    expect.objectContaining({ identity: expect.objectContaining({ userId: "visitor" }) }));
});

it("uses the legacy search projection when the upgraded RPC is unavailable", async () => {
  jest.mocked(supabasePost).mockRejectedValueOnce(new Error("PGRST202 missing rpc"))
    .mockResolvedValueOnce([{ ...row, cover_path: undefined }]);
  await expect(listOrganizationDiscoveryUnits("org-a")).resolves.toMatchObject([{ coverUrl: row.cover_url }]);
  expect(supabasePost).toHaveBeenLastCalledWith("/rpc/list_organization_discovery_units",
    { p_organization_id: "org-a" }, undefined, expect.anything(), expect.any(Function));
  expect(resolveOrganizationUnitCover).not.toHaveBeenCalled();
});

it("retains photo-only units when temporarily unable to sign a saved cover", async () => {
  jest.mocked(supabasePost).mockResolvedValue([{ ...row, cover_url: "" }]);
  jest.mocked(resolveOrganizationUnitCover).mockResolvedValue(null);
  await expect(listOrganizationDiscoveryUnits("org-a")).resolves.toMatchObject([{ key: row.unit_key, coverUrl: "" }]);
});
