import { assertSessionIdentity, getSessionIdentity, getValidAccessToken } from "../auth/session";
import { createProfileRequestId } from "../core/profile-request-id";
import { getActiveOrganizationId, getReadCacheGeneration } from "../db/client";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

export type UnitPlace = {
  placeId: string;
  name: string;
  address: string;
  provider: "geoapify";
  latitude: number;
  longitude: number;
};

export type GoogleUnitPlace = {
  placeId: string;
  name: string;
  address: string;
  provider: "google";
};

type GoogleProfileFields = { photo: boolean; phone: boolean };

export type GoogleUnitProfileContent = {
  placeId: string;
  phone?: string;
  photo?: { uri: string; authors: { name: string; url?: string }[] };
  attributions: string[];
  attributionLinks?: { provider: string; url: string }[];
};

type PlacesRequest = { input: string; provider?: "geoapify" } | { placeId: string; addressOnly: true }
  | { placeId: string; provider: "google-profile"; profileContent: GoogleProfileFields };

const connectiveWords = new Set(["a", "as", "o", "os", "da", "das", "de", "do", "dos", "e", "em"]);

function searchWords(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function relevantPlaces(input: string, places: UnitPlace[]) {
  const typedWords = searchWords(input);
  const terms = typedWords.filter(word => !connectiveWords.has(word));
  if (!terms.length) return [];
  const lastWord = typedWords.at(-1);
  const exactQuery = typedWords.join(" ");
  return places.map(place => {
    const name = searchWords(place.name);
    const address = searchWords(place.address);
    const matches = (words: string[], term: string) => words.some(word =>
      word === term || (term === lastWord && /^[a-z]{3,}$/.test(term) && word.startsWith(term))
    );
    if (!terms.every(term => matches(name, term) || matches(address, term))) return null;
    const score = (name.join(" ") === exactQuery ? terms.length + 1 : 0) +
      terms.filter(term => matches(name, term)).length;
    return { place, score };
  }).filter(entry => entry !== null)
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.place);
}

function requestError(status: number, code?: string) {
  if (code === "PLACES_NOT_CONFIGURED" || (status === 404 && code !== "PLACE_NOT_FOUND"))
    return "A busca de locais ainda não está configurada neste ambiente.";
  if (status === 429) return "Limite de buscas atingido. Tente novamente em instantes.";
  if (status === 401) return "Entre novamente para buscar um local.";
  if (status === 403) return "Sua conta não pode configurar o local desta unidade.";
  return "Não foi possível buscar locais. Tente novamente.";
}

