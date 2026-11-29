import {
  emptyOrganizationUnitProfile, getOrganizationUnitProfile, isOrganizationUnitProfileUnavailable,
  normalizeOrganizationUnitCoverUrl, saveOrganizationUnitProfile,
} from "../organization-unit-profile";
import { getActiveOrganizationId, supabasePost, supabaseRequest } from "../client";
import { resolveOrganizationUnitCover, uploadOrganizationUnitCover } from "../organization-branding";

let mockGeneration = 1;
jest.mock("../../auth/session", () => ({
  getSessionIdentity: () => ({ userId: "admin", generation: 1 }),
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
jest.mock("../organization-branding", () => ({
  resolveOrganizationUnitCover: jest.fn(),
  uploadOrganizationUnitCover: jest.fn(),
}));

const row = {
  organization_id: "org-a", unit_key: "pinhais", revision: 2,
  description: "Quadra coberta", address: "Rua A, 20", surface: "Areia",
  amenities: ["Cobertura", "Iluminação"], whatsapp: "5541999991234",
  instagram: "quadra.qa", cover_url: "https://images.example.com/quadra.jpg",
};

beforeEach(() => {
  jest.resetAllMocks();
  mockGeneration = 1;
  jest.mocked(getActiveOrganizationId).mockResolvedValue("org-a");
});

it("reads the exact current directory key and opens unconfigured units as empty", async () => {
  const fetch = jest.mocked(supabaseRequest);
  fetch.mockResolvedValueOnce("[]");
  await expect(getOrganizationUnitProfile("org-a", "Rede Esportes Pinhais")).resolves.toBeNull();
  expect(fetch).toHaveBeenLastCalledWith(
    "GET", expect.stringContaining("organization_id=eq.org-a&unit_key=eq.pinhais&"),
    undefined, undefined, expect.anything(), expect.any(Function),
  );
  fetch.mockResolvedValueOnce(JSON.stringify([{ ...row, unit_key: "ohayō" }]));
  await expect(getOrganizationUnitProfile("org-a", "Ohayō")).resolves.toMatchObject({ revision: 2 });
  expect(fetch).toHaveBeenLastCalledWith(
    "GET", expect.stringContaining("unit_key=eq.ohay%C5%8D&"),
    undefined, undefined, expect.anything(), expect.any(Function),
  );
});

it("normalizes profile details, sends the expected revision, and checks the returned binding", async () => {
  jest.mocked(supabasePost).mockResolvedValue([row]);
  await expect(saveOrganizationUnitProfile("org-a", "Rede Esportes Pinhais", {
    description: " Quadra coberta ", address: " Rua A, 20 ", surface: "Areia ",
    amenities: [" Cobertura ", "Iluminação", "iluminacao", ""],
    whatsapp: "(41) 99999-1234", instagram: "@Quadra.QA", coverUrl: row.cover_url,
  }, 1)).resolves.toMatchObject({
    revision: 2, whatsapp: row.whatsapp, coverUrl: row.cover_url, amenities: row.amenities,
  });
  expect(supabasePost).toHaveBeenCalledWith("/rpc/save_organization_unit_profile", {
    p_organization_id: "org-a", p_unit_name: "Pinhais",
    p_description: row.description, p_address: row.address, p_surface: row.surface,
    p_amenities: row.amenities, p_whatsapp: row.whatsapp, p_instagram: row.instagram,
    p_cover_url: row.cover_url, p_expected_revision: 1,
  }, undefined, expect.anything(), expect.any(Function));
  jest.mocked(supabasePost).mockResolvedValueOnce([{ ...row, unit_key: "outra" }]);
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", emptyOrganizationUnitProfile, null))
    .rejects.toThrow("confirmar a ficha");
});

it("guards cross-organization requests, pending scope changes and revision conflicts", async () => {
  await expect(getOrganizationUnitProfile("org-b", "Pinhais")).rejects.toThrow();
  expect(supabaseRequest).not.toHaveBeenCalled();
  jest.mocked(supabaseRequest).mockImplementationOnce(async () => {
    mockGeneration++;
    return JSON.stringify([row]);
  });
  await expect(getOrganizationUnitProfile("org-a", "Pinhais")).rejects.toThrow();
  jest.mocked(supabasePost).mockRejectedValueOnce(new Error("409 40001"));
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", emptyOrganizationUnitProfile, 1))
    .rejects.toThrow("Reabra a ficha");
});

it("keeps unsupported data local and recognizes an unavailable migration", async () => {
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", {
    ...emptyOrganizationUnitProfile, coverUrl: "http://images.example.com/quadra.jpg",
  }, null)).rejects.toThrow("HTTPS");
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", {
    ...emptyOrganizationUnitProfile, instagram: "foo/bar",
  }, null)).rejects.toThrow("Instagram");
  expect(supabasePost).not.toHaveBeenCalled();
  expect(normalizeOrganizationUnitCoverUrl("https://someone@images.example.com/image")).toBeNull();
  expect(normalizeOrganizationUnitCoverUrl("https://127.0.0.1/")).toBeNull();
  expect(normalizeOrganizationUnitCoverUrl("HTTPS://images.example.com/quadra.jpg")).toBe(row.cover_url);
  expect(isOrganizationUnitProfileUnavailable(new Error("404 PGRST205 public.organization_unit_profiles"))).toBe(true);
  expect(isOrganizationUnitProfileUnavailable(new Error("403 42501"))).toBe(false);
});

