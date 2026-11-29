const geoapifyPrefix = "geoapify:";
const googleMapsLinkPrefix = "google-maps:";
const mapsSearch = "https://www.google.com/maps/search/";
const mapsHosts = new Set(["google.com", "www.google.com", "maps.google.com", "google.com.br", "www.google.com.br", "maps.google.com.br"]);

export function parseGoogleMapsPlaceLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const sharedPin = url.hostname === "maps.app.goo.gl" && /^\/[a-z\d]+\/?$/i.test(url.pathname);
    const placeName = /^\/maps\/place\/([^/]+)/.exec(url.pathname)?.[1];
    if (!sharedPin && !mapsHosts.has(url.hostname)) return null;
    if (sharedPin || placeName) {
      const name = placeName ? decodeURIComponent(placeName.replace(/\+/g, " ")) : "Local compartilhado";
      return { name, reference: googleMapsLinkPrefix + url.origin + url.pathname };
    }
    if (!/^\/maps(?:\/search)?\/?$/.test(url.pathname)) return null;
    const query = (url.searchParams.get("query") ?? url.searchParams.get("q") ?? "").trim();
    const placeId = url.searchParams.get("query_place_id");
    const coordinates = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(query);
    const validPin = coordinates && validCoordinates(Number(coordinates[1]), Number(coordinates[2]));
    if (!validPin && !(placeId && /^[A-Za-z0-9_=-]+$/.test(placeId) && query)) return null;
    const search = new URLSearchParams({ api: "1", query: validPin ? coordinates.slice(1).join(",") : query });
    if (!validPin && placeId) search.set("query_place_id", placeId);
    return { name: validPin ? "Ponto no Google Maps" : query, reference: googleMapsLinkPrefix + mapsSearch + "?" + search };
  } catch {
    return null;
  }
}

function validCoordinates(latitude: number, longitude: number) {
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

export function geoapifyUnitPlaceReference(latitude: number, longitude: number): string {
  if (!validCoordinates(latitude, longitude)) throw new Error("O local selecionado tem coordenadas inválidas.");
  return geoapifyPrefix + latitude.toFixed(7) + "," + longitude.toFixed(7);
}

export function isGeoapifyUnitPlaceReference(placeReference: string): boolean {
  return placeReference.startsWith(geoapifyPrefix);
}

export function organizationUnitGoogleMapsUrl(placeReference: string, unitName = "Local"): string | null {
  if (placeReference.startsWith(googleMapsLinkPrefix)) {
    const place = parseGoogleMapsPlaceLink(placeReference.slice(googleMapsLinkPrefix.length));
    return place?.reference.slice(googleMapsLinkPrefix.length) ?? null;
  }
  const params = new URLSearchParams({ api: "1" });
  if (isGeoapifyUnitPlaceReference(placeReference)) {
    const coordinatePair = placeReference.slice(geoapifyPrefix.length);
    if (!/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(coordinatePair)) return null;
    const [latitude, longitude] = coordinatePair.split(",").map(Number);
    if (!validCoordinates(latitude, longitude)) return null;
    params.set("query", coordinatePair);
  } else {
    if (!placeReference || /[\s\u0000-\u001f\u007f]/.test(placeReference)) return null;
    params.set("query", unitName);
    params.set("query_place_id", placeReference);
  }
  return mapsSearch + "?" + params.toString();
}
