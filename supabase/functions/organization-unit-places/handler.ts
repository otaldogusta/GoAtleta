import { buildCorsHeaders, corsPreflight } from "../_shared/cors.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const places = "https://places.googleapis.com/v1/places";
const geoapifyAutocomplete = "https://api.geoapify.com/v1/geocode/autocomplete";
const suggestionLimit = 5;

type GeoapifyResult = {
  place_id?: string;
  name?: string;
  formatted?: string;
  address_line1?: string;
  lat?: number;
  lon?: number;
};
type Prediction = { placePrediction?: { placeId?: string; structuredFormat?: {
  mainText?: { text?: string }; secondaryText?: { text?: string };
} } };
type ProfileContent = { photo: boolean; phone: boolean };
type PhotoResource = { name?: string; authorAttributions?: { displayName?: string; uri?: string }[] };
type PlaceDetails = {
  id?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  photos?: PhotoResource[];
  attributions?: { provider?: string; providerUri?: string }[];
};

function isProfileContent(value: unknown): value is ProfileContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { photo, phone } = value as Partial<ProfileContent>;
  return typeof photo === "boolean" && typeof phone === "boolean" && (photo || phone);
}

function safeLink(value: unknown): URL | undefined {
  if (typeof value !== "string") return;
  try {
    const uri = new URL(value.startsWith("//") ? "https:" + value : value);
    if ((uri.protocol === "https:" || uri.protocol === "http:") && !uri.username && !uri.password) return uri;
  } catch { /* Ignore unusable upstream links. */ }
}

function placeAttributions(value: PlaceDetails["attributions"]) {
  const sources = Array.isArray(value) ? value : [];
  const attributionLinks = sources.flatMap(item => {
    const provider = item?.provider;
    const uri = safeLink(item?.providerUri);
    return provider && uri ? [{ provider, url: uri.href }] : [];
  });
  return { attributions: sources.map(item => item?.provider).filter(Boolean),
    ...(attributionLinks.length ? { attributionLinks } : {}) };
}

async function getProfilePhoto(request: typeof fetch, key: string, placeId: string, photos: PlaceDetails["photos"]) {
  if (!Array.isArray(photos)) return;
  const prefix = `places/${placeId}/photos/`;
  const selected = photos.find(photo =>
    typeof photo?.name === "string" && photo.name.startsWith(prefix) && /^[A-Za-z0-9_-]+$/.test(photo.name.slice(prefix.length))
  );
  if (!selected?.name) return;
  const resource = selected.name + "/media";
  try {
    const params = new URLSearchParams({ maxWidthPx: "900", maxHeightPx: "900", skipHttpRedirect: "true" });
    const response = await request(`https://places.googleapis.com/v1/${resource}?${params}`, {
      headers: { "X-Goog-Api-Key": key }, signal: AbortSignal.timeout(8000), redirect: "error",
    });
    if (!response.ok) return;
    const result = await response.json();
    if (result?.name !== undefined && result.name !== resource) return;
    const uri = safeLink(result?.photoUri);
    if (!uri || uri.protocol !== "https:" || uri.port || !uri.hostname.endsWith(".googleusercontent.com") ||
        uri.searchParams.has("key") || uri.href.includes(key)) return;
    const authors = (Array.isArray(selected.authorAttributions) ? selected.authorAttributions : []).flatMap(author => {
      const name = typeof author?.displayName === "string" ? author.displayName.trim() : "";
      if (!name) return [];
      const link = safeLink(author.uri);
      return [{ name, ...(link ? { url: link.href } : {}) }];
    });
    return { uri: uri.href, authors };
  } catch { /* The phone remains available when the photo request fails. */ }
}

