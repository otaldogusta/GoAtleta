import { fetchGoogleUnitProfileContent, resolveGoogleUnitPlace, suggestUnitPlaces } from "../organization-unit-places";

const mockIdentity = { userId: "user-qa", generation: 2 };
let mockOrg = "org-qa";
jest.mock("../config", () => ({ SUPABASE_URL: "https://qa.invalid", SUPABASE_ANON_KEY: "qa-anon" }));
jest.mock("../../auth/session", () => ({
  getSessionIdentity: () => mockIdentity, assertSessionIdentity: jest.fn(),
  getValidAccessToken: async () => "qa-token",
}));
jest.mock("../../db/client", () => ({
  getActiveOrganizationId: async () => mockOrg, getReadCacheGeneration: () => 1,
}));
const signal = new AbortController().signal;
const place = { name: "Quadra", address: "Rua QA", placeId: "id1", provider: "geoapify", latitude: -25.4, longitude: -49.2 };
const googlePlace = { name: "Quadra", address: "Rua QA", placeId: "ChIJTest" };
const response = (status: number, body: unknown) => ({ status, ok: status === 200, json: async () => body }) as Response;
const missingGoogle = () => response(503, { code: "PLACES_NOT_CONFIGURED" });
const mockGeoapify = (suggestions: unknown[]) => jest.spyOn(global, "fetch").mockImplementation(async (_url, options) =>
  JSON.parse(String(options?.body)).provider === "geoapify" ? response(200, { suggestions }) : missingGoogle()
);
afterEach(() => { jest.restoreAllMocks(); mockOrg = "org-qa"; });

it("requests only the selected profile fields for the linked place and retains photo credits", async () => {
  const photo = { uri: "https://lh3.googleusercontent.com/test-cover", authors: [
    { name: "Autor QA", url: "https://www.google.com/maps/contrib/123" },
  ] };
  const send = jest.spyOn(global, "fetch").mockResolvedValue(response(200, {
    placeId: googlePlace.placeId, phone: "+55 41 3333-1111", photo, attributions: ["Fonte QA"],
  }));
  const profileContent = { photo: true, phone: false };
  await expect(fetchGoogleUnitProfileContent(mockOrg, googlePlace.placeId, profileContent, signal))
    .resolves.toEqual({ placeId: googlePlace.placeId, photo, attributions: ["Fonte QA"] });
  expect(send).toHaveBeenCalledTimes(1);
  const [, options] = send.mock.calls[0];
  expect(options?.signal).toBe(signal);
  expect(JSON.parse(String(options?.body))).toEqual({
    organizationId: mockOrg, placeId: googlePlace.placeId, provider: "google-profile", profileContent, sessionToken: expect.any(String),
  });
});

it("keeps the phone if an invalid image is returned and rejects a different linked place", async () => {
  const phone = "+55 41 3333-1111";
  const fields = { photo: true, phone: true };
  const send = jest.spyOn(global, "fetch").mockResolvedValueOnce(response(200, {
    placeId: googlePlace.placeId, phone, photo: { uri: "https://googleusercontent.com.example.org/photo", authors: [] },
  })).mockResolvedValueOnce(response(200, { placeId: "another-place" }));
  await expect(fetchGoogleUnitProfileContent(mockOrg, googlePlace.placeId, fields, signal))
    .resolves.toEqual({ placeId: googlePlace.placeId, phone, attributions: [] });
  await expect(fetchGoogleUnitProfileContent(mockOrg, googlePlace.placeId, fields, signal))
    .rejects.toThrow("Resposta de locais inválida");
  expect(send).toHaveBeenCalledTimes(2);
});

it("prioritizes Google and preserves the provider's result order without filtering", async () => {
  const anotherPlace = { ...googlePlace, name: "Centro esportivo", placeId: "ChIJOther" };
  const send = jest.spyOn(global, "fetch").mockResolvedValue(response(200, { suggestions: [googlePlace, anotherPlace] }));
  await expect(suggestUnitPlaces(mockOrg, "rede esportes pinhais", "session-qa", signal)).resolves.toEqual([
    { ...googlePlace, provider: "google" }, { ...anotherPlace, provider: "google" },
  ]);
  const [url, options] = send.mock.calls[0];
  expect(url).toBe("https://qa.invalid/functions/v1/organization-unit-places");
  expect(JSON.parse(String(options?.body))).toEqual({ organizationId: mockOrg, input: "rede esportes pinhais", sessionToken: "session-qa" });
  expect(options?.signal).toBe(signal);
  expect(send).toHaveBeenCalledTimes(1);
});

it("uses Geoapify when Google is not configured", async () => {
  const send = mockGeoapify([place]);
  await expect(suggestUnitPlaces(mockOrg, "quadra", "session-qa", signal)).resolves.toEqual([place]);
  expect(send).toHaveBeenCalledTimes(2);
  const [, options] = send.mock.calls[1];
  expect(JSON.parse(String(options?.body))).toEqual({ organizationId: mockOrg, input: "quadra", sessionToken: "session-qa", provider: "geoapify" });
  expect(options?.signal).toBe(signal);
});

