import { Link } from "expo-router";
import { useLayoutEffect, useRef, useState } from "react";
import { Image, Linking, View } from "react-native";
import { TextInput } from "../../ui/KeyboardAwareFields";
import { resolveGoogleUnitPlace, suggestUnitPlaces, type GoogleUnitPlace, type UnitPlace } from "../../api/organization-unit-places";
import { geoapifyUnitPlaceReference, organizationUnitGoogleMapsUrl, parseGoogleMapsPlaceLink } from "../../core/organization-unit-location";
import { createProfileRequestId } from "../../core/profile-request-id";
import { isOrganizationProfileUnavailable, saveOrganizationUnitPlace } from "../../db/organization-profile";
import { compactUiMetrics as metrics, radius } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { useAppTheme } from "../../ui/app-theme";

export function PlacesAttribution() {
  const { colors } = useAppTheme();
  const linkStyle = { color: colors.muted, fontSize: metrics.metadataFontSize, textDecorationLine: "underline" as const };
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap, paddingVertical: metrics.smallGap }}>
    <Link href="https://www.geoapify.com/" style={linkStyle}>Powered by Geoapify</Link>
    <Link href="https://www.openstreetmap.org/copyright" style={linkStyle}>© OpenStreetMap</Link>
  </View>;
}

export function GooglePlacesAttribution({ providers = [], links = [], inline = false }: {
  providers?: string[];
  links?: { provider: string; url: string }[];
  inline?: boolean;
}) {
  const { colors, mode } = useAppTheme();
  const logo = mode === "dark"
    ? require("../../../assets/images/google-maps-attribution-dark.png")
    : require("../../../assets/images/google-maps-attribution-light.png");
  const linksByProvider = new Map(links.map(({ provider, url }) => [provider, url]));
  const names = [...new Set([...providers, ...linksByProvider.keys()])];
  const textStyle = { color: colors.muted, fontSize: metrics.metadataFontSize };
  const logoHeight = inline ? 16 : 18;
  const logoImage = <Image source={logo} style={{ width: logoHeight * (196 / 36), height: logoHeight }}
    resizeMode="contain" accessible accessibilityLabel="Google Maps" />;
  return <View style={inline
    ? { flexDirection: "row", flexWrap: "wrap", alignItems: "center", rowGap: metrics.smallGap }
    : { gap: 5, paddingTop: 10, paddingHorizontal: 10, paddingBottom: 5 }}>
    {inline ? <View style={{ paddingTop: 10, paddingHorizontal: 10, paddingBottom: 5 }}>{logoImage}</View> : logoImage}
    {names.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", flexShrink: 1, gap: metrics.smallGap }}>
      {names.map(provider => {
        const href = linksByProvider.get(provider);
        return href ? <Link key={provider} href={href} style={{ ...textStyle, textDecorationLine: "underline" }}>{provider}</Link>
          : <Text key={provider} style={textStyle}>{provider}</Text>;
      })}
    </View> : null}
  </View>;
}

export type UnitPlaceSelection = UnitPlace | Awaited<ReturnType<typeof resolveGoogleUnitPlace>> |
  { provider: "google-maps"; name: string; reference: string };

export function getUnitPlaceReference(place: UnitPlaceSelection) {
  if (place.provider === "google-maps") return place.reference;
  if (place.provider === "google") return place.placeId;
  return geoapifyUnitPlaceReference(place.latitude, place.longitude);
}

export function UnitPlaceSummary({ place }: { place: UnitPlaceSelection }) {
  const { colors } = useAppTheme();
  return <View style={{ gap: metrics.smallGap, borderLeftWidth: 2, borderColor: colors.border, paddingLeft: metrics.gap }}>
    <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, fontWeight: "700" }}>{place.name}</Text>
    {place.provider !== "google-maps" ? <>
      {place.address ? <Text style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>{place.address}</Text> : null}
      {place.provider === "google" ? <GooglePlacesAttribution providers={place.attributions} links={place.attributionLinks} /> : <PlacesAttribution />}
    </> : null}
  </View>;
}

export function UnitPlaceLink({ name, placeReference }: { name: string; placeReference: string }) {
  const { colors } = useAppTheme();
  const [failed, setFailed] = useState(false);
  const url = organizationUnitGoogleMapsUrl(placeReference, name);
  if (!url) return null;
  return <View style={{ alignItems: "flex-start" }}>
    <Pressable accessibilityRole="link" accessibilityLabel={`Abrir ${name} no Google Maps`}
      style={{ minHeight: metrics.touchTarget, justifyContent: "center" }}
      onPress={() => { setFailed(false); void Linking.openURL(url).catch(() => setFailed(true)); }}>
      <Text style={{ color: colors.text, fontSize: metrics.bodyFontSize, textDecorationLine: "underline" }}>Abrir no Google Maps</Text>
    </Pressable>
    {failed ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>Não foi possível abrir o Google Maps.</Text> : null}
  </View>;
}

