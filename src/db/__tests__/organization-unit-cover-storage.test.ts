import { resolveOrganizationUnitCover } from "../organization-branding";

jest.mock("../../api/config", () => ({
  SUPABASE_URL: "https://storage.example.com",
  SUPABASE_ANON_KEY: "fixture-anon",
}));
jest.mock("../../auth/session", () => ({ getValidAccessToken: async () => "fixture-member" }));
jest.mock("../client", () => ({ supabasePost: jest.fn() }));
jest.mock("../organization-profile", () => ({ organizationScope: jest.fn() }));

const scope = { identity: { userId: "visitor", generation: 1 }, assertCurrent: jest.fn() };
const path = "org-a/unit-cover/photo.jpg";
const signedPath = `/object/sign/organization-branding/${path}`;
const response = (signedURL: string) => ({ ok: true, json: async () => ({ signedURL }) }) as Response;

afterEach(() => jest.restoreAllMocks());

it("resolves signed unit covers only for the selected organization and Storage origin", async () => {
  const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(response(`${signedPath}?token=fixture`));
  await expect(resolveOrganizationUnitCover(path, "org-b", scope)).resolves.toBeNull();
  await expect(resolveOrganizationUnitCover("org-a/unit-cover/../other.jpg", "org-a", scope)).resolves.toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  await expect(resolveOrganizationUnitCover(path, "org-a", scope))
    .resolves.toBe(`https://storage.example.com/storage/v1${signedPath}?token=fixture`);
  expect(fetchMock).toHaveBeenCalledWith(`https://storage.example.com/storage/v1${signedPath}`,
    expect.objectContaining({ method: "POST", headers: expect.objectContaining({ Authorization: "Bearer fixture-member" }) }));
  fetchMock.mockResolvedValue(response(`https://external.example.com/storage/v1${signedPath}?token=fixture`));
  await expect(resolveOrganizationUnitCover(path, "org-a", scope)).resolves.toBeNull();
});