export async function handleUnitPlaces(req: Request, request = fetch, env = Deno.env.get) {
  const json = (status: number, data: unknown) => Response.json(data, {
    status, headers: { ...buildCorsHeaders(req), "Cache-Control": "no-store" },
  });
  const error = (status: number, code: string) => json(status, { code, error: code });
  if (req.method === "OPTIONS") return corsPreflight(req);
  if (req.method !== "POST") return error(405, "INVALID_METHOD");
  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer \S+$/i.test(authorization)) return error(401, "UNAUTHORIZED");
  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload !== "object") return error(400, "INVALID_REQUEST");
  const { organizationId, sessionToken, placeId, provider, addressOnly, profileContent } = payload;
  const input = typeof payload.input === "string" ? payload.input.trim() : "";
  const details = placeId !== undefined;
  const useGeoapify = provider === "geoapify";
  const useGoogleProfile = provider === "google-profile";
  const profile = isProfileContent(profileContent) ? profileContent : undefined;
  if (typeof organizationId !== "string" || !uuid.test(organizationId) ||
      typeof sessionToken !== "string" || !uuid.test(sessionToken) ||
      (provider !== undefined && !useGeoapify && !useGoogleProfile) || (useGeoapify && details) ||
      (addressOnly !== undefined && (addressOnly !== true || !details)) ||
      (useGoogleProfile ? !profile || !details || addressOnly !== undefined : profileContent !== undefined) ||
      (details ? payload.input !== undefined || typeof placeId !== "string" || !/^[A-Za-z0-9_-]{1,255}$/.test(placeId)
        : input.length < 2 || input.length > 200)) return error(400, "INVALID_REQUEST");
  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY");
  if (!url || !anon) return error(503, "PLACES_UNAVAILABLE");
  try {
    const access = await request(url + "/rest/v1/rpc/is_org_admin", {
      method: "POST", headers: { authorization, apikey: anon, "Content-Type": "application/json" },
      body: JSON.stringify({ org_id: organizationId }), signal: AbortSignal.timeout(8000),
    });
    if (!access.ok) return access.status === 401 || access.status === 403
      ? error(access.status, "UNAUTHORIZED") : error(503, "PLACES_UNAVAILABLE");
    if ((await access.json()) !== true) return error(403, "ORG_FORBIDDEN");

    if (useGeoapify) {
      const key = env("GEOAPIFY_API_KEY")?.trim();
      if (!key) return error(503, "PLACES_NOT_CONFIGURED");
      const query = new URLSearchParams({
        text: input, lang: "pt", filter: "countrycode:br",
        limit: String(suggestionLimit), format: "json", apiKey: key,
      });
      const response = await request(geoapifyAutocomplete + "?" + query, {
        signal: AbortSignal.timeout(8000), redirect: "error",
      });
      if (response.status === 429) return error(429, "PLACES_RATE_LIMIT");
      if (!response.ok) return error(503, "PLACES_UNAVAILABLE");

      const data = await response.json();
      if (!Array.isArray(data?.results)) return error(503, "PLACES_UNAVAILABLE");
      const suggestions = (data.results as (GeoapifyResult | null)[]).flatMap(place => {
        if (!place || typeof place.place_id !== "string" || !place.place_id.trim() ||
            typeof place.lat !== "number" || !Number.isFinite(place.lat) || Math.abs(place.lat) > 90 ||
            typeof place.lon !== "number" || !Number.isFinite(place.lon) || Math.abs(place.lon) > 180) return [];
        const address = typeof place.formatted === "string" ? place.formatted.trim() : "";
        const name = [place.name, place.address_line1, address].find(
          value => typeof value === "string" && value.trim(),
        )?.trim();
        return name ? [{
          placeId: place.place_id,
          name,
          address,
          provider: "geoapify",
          latitude: place.lat,
          longitude: place.lon,
        }] : [];
      }).slice(0, suggestionLimit);
      return json(200, { suggestions });
    }

    const key = env("GOOGLE_PLACES_API_KEY");
    if (!key) return error(503, "PLACES_NOT_CONFIGURED");
    if (profile) {
      const bindingFilter = new URLSearchParams({
        organization_id: "eq." + organizationId, place_id: "eq." + placeId, select: "place_id", limit: "1",
      });
      const binding = await request(url + "/rest/v1/organization_unit_places?" + bindingFilter, {
        headers: { authorization, apikey: anon }, signal: AbortSignal.timeout(8000), redirect: "error",
      });
      if (!binding.ok) return binding.status === 401 || binding.status === 403
        ? error(binding.status, "UNAUTHORIZED") : error(503, "PLACES_UNAVAILABLE");
      const matches = await binding.json();
      if (!Array.isArray(matches) || !matches.some(row => row?.place_id === placeId)) return error(404, "PLACE_NOT_FOUND");

      const mask = ["id", "attributions"];
      if (profile.phone) mask.push("internationalPhoneNumber", "nationalPhoneNumber");
      if (profile.photo) mask.push("photos");
      const params = new URLSearchParams({ languageCode: "pt-BR", regionCode: "BR" });
      const response = await request(places + "/" + encodeURIComponent(placeId) + "?" + params, {
        headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": mask.join(",") },
        signal: AbortSignal.timeout(8000), redirect: "error",
      });
      if (response.status === 429) return error(429, "PLACES_RATE_LIMIT");
      if (response.status === 404) return error(404, "PLACE_NOT_FOUND");
      if (!response.ok) return error(503, "PLACES_UNAVAILABLE");
      const data: PlaceDetails = await response.json();
      if (data?.id !== placeId) return error(503, "PLACES_UNAVAILABLE");
      const phone = profile.phone ? [data.internationalPhoneNumber, data.nationalPhoneNumber]
        .find(value => typeof value === "string" && value.trim())?.trim() : undefined;
      const photo = profile.photo ? await getProfilePhoto(request, key, placeId, data.photos) : undefined;
      return json(200, { placeId, ...(phone && { phone }), ...(photo && { photo }), ...placeAttributions(data.attributions) });
    }

    const format = "suggestions.placePrediction.";
    const headers = {
      "X-Goog-Api-Key": key, "Content-Type": "application/json",
      "X-Goog-FieldMask": details ? (addressOnly ? "id,formattedAddress,attributions" : "id,displayName,formattedAddress,attributions") :
        [format + "placeId", format + "structuredFormat"].join(","),
    };
    const response = details ? await request(places + "/" + encodeURIComponent(placeId) + "?" +
      new URLSearchParams({ sessionToken, languageCode: "pt-BR", regionCode: "BR" }),
      { headers, signal: AbortSignal.timeout(8000) }) :
      await request(places + ":autocomplete", { method: "POST", headers, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ input, sessionToken, languageCode: "pt-BR", regionCode: "br" }) });
    if (!response.ok) {
      if (response.status === 429) return error(429, "PLACES_RATE_LIMIT");
      if (details && response.status === 404) return error(404, "PLACE_NOT_FOUND");
      return error(503, "PLACES_UNAVAILABLE");
    }
    const data = await response.json();
    if (details) {
      if (!data.id || (!addressOnly && !data.displayName?.text)) return error(503, "PLACES_UNAVAILABLE");
      return json(200, { placeId: data.id, ...(!addressOnly ? { name: data.displayName.text } : {}),
        address: data.formattedAddress ?? "", ...placeAttributions(data.attributions) });
    }
    const suggestions = ((data.suggestions ?? []) as Prediction[]).flatMap(({ placePrediction: p }) =>
      p?.placeId && p.structuredFormat?.mainText?.text ? [{ placeId: p.placeId,
        name: p.structuredFormat.mainText.text, address: p.structuredFormat.secondaryText?.text ?? "" }] : []);
    return json(200, { suggestions });
  } catch {
    return error(503, "PLACES_UNAVAILABLE");
  }
}