async function createPlacesRequest(organizationId: string, sessionToken: string, signal: AbortSignal) {
  const identity = getSessionIdentity();
  const generation = getReadCacheGeneration();
  const token = await getValidAccessToken();
  async function assertScope() {
    if (!token || !identity.userId || await getActiveOrganizationId() !== organizationId || getReadCacheGeneration() !== generation) {
      throw new Error("Reabra a ficha da instituição.");
    }
    assertSessionIdentity(identity);
    if (signal.aborted) throw new Error("Consulta cancelada.");
  }
  return async (payload: PlacesRequest) => {
    await assertScope();
    const response = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/organization-unit-places`, {
      method: "POST", signal, headers: {
        Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json",
      }, body: JSON.stringify({ organizationId, sessionToken, ...payload }),
    });
    const result = await response.json().catch(() => null);
    await assertScope();
    return { response, result };
  };
}

export async function suggestUnitPlaces(
  organizationId: string, input: string, sessionToken: string, signal: AbortSignal,
): Promise<(UnitPlace | GoogleUnitPlace)[]> {
  const request = await createPlacesRequest(organizationId, sessionToken, signal);
  const google = await request({ input });
  if (google.response.ok) {
    const suggestions: unknown = google.result?.suggestions;
    if (!Array.isArray(suggestions) || !suggestions.every(isGooglePlace)) {
      throw new Error("Resposta de locais inválida. Tente novamente.");
    }
    return suggestions.map(({ placeId, name, address }) => ({ placeId, name, address, provider: "google" }));
  }
  if (google.result?.code !== "PLACES_NOT_CONFIGURED") {
    throw new Error(requestError(google.response.status, google.result?.code));
  }

  const { response, result } = await request({ input, provider: "geoapify" });
  if (!response.ok) throw new Error(requestError(response.status, result?.code));
  if (!Array.isArray(result?.suggestions) || !result.suggestions.every(isPlace)) {
    throw new Error("Resposta de locais inválida. Tente novamente.");
  }
  return relevantPlaces(input, result.suggestions);
}

export async function resolveGoogleUnitPlace(
  organizationId: string, place: GoogleUnitPlace, sessionToken: string, signal: AbortSignal,
): Promise<GoogleUnitPlace & { attributions: string[]; attributionLinks?: { provider: string; url: string }[] }> {
  const request = await createPlacesRequest(organizationId, sessionToken, signal);
  const { response, result } = await request({ placeId: place.placeId, addressOnly: true });
  if (!response.ok) {
    if (result?.code === "PLACE_NOT_FOUND") throw new Error("Esse local não está mais disponível. Faça uma nova busca.");
    throw new Error(requestError(response.status, result?.code));
  }
  const attributions: unknown = result?.attributions;
  if (result?.placeId !== place.placeId || typeof result.address !== "string" ||
    !Array.isArray(attributions) || !attributions.every(item => typeof item === "string")) {
    throw new Error("Resposta de locais inválida. Tente novamente.");
  }
  const attributionLinks = readAttributionLinks(result.attributionLinks);
  return {
    ...place, name: typeof result.name === "string" && result.name.trim() ? result.name : place.name,
    address: result.address, attributions,
    ...(attributionLinks.length ? { attributionLinks } : {}),
  };
}

export async function fetchGoogleUnitProfileContent(
  organizationId: string, placeId: string, fields: GoogleProfileFields, signal = new AbortController().signal,
): Promise<GoogleUnitProfileContent> {
  const request = await createPlacesRequest(organizationId, createProfileRequestId(), signal);
  const { response, result } = await request({ placeId, provider: "google-profile", profileContent: fields });
  if (!response.ok) {
    if (result?.code === "PLACE_NOT_FOUND") throw new Error("Confira o vínculo da unidade no Google Maps.");
    throw new Error(requestError(response.status, result?.code));
  }
  if (result?.placeId !== placeId) throw new Error("Resposta de locais inválida. Tente novamente.");

  const attributions = Array.isArray(result.attributions)
    ? result.attributions.filter((item: unknown): item is string => typeof item === "string") : [];
  const attributionLinks = readAttributionLinks(result.attributionLinks);
  const phone = fields.phone && typeof result.phone === "string" ? result.phone.trim() : "";
  const photo = fields.photo ? readProfilePhoto(result.photo) : undefined;
  return { placeId, attributions, ...(attributionLinks.length ? { attributionLinks } : {}),
    ...(phone ? { phone } : {}), ...(photo ? { photo } : {}) };
}

function readProfilePhoto(photo: unknown): GoogleUnitProfileContent["photo"] {
  if (!photo || typeof photo !== "object") return;
  const { uri, authors } = photo as { uri?: unknown; authors?: unknown };
  if (typeof uri !== "string" || !Array.isArray(authors)) return;
  try {
    const url = new URL(uri);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !(url.hostname === "googleusercontent.com" || url.hostname.endsWith(".googleusercontent.com"))) return;
    const credits = authors.flatMap(author => {
      const name = typeof author?.name === "string" ? author.name.trim() : "";
      if (!name) return [];
      const [link] = readAttributionLinks([{ provider: name, url: author.url }]);
      return [link ? { name, url: link.url } : { name }];
    });
    return { uri: url.href, authors: credits };
  } catch {
    return undefined;
  }
}

function readAttributionLinks(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    const provider = typeof item?.provider === "string" ? item.provider.trim() : "";
    if (!provider || typeof item.url !== "string") return [];
    try {
      const url = new URL(item.url);
      if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return [];
      return [{ provider, url: url.href }];
    } catch {
      return [];
    }
  });
}

function isGooglePlace(value: unknown): value is Omit<GoogleUnitPlace, "provider"> {
  if (!value || typeof value !== "object" || "provider" in value) return false;
  const row = value as Partial<GoogleUnitPlace>;
  return typeof row.placeId === "string" && Boolean(row.placeId) && typeof row.name === "string"
    && typeof row.address === "string";
}

function isPlace(value: unknown): value is UnitPlace {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<UnitPlace>;
  return typeof row.placeId === "string" && Boolean(row.placeId) && typeof row.name === "string"
    && typeof row.address === "string" && row.provider === "geoapify"
    && typeof row.latitude === "number" && Math.abs(row.latitude) <= 90
    && typeof row.longitude === "number" && Math.abs(row.longitude) <= 180;
}