it("requires Geoapify results with safe coordinates", async () => {
  const send = jest.spyOn(global, "fetch");
  for (const invalid of [{ ...place, longitude: 200 }, { ...place, provider: "google" }, { ...place, latitude: undefined }]) {
    send.mockResolvedValueOnce(missingGoogle()).mockResolvedValueOnce(response(200, { suggestions: [invalid] }));
    await expect(suggestUnitPlaces(mockOrg, "quadra", "session-qa", signal)).rejects.toThrow("Resposta de locais inválida");
  }
});

it("hides results matching only isolated words from an institution and city query", async () => {
  const suggestions = [
    { ...place, name: "Rua dos Esportes", address: "São José dos Pinhais, PR" },
    { ...place, name: "Centro de Artes e Esportes Unificados", address: "Pinhais, PR" },
    { ...place, name: "Rede Mundi Moda & Esportes", address: "Santa Clara do Sul, RS" },
  ];
  mockGeoapify(suggestions);
  await expect(suggestUnitPlaces(mockOrg, "REDE ESPORTES PINHAIS", "session-qa", signal)).resolves.toEqual([]);
});

it("ranks a matching name first and accepts accents and an unfinished last word", async () => {
  const addressMatch = { ...place, name: "Complexo Esportivo", address: "Rua Rede Esportes, Pinhais, PR" };
  const nameMatch = { ...place, name: "Rede Esportes", address: "Rua do Centro, Pinhais, PR" };
  const streetMatch = { ...place, name: "Rua Nicácio Riquelme 220", address: "Rua Nicácio Riquelme 220, Curitiba, PR" };
  mockGeoapify([addressMatch, nameMatch, streetMatch]);
  await expect(suggestUnitPlaces(mockOrg, "rede esportes pinhais", "session-qa", signal)).resolves.toEqual([nameMatch, addressMatch]);
  await expect(suggestUnitPlaces(mockOrg, "rua nicacio riqu", "session-qa", signal)).resolves.toEqual([streetMatch]);
  await expect(suggestUnitPlaces(mockOrg, "nicacio riquelme 22", "session-qa", signal)).resolves.toEqual([]);
});

it("discards stale scope and localizes provider-unavailable errors", async () => {
  const send = jest.spyOn(global, "fetch").mockResolvedValue(response(503, { code: "PLACES_NOT_CONFIGURED" }));
  await expect(suggestUnitPlaces("outra", "quadra", "session-qa", signal)).rejects.toThrow("Reabra");
  expect(send).not.toHaveBeenCalled();
  await expect(suggestUnitPlaces(mockOrg, "quadra", "session-qa", signal)).rejects.toThrow("não está configurada");
  expect(send).toHaveBeenCalledTimes(2);
  send.mockImplementationOnce(async () => { mockOrg = "other"; return missingGoogle(); });
  await expect(suggestUnitPlaces("org-qa", "quadra", "session-qa", signal)).rejects.toThrow("Reabra");
  expect(send).toHaveBeenCalledTimes(3);
});

it("preserves Google rate limits and empty results without calling Geoapify", async () => {
  const send = jest.spyOn(global, "fetch")
    .mockResolvedValueOnce(response(429, { code: "PLACES_RATE_LIMIT" }))
    .mockResolvedValueOnce(response(200, { suggestions: [] }));
  await expect(suggestUnitPlaces(mockOrg, "quadra", "session-qa", signal)).rejects.toThrow("Limite de buscas");
  expect(send).toHaveBeenCalledTimes(1);
  await expect(suggestUnitPlaces(mockOrg, "quadra", "session-qa", signal)).resolves.toEqual([]);
  expect(send).toHaveBeenCalledTimes(2);
});

it("resolves only the selected Google place with its original session and attributions", async () => {
  const suggestion = { ...googlePlace, provider: "google" as const };
  const details = { placeId: googlePlace.placeId, address: "Endereço confirmado", attributions: ["Fonte do local"] };
  const send = jest.spyOn(global, "fetch").mockResolvedValue(response(200, details));
  await expect(resolveGoogleUnitPlace(mockOrg, suggestion, "session-qa", signal))
    .resolves.toEqual({ ...suggestion, ...details });
  const [, options] = send.mock.calls[0];
  expect(JSON.parse(String(options?.body))).toEqual({
    organizationId: mockOrg, sessionToken: "session-qa", placeId: googlePlace.placeId, addressOnly: true,
  });
  expect(options?.signal).toBe(signal);
  send.mockResolvedValue(response(200, { ...details, placeId: "ChIJOther" }));
  await expect(resolveGoogleUnitPlace(mockOrg, suggestion, "session-qa", signal)).rejects.toThrow("Resposta de locais inválida");
});

it("accepts a legacy Google name and returns only safe attribution links", async () => {
  const suggestion = { ...googlePlace, provider: "google" as const };
  const safe = { provider: "Fonte do local", url: "https://example.org/source" };
  jest.spyOn(global, "fetch").mockResolvedValue(response(200, {
    ...googlePlace, name: "Nome completo", attributions: ["Fonte do local"], attributionLinks: [
      safe, { provider: "A", url: "javascript:alert(1)" }, { provider: "B", url: "https://user:password@example.org/" },
    ],
  }));
  await expect(resolveGoogleUnitPlace(mockOrg, suggestion, "session-qa", signal)).resolves.toEqual({
    ...suggestion, name: "Nome completo", attributions: ["Fonte do local"], attributionLinks: [safe],
  });
});
