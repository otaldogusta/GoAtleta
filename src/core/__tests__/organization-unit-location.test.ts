import { geoapifyUnitPlaceReference, organizationUnitGoogleMapsUrl, parseGoogleMapsPlaceLink } from "../organization-unit-location";

it("opens a Geoapify location at its saved coordinates in Google Maps", () => {
  const reference = geoapifyUnitPlaceReference(-25.4321877, -49.2240894);
  const url = new URL(organizationUnitGoogleMapsUrl(reference)!);
  expect(url.origin).toBe("https://www.google.com");
  expect(url.searchParams.get("query")).toBe("-25.4321877,-49.2240894");
  expect(url.searchParams.has("query_place_id")).toBe(false);
});

it("preserves Google place IDs already associated with units", () => {
  const url = new URL(organizationUnitGoogleMapsUrl("ChIJ-Ab_c", "Capão da Imbuia")!);
  expect(url.searchParams.get("query")).toBe("Capão da Imbuia");
  expect(url.searchParams.get("query_place_id")).toBe("ChIJ-Ab_c");
});

it("rejects invalid coordinates at both boundaries", () => {
  expect(() => geoapifyUnitPlaceReference(NaN, 0)).toThrow("coordenadas");
  expect(() => geoapifyUnitPlaceReference(0, -181)).toThrow("coordenadas");
  expect(organizationUnitGoogleMapsUrl("geoapify:91,-49.2")).toBeNull();
  expect(organizationUnitGoogleMapsUrl("geoapify:,")).toBeNull();
});

it("keeps the exact Maps place from a pasted desktop link and drops tracking", () => {
  const location = "https://www.google.com/maps/place/Rede+Esportes+centro+esportivo/@-25.44,-49.18,17z/data=!3d-25.4427642!4d-49.1893902";
  const parsed = parseGoogleMapsPlaceLink(location + "?entry=ttu&g_ep=tracking")!;
  expect(parsed.name).toBe("Rede Esportes centro esportivo");
  expect(organizationUnitGoogleMapsUrl(parsed.reference)).toBe(location);
});

it("accepts a Google share link and a coordinate pin", () => {
  const share = "https://maps.app.goo.gl/AbC123";
  expect(organizationUnitGoogleMapsUrl(parseGoogleMapsPlaceLink(share + "?g_st=ic")!.reference)).toBe(share);
  const pin = parseGoogleMapsPlaceLink("https://maps.google.com/maps?q=-25.44,%20-49.18")!;
  expect(new URL(organizationUnitGoogleMapsUrl(pin.reference)!).searchParams.get("query")).toBe("-25.44,-49.18");
});

it("rejects unrelated links, plain maps searches and invalid coordinates", () => {
  for (const value of [
    "https://www.google.com.evil.test/maps/place/Quadra",
    "https://www.google.com@evil.test/maps/place/Quadra",
    "https://www.google.com/url?q=https://evil.test/",
    "https://www.google.com/maps/search/?query=Quadra",
    "https://www.google.com/maps/search/?query=99,0",
  ]) expect(parseGoogleMapsPlaceLink(value)).toBeNull();
  expect(organizationUnitGoogleMapsUrl("google-maps:https://evil.test/")).toBeNull();
});
