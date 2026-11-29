import { handleUnitPlaces } from "./handler.ts";

const uuid = "12345678-1234-4234-8234-123456789012";
const env = (name: string) => ({
  SUPABASE_URL: "https://backend.test",
  SUPABASE_ANON_KEY: "anon",
  GOOGLE_PLACES_API_KEY: "provider",
  GEOAPIFY_API_KEY: "geoapify-test",
}[name]);

function call(body: object, request: typeof fetch, config = env) {
  return handleUnitPlaces(new Request("http://localhost/", { method: "POST",
    headers: { authorization: "Bearer test" }, body: JSON.stringify({ organizationId: uuid, sessionToken: uuid, ...body }) }), request, config);
}
function check(condition: unknown) { if (!condition) throw Error("Unexpected response"); }

function mockFetch(response: (url: RequestInfo | URL, options?: RequestInit) => Response): typeof fetch {
  return (url, options) => Promise.resolve(response(url, options));
}

Deno.test("requires an admin before consulting Places, and reports an unconfigured key", async () => {
  const denied = await call({ input: "quadra" }, mockFetch(url => {
    check(String(url).startsWith("https://backend.test/")); return Response.json(false);
  }));
  check(denied.status === 403);
  const missing = await call({ input: "quadra" }, mockFetch(() => Response.json(true)), k => k === "GOOGLE_PLACES_API_KEY" ? undefined : env(k));
  check((await missing.json()).code === "PLACES_NOT_CONFIGURED");
});

Deno.test("only sends typed search and session to Google, then resolves the selected place", async () => {
  const wire = mockFetch((url, options) => {
    if (String(url).startsWith("https://backend.test/")) return Response.json(true);
    check(!new Headers(options?.headers).has("authorization"));
    if (String(url).endsWith(":autocomplete")) {
      const body = JSON.parse(String(options?.body));
      check(body.input === "quadra" && body.sessionToken === uuid && !body.organizationId);
      return Response.json({ suggestions: [{ placePrediction: { placeId: "id1", structuredFormat: {
        mainText: { text: "Quadra" }, secondaryText: { text: "Curitiba" },
      } } }] });
    }
    check(String(url).includes("/id1?sessionToken=" + uuid));
    return Response.json({ id: "id1", displayName: { text: "Quadra" }, formattedAddress: "Curitiba", attributions: [{ provider: "Fonte" }] });
  });
  check((await (await call({input: "quadra"}, wire)).json()).suggestions[0].address === "Curitiba");
  check((await (await call({placeId: "id1"}, wire)).json()).attributions[0] === "Fonte");
  check((await call({placeId: "../other"}, wire)).status === 400);
});

Deno.test("Geoapify returns a complete location with coordinates and a Brazil filter", async () => {
  const wire = mockFetch((input, options) => {
    const url = new URL(String(input));
    if (url.origin === "https://backend.test") {
      check(url.pathname === "/rest/v1/rpc/is_org_admin");
      check(JSON.parse(String(options?.body)).org_id === uuid);
      return Response.json(true);
    }
    check(url.origin === "https://api.geoapify.com");
    check(url.pathname === "/v1/geocode/autocomplete");
    check(url.searchParams.get("text") === "Quadra & Ginásio");
    check(url.searchParams.get("apiKey") === "geoapify-test");
    check(url.searchParams.get("lang") === "pt");
    check(url.searchParams.get("filter") === "countrycode:br");
    check(url.searchParams.get("format") === "json");
    check(url.searchParams.get("limit") === "5");
    check(!String(input).includes(uuid));
    check(!new Headers(options?.headers).has("authorization"));
    check(options?.redirect === "error");
    return Response.json({
      results: [
        null,
        { place_id: "missing-coordinates", name: "Parque" },
        { place_id: "out-of-bounds", name: "Parque", lat: -91, lon: -49.2 },
        { place_id: "geo1", address_line1: "Rua 1", formatted: "Rua 1, Curitiba", lat: -25.4, lon: -49.2 },
      ],
    });
  });
  const result = await call({ input: " Quadra & Ginásio ", provider: "geoapify" }, wire);
  check(result.status === 200);
  const { suggestions } = await result.json();
  check(suggestions.length === 1);
  const [place] = suggestions;
  check(place.provider === "geoapify" && place.placeId === "geo1");
  check(place.name === "Rua 1" && place.address === "Rua 1, Curitiba");
  check(place.latitude === -25.4 && place.longitude === -49.2);
  check(!JSON.stringify(place).includes("geoapify-test"));
});