it("falls back to the old projection only when the new columns are absent", async () => {
  jest.mocked(supabaseRequest).mockRejectedValueOnce(new Error("400 42703"))
    .mockResolvedValueOnce(JSON.stringify([row]));
  await expect(getOrganizationUnitProfile("org-a", "Pinhais")).resolves.toMatchObject({ coverUrl: row.cover_url });
  expect(supabaseRequest).toHaveBeenNthCalledWith(2,
    "GET", expect.not.stringContaining("cover_path"), undefined, undefined, expect.anything(), expect.any(Function));
});

it("sends the uploaded cover path and both names with the same scoped optimistic save", async () => {
  const path = "org-a/unit-cover/next.jpg";
  const image = { uri: "blob:preview", width: 100, height: 80 };
  jest.mocked(uploadOrganizationUnitCover).mockResolvedValue(path);
  jest.mocked(resolveOrganizationUnitCover).mockResolvedValue("https://test.example/signed");
  jest.mocked(supabasePost).mockResolvedValue([{ ...row, cover_path: path, display_name: "Pinhais Centro" }]);
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", {
    ...emptyOrganizationUnitProfile, displayName: " Pinhais Centro ",
  }, 1, {
    image, organizationName: " Clube A ", expectedOrganizationName: "Clube anterior",
  })).resolves.toMatchObject({ displayName: "Pinhais Centro", coverPath: path, coverMediaUrl: "https://test.example/signed" });
  expect(uploadOrganizationUnitCover).toHaveBeenCalledWith("org-a", image, expect.objectContaining({ assertCurrent: expect.any(Function) }));
  expect(supabasePost).toHaveBeenCalledWith("/rpc/save_organization_unit_profile_with_preview",
    expect.objectContaining({
      p_unit_name: "Pinhais", p_display_name: "Pinhais Centro",
      p_cover_path: path, p_expected_revision: 1,
      p_organization_name: "Clube A", p_expected_organization_name: "Clube anterior",
    }), undefined, expect.anything(), expect.any(Function));
});

it("rejects a write when the organization changes during image upload", async () => {
  jest.mocked(uploadOrganizationUnitCover).mockImplementationOnce(async () => {
    mockGeneration++;
    return "org-a/unit-cover/next.jpg";
  });
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", emptyOrganizationUnitProfile, 1,
    { image: { uri: "blob:preview", width: 100, height: 80 } })).rejects.toThrow();
  expect(supabasePost).not.toHaveBeenCalled();
});

it("reports that only the advanced save is unavailable before its migration", async () => {
  jest.mocked(supabasePost).mockRejectedValueOnce(new Error("404 PGRST202"));
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais",
    { ...emptyOrganizationUnitProfile, displayName: "Pinhais Centro" }, 1))
    .rejects.toThrow("A edição do nome e da foto da unidade ainda não está disponível");
  expect(supabasePost).toHaveBeenCalledTimes(1);
});

it("saves the selected place and the profile with one scoped request", async () => {
  jest.mocked(supabasePost).mockResolvedValue([{ ...row, display_name: "", cover_path: null }]);
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", {
    ...emptyOrganizationUnitProfile, address: row.address,
  }, 1, {
    place: { reference: "place-next", expectedReference: "place-before" },
  })).resolves.toMatchObject({ address: row.address, revision: 2 });
  expect(supabasePost).toHaveBeenCalledTimes(1);
  expect(supabasePost).toHaveBeenCalledWith("/rpc/save_organization_unit_profile_with_place",
    expect.objectContaining({
      p_organization_id: "org-a", p_unit_name: "Pinhais", p_address: row.address,
      p_expected_revision: 1, p_place_id: "place-next", p_expected_place_id: "place-before",
    }), undefined, expect.anything(), expect.any(Function));
});

it("keeps the combined save intact when its RPC is unavailable", async () => {
  jest.mocked(supabasePost).mockRejectedValueOnce(new Error("404 PGRST202"));
  await expect(saveOrganizationUnitProfile("org-a", "Pinhais", emptyOrganizationUnitProfile, 1, {
    place: { reference: "place-next", expectedReference: null },
  })).rejects.toThrow("Salvar a ficha e o ponto juntos ainda não está disponível");
  expect(supabasePost).toHaveBeenCalledTimes(1);
});