type EditorProps = {
  organizationId: string; unit: string; previousPlaceId: string | null;
  onSaved: (place: UnitPlaceSelection, placeReference: string) => void; onCancel?: () => void; onReload: () => void;
  inline?: InlineUnitLocation;
};

export type InlineUnitLocation = {
  address: string;
  selection?: UnitPlaceSelection;
  onEditAddress: (address?: string) => void;
  onSelectPlace: (place: UnitPlaceSelection) => void;
  disabled: boolean;
  onResolvingChange: (resolving: boolean) => void;
};

const isUrlInput = (value: string) => /^[a-z][a-z\d+.-]*:/i.test(value);
const isLinkPrefix = (value: string) => /^h(?:t(?:t(?:p(?:s)?)?)?)?$/i.test(value);

export function OrganizationUnitPlaceEditor({ organizationId, unit, previousPlaceId, onSaved, onCancel, onReload, inline }: EditorProps) {
  const { colors } = useAppTheme();
  const inlineSelection = inline?.selection;
  const onResolvingChange = inline?.onResolvingChange;
  const [query, setQuery] = useState(() => inlineSelection?.provider === "google-maps"
    ? organizationUnitGoogleMapsUrl(inlineSelection.reference, unit) ?? inline?.address ?? ""
    : inline?.address ?? "");
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<(UnitPlace | GoogleUnitPlace)[]>();
  const [chosen, setChosen] = useState<UnitPlaceSelection>();
  const [busy, setBusy] = useState<"search" | "details" | "save" | null>(null);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef<AbortController | null>(null);
  const session = useRef("");
  const saving = useRef(false);
  const live = useRef(false);

  const cancelSearch = () => {
    if (timer.current) clearTimeout(timer.current);
    request.current?.abort();
    request.current = null;
  };
  useLayoutEffect(() => {
    live.current = true;
    return () => { live.current = false; cancelSearch(); onResolvingChange?.(false); };
  }, [onResolvingChange]);

  const search = (value: string) => {
    cancelSearch();
    setQuery(value);
    setChosen(undefined);
    setResults(undefined);
    setError("");
    onResolvingChange?.(false);
    const input = value.trim();
    inline?.onEditAddress(isUrlInput(input) || isLinkPrefix(input) ? undefined : value);
    if (isUrlInput(input)) {
      setBusy(null);
      session.current = "";
      const place = parseGoogleMapsPlaceLink(input);
      if (place) {
        const selection = { ...place, provider: "google-maps" } as const;
        if (inline) inline.onSelectPlace(selection);
        else setChosen(selection);
      }
      else setError("Abra o local no Google Maps e cole o link do local ou de Compartilhar.");
      return;
    }
    if (input.length > 200) {
      setBusy(null);
      if (!inline) setError("Use até 200 caracteres para buscar por nome ou endereço.");
      return;
    }
    if (input.length < 3) {
      setBusy(null);
      if (!input) session.current = "";
      return;
    }
    setBusy("search");
    const token = session.current || (session.current = createProfileRequestId());
    const controller = new AbortController();
    request.current = controller;
    timer.current = setTimeout(async () => {
      try {
        const options = await suggestUnitPlaces(organizationId, input, token, controller.signal);
        if (!controller.signal.aborted) setResults(options);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Não foi possível buscar locais.");
      } finally {
        if (!controller.signal.aborted) setBusy(null);
      }
    }, 350);
  };

  const select = async (option: UnitPlace | GoogleUnitPlace) => {
    const token = session.current;
    if (saving.current || (option.provider === "google" && !token)) return;
    session.current = "";
    cancelSearch();
    setResults(undefined);
    setError("");
    const applySelection = (place: UnitPlaceSelection) => {
      if (!inline) setChosen(place);
      else {
        inline.onSelectPlace(place);
        if (place.provider !== "google-maps" && place.address) setQuery(place.address);
      }
    };
    if (option.provider === "geoapify") {
      setBusy(null);
      applySelection(option);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy("details");
    onResolvingChange?.(true);
    try {
      const place = await resolveGoogleUnitPlace(organizationId, option, token, controller.signal);
      if (!controller.signal.aborted) applySelection(place);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Não foi possível carregar o endereço.");
    } finally {
      if (!controller.signal.aborted) {
        setBusy(null);
        onResolvingChange?.(false);
      }
    }
  };
  const save = async () => {
    if (!chosen || saving.current) return;
    saving.current = true;
    setBusy("save");
    setError("");
    try {
      const placeReference = getUnitPlaceReference(chosen);
      await saveOrganizationUnitPlace(organizationId, unit, placeReference, previousPlaceId);
      onSaved(chosen, placeReference);
    } catch (cause) {
      if (live.current) setError(isOrganizationProfileUnavailable(cause)
        ? "O vínculo de locais ainda não está habilitado neste ambiente."
        : cause instanceof Error && cause.message.includes("local da unidade mudou")
          ? "O local desta unidade mudou. Recarregue a ficha antes de salvar."
          : "Não foi possível salvar o local da unidade.");
    } finally {
      saving.current = false;
      if (live.current) setBusy(null);
    }
  };
  const disabled = busy === "save" || inline?.disabled;
  const needsReload = error.includes("Recarregue");
  const confirmPlace = chosen && !needsReload ? <Button label="Confirmar local"
    disabled={disabled} loading={busy === "save"} onPress={() => void save()} /> : null;
  return <View style={{ gap: inline ? metrics.smallGap : metrics.gap, paddingVertical: inline ? 0 : metrics.gap }}>
    <Text style={{ color: inline ? colors.text : colors.muted, fontWeight: inline ? "600" : "700", fontSize: metrics.metadataFontSize }}>{inline ? "Localização" : "Local da unidade"}</Text>
    <View style={{ paddingHorizontal: inline ? 14 : 12, borderRadius: radius.internal, borderWidth: 1,
      borderColor: inline && focused ? colors.primaryBg : colors.border, backgroundColor: colors.inputBg }}>
      <TextInput accessibilityLabel={inline ? "Localização" : `Buscar local de ${unit}`} value={query}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onChangeText={search} editable={!disabled} maxLength={inline ? 500 : 2048}
        placeholder="Nome, endereço ou link do Google Maps" placeholderTextColor={colors.placeholder} autoCorrect={false}
        style={{ minHeight: inline ? 50 : metrics.modalFieldHeight, paddingVertical: 0, borderRadius: 0, color: colors.inputText, fontSize: metrics.bodyFontSize }} />
    </View>
    {busy === "search" ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Buscando locais…</Text> : null}
    {busy === "details" ? <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>Carregando endereço…</Text> : null}
    {results ? <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.internal, padding: metrics.smallGap }}>
      {results.length ? results.map(option => <Pressable accessibilityRole="button" key={option.placeId}
        accessibilityLabel={[option.name, option.address].filter(Boolean).join(", ")} disabled={disabled} onPress={() => void select(option)}
        style={{ minHeight: metrics.touchTarget, justifyContent: "center", paddingHorizontal: metrics.gap, paddingVertical: metrics.smallGap }}>
        <Text style={{ color: colors.text, fontWeight: "700", fontSize: metrics.bodyFontSize }}>{option.name}</Text>
        {option.address ? <Text style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>{option.address}</Text> : null}
      </Pressable>) : <View style={{ gap: metrics.smallGap, padding: metrics.gap }}>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, fontSize: metrics.bodyFontSize }}>
          Nenhuma sugestão corresponde à busca. Tente rua, número e cidade.
        </Text>
        <Link href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query.trim())}`}
          style={{ color: colors.text, fontSize: metrics.bodyFontSize, textDecorationLine: "underline" }}>
          Pesquisar no Google Maps
        </Link>
      </View>}
      {results.length ? <View style={{ paddingHorizontal: metrics.gap }}>
        {results[0].provider === "google" ? <GooglePlacesAttribution /> : <PlacesAttribution />}
      </View> : null}
    </View> : null}
    {inlineSelection?.provider === "google" ? <GooglePlacesAttribution inline providers={inlineSelection.attributions} links={inlineSelection.attributionLinks} />
      : inlineSelection?.provider === "geoapify" ? <PlacesAttribution />
      : inlineSelection?.provider === "google-maps" ? <UnitPlaceLink name={inlineSelection.name} placeReference={inlineSelection.reference} />
      : null}
    {!inline && chosen ? <UnitPlaceSummary place={chosen} /> : null}
    {!inline && chosen?.provider === "google-maps" ? <UnitPlaceLink name={chosen.name} placeReference={chosen.reference} /> : null}
    {error ? <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: metrics.bodyFontSize }}>{error}</Text> : null}
    {!inline || error ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap }}>
      {needsReload ? <Button label="Recarregar local" variant="outline" onPress={onReload} /> : null}
      {!inline ? confirmPlace : null}
      {error && !chosen && !isUrlInput(query.trim()) && query.trim().length <= 200 ? <Button label="Buscar novamente" variant="outline" onPress={() => search(query)} /> : null}
      {onCancel ? <Button label="Cancelar" variant="ghost" disabled={disabled} onPress={onCancel} /> : null}
    </View> : null}
  </View>;
}