Deno.test("uses the address-only Google field mask and returns safe attribution links", async () => {
  const wire = mockFetch((url, options) => {
    if (String(url).startsWith("https://backend.test/")) return Response.json(true);
    check(String(url).includes("/id1?sessionToken=" + uuid));
    check(new Headers(options?.headers).get("X-Goog-FieldMask") === "id,formattedAddress,attributions");
    return Response.json({ id: "id1", formattedAddress: "Curitiba", attributions: [
      { provider: "Fonte", providerUri: "https://example.com/source" },
      { provider: "Outra", providerUri: "javascript:alert(1)" },
    ] });
  });
  const response = await call({ placeId: "id1", addressOnly: true }, wire);
  check(response.status === 200);
  const result = await response.json();
  check(result.name === undefined && result.address === "Curitiba" && result.attributions.length === 2);
  check(result.attributionLinks.length === 1 && result.attributionLinks[0].url === "https://example.com/source");
});

Deno.test("resolves profile content only for a linked Google place and uses fresh media with attribution", async () => {
  const requests: string[] = [];
  const wire = mockFetch((input, options) => {
    const url = new URL(String(input));
    requests.push(url.pathname);
    const headers = new Headers(options?.headers);
    if (url.pathname.endsWith("/rpc/is_org_admin")) return Response.json(true);
    if (url.pathname.endsWith("/organization_unit_places")) {
      check(headers.get("authorization") === "Bearer test" && headers.get("apikey") === "anon");
      check(url.searchParams.get("organization_id") === "eq." + uuid);
      check(url.searchParams.get("place_id") === "eq.id1");
      check(url.searchParams.get("select") === "place_id");
      return Response.json([{ place_id: "id1" }]);
    }
    check(url.origin === "https://places.googleapis.com" && headers.get("x-goog-api-key") === "provider");
    check(!headers.has("authorization") && !url.searchParams.has("sessionToken") && options?.redirect === "error");
    if (url.pathname === "/v1/places/id1") {
      check(headers.get("X-Goog-FieldMask") === "id,attributions,internationalPhoneNumber,nationalPhoneNumber,photos");
      return Response.json({
        id: "id1", internationalPhoneNumber: "+55 41 91234-5678",
        attributions: [{ provider: "Fonte", providerUri: "https://example.com/data" }],
        photos: [
          { name: "places/other/photos/foreign" },
          { name: "places/id1/photos/../bad" },
          { name: "places/id1/photos/selected", authorAttributions: [
            { displayName: "Autoria", uri: "//maps.google.com/maps/contrib/101563" },
            { displayName: "Outra", uri: "javascript:alert(1)" },
          ] },
        ],
      });
    }
    check(url.pathname === "/v1/places/id1/photos/selected/media");
    check(url.searchParams.get("maxWidthPx") === "900" && url.searchParams.get("maxHeightPx") === "900");
    check(url.searchParams.get("skipHttpRedirect") === "true" && !url.searchParams.has("key"));
    return Response.json({ name: "places/id1/photos/selected/media", photoUri: "https://lh3.googleusercontent.com/p/cover" });
  });
  const result = await call({ provider: "google-profile", placeId: "id1", profileContent: { phone: true, photo: true } }, wire);
  const body = await result.json();
  check(result.status === 200 && result.headers.get("Cache-Control") === "no-store");
  check(body.placeId === "id1" && body.phone === "+55 41 91234-5678");
  check(body.photo.uri === "https://lh3.googleusercontent.com/p/cover");
  check(body.photo.authors.length === 2 && body.photo.authors[0].name === "Autoria");
  check(body.photo.authors[0].url === "https://maps.google.com/maps/contrib/101563");
  check(body.photo.authors[1].url === undefined);
  check(body.attributions[0] === "Fonte" && body.attributionLinks[0].url === "https://example.com/data");
  check(requests.length === 4 && !JSON.stringify(body).includes("Bearer"));
});

Deno.test("scopes profile content before using Google and refuses unlinked or malformed requests", async () => {
  const profile = { provider: "google-profile", placeId: "id1", profileContent: { photo: false, phone: true } };
  const noUpstream = mockFetch(() => { throw new Error("Unexpected upstream call"); });
  for (const invalid of [
    { ...profile, provider: undefined },
    { ...profile, provider: "geoapify" },
    { ...profile, profileContent: undefined },
    { ...profile, profileContent: { photo: false, phone: false } },
    { ...profile, profileContent: { photo: false, phone: "true" } },
    { ...profile, profileContent: null },
    { ...profile, placeId: "geoapify:1,2" },
    { ...profile, addressOnly: true },
    { provider: profile.provider, input: "Ginásio", profileContent: profile.profileContent },
  ]) check((await call(invalid, noUpstream)).status === 400);
  const denied = await call(profile, mockFetch(input => {
    check(String(input).endsWith("/rpc/is_org_admin"));
    return Response.json(false);
  }));
  check(denied.status === 403);
  const unlinked = await call(profile, mockFetch(input => {
    const url = new URL(String(input));
    check(url.origin === "https://backend.test");
    return Response.json(url.pathname.endsWith("/rpc/is_org_admin") ? true : [{ place_id: "id2" }]);
  }));
  check(unlinked.status === 404 && (await unlinked.json()).code === "PLACE_NOT_FOUND");
});

Deno.test("returns only requested fields and preserves phone when photo media is unavailable or unsafe", async () => {
  for (const photo of [false, true]) {
    let mediaCalls = 0;
    const wire = mockFetch((input, options) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/rpc/is_org_admin")) return Response.json(true);
      if (url.pathname.endsWith("/organization_unit_places")) return Response.json([{ place_id: "id1" }]);
      if (url.pathname === "/v1/places/id1") {
        const mask = new Headers(options?.headers).get("X-Goog-FieldMask");
        check(mask === "id,attributions,internationalPhoneNumber,nationalPhoneNumber" + (photo ? ",photos" : ""));
        return Response.json({ id: "id1", nationalPhoneNumber: "(41) 91234-5678", photos: [
          { name: "places/id1/photos/selected" },
        ] });
      }
      mediaCalls++;
      return Response.json({ photoUri: "https://evil.test/secret" });
    });
    const result = await call({ provider: "google-profile", placeId: "id1", profileContent: { phone: true, photo } }, wire);
    const body = await result.json();
    check(result.status === 200 && body.phone === "(41) 91234-5678" && body.photo === undefined);
    check(mediaCalls === (photo ? 1 : 0));
  }
});

Deno.test("Geoapify only handles explicit admin autocomplete and reports configuration and rate limits", async () => {
  const input = { provider: "geoapify", input: "quadra" };
  const onlyAuth = mockFetch(url => {
    check(String(url).startsWith("https://backend.test/"));
    return Response.json(true);
  });
  const denied = await call(input, mockFetch(url => {
    check(String(url).startsWith("https://backend.test/"));
    return Response.json(false);
  }));
  check(denied.status === 403);
  const missing = await call(input, onlyAuth, name => name === "GEOAPIFY_API_KEY" ? undefined : env(name));
  check((await missing.json()).code === "PLACES_NOT_CONFIGURED");
  const noAuth = await handleUnitPlaces(new Request("http://localhost/", {
    method: "POST", body: JSON.stringify(input),
  }), mockFetch(() => { throw new Error("Unexpected upstream call"); }), env);
  check(noAuth.status === 401);
  const geoDetails = await call({ provider: "geoapify", placeId: "geo1" }, onlyAuth);
  check(geoDetails.status === 400);
  check((await call({ ...input, provider: "unknown" }, onlyAuth)).status === 400);
  const limited = await call(input, mockFetch(url => String(url).startsWith("https://backend.test/")
    ? Response.json(true)
    : new Response(null, { status: 429 })));
  check(limited.status === 429 && (await limited.json()).code === "PLACES_RATE_LIMIT");
  const failed = await call(input, mockFetch(url => String(url).startsWith("https://backend.test/")
    ? Response.json(true)
    : Response.json({ message: "private provider error" }, { status: 403 })));
  check(failed.status === 503 && (await failed.json()).code === "PLACES_UNAVAILABLE");
});
