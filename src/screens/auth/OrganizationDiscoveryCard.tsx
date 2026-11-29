import { Link } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Image, Linking, Platform, View } from "react-native";
import type { OrganizationDiscoveryProfile } from "../../db/organization-discovery-profile";
import { compactUiMetrics, radius, spacing } from "../../theme/tokens";
import { useAppTheme } from "../../ui/app-theme";
import { Button } from "../../ui/Button";
import { useConfirmDialog } from "../../ui/confirm-dialog";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { OperationalText as Text } from "../../ui/OperationalText";
import { Pressable } from "../../ui/Pressable";
import { buildWaMeLink } from "../../utils/whatsapp";

const defaultCover = require("../../../assets/images/welcome_carousel_volei_quadra.jpg");
const arrowScrimColors = ["rgba(0, 0, 0, 0.24)", "rgba(0, 0, 0, 0.12)", "rgba(0, 0, 0, 0)"] as const;

type Props = {
  organizationName: string;
  profile?: OrganizationDiscoveryProfile | null;
  units?: (OrganizationDiscoveryProfile & { key: string; name: string })[];
  avatarUrl?: string | null;
  institutionCoverUrl?: string | null;
  initialUnitKey?: string;
  initialUnitCoverAction?: ReactNode;
  initialUnitDraftCover?: { uri: string; onError: () => void };
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
};

export function OrganizationDiscoveryCard({ organizationName, profile, units, avatarUrl, institutionCoverUrl, initialUnitKey,
  initialUnitCoverAction, initialUnitDraftCover, loading, failed, onRetry }: Props) {
  const { colors, mode } = useAppTheme();
  const { confirm } = useConfirmDialog();
  const [unavailableImages, setUnavailableImages] = useState(() => new Set<string>());
  const markImageUnavailable = (url: string) => {
    setUnavailableImages(previous => previous.has(url) ? previous : new Set([...previous, url]));
  };
  const [selectedKey, setSelectedKey] = useState(initialUnitKey ? `unit:${initialUnitKey}` : "general");
  const [direction, setDirection] = useState(1);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [transition] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let mounted = true;
    const update = (reduced: boolean) => {
      if (!mounted) return;
      setReduceMotion(reduced);
      if (reduced) transition.setValue(1);
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(update);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", update);
    return () => {
      mounted = false;
      subscription.remove();
      transition.stopAnimation();
    };
  }, [transition]);
  const options = [
    ...(profile || institutionCoverUrl ? [{ key: "general", label: "Dados gerais", title: organizationName, info: profile }] : []),
    ...(units ?? []).map(unit => ({ key: `unit:${unit.key}`, label: unit.name, title: unit.name, info: unit })),
  ];
  const activeIndex = Math.max(0, options.findIndex(option => option.key === selectedKey));
  const active = options[activeIndex];
  const info = active?.info;
  const address = info?.address.trim();
  const phone = info?.phone;
  const phoneNumber = phone?.replace(/[^+\d]/g, "");
  const isUnitContact = Boolean(active && active.key !== "general");
  const isInitialUnit = Boolean(initialUnitKey && active?.key === `unit:${initialUnitKey}`);
  const draftCover = isInitialUnit ? initialUnitDraftCover : undefined;
  const coverCandidates = isUnitContact
    ? [draftCover?.uri, info?.coverUrl, institutionCoverUrl]
    : [institutionCoverUrl, info?.coverUrl];
  const coverUrl = coverCandidates.find(url => url && !unavailableImages.has(url));
  const handleCoverError = (url: string) => {
    markImageUnavailable(url);
    if (draftCover?.uri === url) draftCover.onError();
  };
  const coverLabel = `Foto de ${isUnitContact && coverUrl !== institutionCoverUrl ? active.label : organizationName}`;
  const phoneLink = phoneNumber && /^\+?\d{8,15}$/.test(phoneNumber)
    ? isUnitContact ? buildWaMeLink(phoneNumber, "") : `tel:${phoneNumber}`
    : undefined;
  const canSwitch = options.length > 1;
  const displayName = active?.title ?? organizationName;
  const selectUnit = (index: number, step: number) => {
    if (index === activeIndex) return;
    setDirection(Math.sign(step));
    setSelectedKey(options[index].key);
    transition.setValue(reduceMotion ? 1 : 0);
    if (!reduceMotion) {
      Animated.timing(transition, {
        toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web",
      }).start();
    }
  };
  const changeUnit = (step: number) => selectUnit((activeIndex + step + options.length) % options.length, step);
  const confirmExternalLink = (url: string, title: string, message: string, confirmLabel: string) => {
    void confirm({
      title,
      message,
      confirmLabel,
      cancelLabel: "Cancelar",
      onConfirm: () => {
        if (Platform.OS === "web") {
          window.open(url, "_blank", "noopener,noreferrer");
          return;
        }
        return Linking.openURL(url);
      },
    });
  };
  const confirmMap = (address: string) => {
    const url = new URL("https://www.google.com/maps/search/");
    url.search = new URLSearchParams({ api: "1", query: address }).toString();
    confirmExternalLink(
      url.toString(),
      "Abrir no Google Maps?",
      Platform.OS === "web" ? "O endereço será aberto em outra aba." : "O endereço será aberto no Google Maps.",
      "Abrir Maps",
    );
  };
  const contactStyle = {
    minHeight: compactUiMetrics.touchTarget, minWidth: compactUiMetrics.touchTarget,
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.xs, borderRadius: radius.internal,
  } as const;
  const slide = (distance: number, initialOpacity: number) => ({
    opacity: transition.interpolate({ inputRange: [0, 1], outputRange: [initialOpacity, 1] }),
    transform: [{ translateX: transition.interpolate({ inputRange: [0, 1], outputRange: [distance * direction, 0] }) }],
  });

  const coverStyle = { width: "100%" as const, aspectRatio: 2, borderRadius: radius.internal, backgroundColor: colors.secondaryBg };
  const arrowStyle = {
    minWidth: compactUiMetrics.touchTarget,
    minHeight: compactUiMetrics.touchTarget,
    borderRadius: radius.full,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };
  const arrowGlyphStyle = {
    textShadowColor: "rgba(0, 0, 0, 0.95)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 },
  };
  const bodyStyle = {
    color: colors.muted,
    fontSize: compactUiMetrics.bodyFontSize,
    lineHeight: compactUiMetrics.bodyLineHeight,
  };
  const sectionStyle = { borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.xs };
  const sectionTitleStyle = { ...bodyStyle, color: colors.text, fontWeight: "700" as const };

  return (
    <View style={{ gap: spacing.xs, borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.sm }}>
      {active || !loading ? (
        <View style={isInitialUnit && initialUnitCoverAction ? { zIndex: 1 } : undefined}>
        <View style={{ ...coverStyle, overflow: "hidden" }}>
          <Animated.View style={slide(44, 0.55)}>
            {coverUrl && Platform.OS === "web" ? (
              <img key={coverUrl} src={coverUrl} alt={coverLabel} referrerPolicy="no-referrer"
                style={{ ...coverStyle, objectFit: "cover" }} onError={() => handleCoverError(coverUrl)} />
            ) : coverUrl ? (
              <Image
                key={coverUrl}
                source={{ uri: coverUrl }}
                accessibilityRole="image"
                accessibilityLabel={coverLabel}
                resizeMode="cover"
                style={coverStyle}
                onError={() => handleCoverError(coverUrl)}
              />
            ) : (
              <View style={{ ...coverStyle, overflow: "hidden" }}>
                <Image source={defaultCover} accessible={false} resizeMode="cover"
                  style={{ position: "absolute", width: "100%", height: "100%" }} />
              </View>
            )}
          </Animated.View>
          {canSwitch ? (
            <View pointerEvents="box-none" style={{
              position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
              flexDirection: "row", alignItems: "center", justifyContent: "space-between",
            }}>
              <LinearGradient
                colors={arrowScrimColors} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
                style={{ position: "absolute", top: 0, bottom: 0, left: 0,
                  width: compactUiMetrics.touchTarget * 1.25, pointerEvents: "none" }}
              />
              <LinearGradient
                colors={arrowScrimColors} start={{ x: 1, y: 0.5 }} end={{ x: 0, y: 0.5 }}
                style={{ position: "absolute", top: 0, bottom: 0, right: 0,
                  width: compactUiMetrics.touchTarget * 1.25, pointerEvents: "none" }}
              />
              <Pressable accessibilityRole="button" accessibilityLabel="Unidade anterior" suppressWebHoverFeedback
                style={arrowStyle} onPress={() => changeUnit(-1)}>
                <GoAtletaIcon name="chevronBack" color="#fff" size={20} style={arrowGlyphStyle} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Próxima unidade" suppressWebHoverFeedback
                style={arrowStyle} onPress={() => changeUnit(1)}>
                <GoAtletaIcon name="chevronForward" color="#fff" size={20} style={arrowGlyphStyle} />
              </Pressable>
            </View>
          ) : null}
          {canSwitch ? (
            <View pointerEvents="box-none" style={{
              position: "absolute", bottom: 0, left: 0, right: 0,
              flexDirection: "row", flexWrap: "wrap", justifyContent: "center",
            }}>
              {options.map((option, index) => (
                <Pressable key={option.key} accessibilityRole="button" accessibilityLabel={`Ver ${option.label}`}
                  aria-pressed={index === activeIndex} onPress={() => selectUnit(index, index - activeIndex)}
                  suppressWebHoverFeedback style={arrowStyle}>
                  <View style={{
                    width: index === activeIndex ? 20 : 8, height: 8, borderRadius: radius.full,
                    borderWidth: 1, borderColor: "rgba(0, 0, 0, 0.65)",
                    backgroundColor: index === activeIndex ? (mode === "dark" ? "#3DDC84" : "#27B86A") : "#fff",
                  }} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
          {isInitialUnit ? initialUnitCoverAction : null}
        </View>
      ) : null}
      <Animated.View style={[{ gap: spacing.xs }, slide(12, 0.35)]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
          {avatarUrl && !unavailableImages.has(avatarUrl) ? (
            <Image
              source={{ uri: avatarUrl }}
              accessible={false}
              resizeMode="cover"
              style={{ width: spacing.xl, height: spacing.xl, borderRadius: radius.full, backgroundColor: colors.secondaryBg }}
              onError={() => markImageUnavailable(avatarUrl)}
            />
          ) : null}
          <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text accessibilityRole="header" style={{ flexShrink: 1, color: colors.text, fontSize: compactUiMetrics.titleFontSize, fontWeight: "800" }}>
                {organizationName}
              </Text>
            </View>
            {isUnitContact ? (
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text accessibilityLiveRegion="polite" style={{ ...bodyStyle, flexShrink: 1, color: colors.text, fontWeight: "700" }}>
                  {active.label}
                </Text>
              </View>
            ) : null}
          </View>
          {phoneLink ? (
            isUnitContact ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`WhatsApp de ${displayName}, ${phone}`}
                style={contactStyle}
                onPress={() => confirmExternalLink(
                  phoneLink,
                  "Abrir no WhatsApp?",
                  Platform.OS === "web" ? "A conversa será aberta em outra aba." : "A conversa será aberta no WhatsApp.",
                  "Abrir WhatsApp",
                )}>
                <GoAtletaIcon name="whatsapp" color={colors.primaryBg} size={compactUiMetrics.iconSize} />
              </Pressable>
            ) : (
              <Link href={phoneLink} asChild>
                <Pressable accessibilityRole="link" accessibilityLabel={`Ligar para ${displayName}, ${phone}`} style={contactStyle}>
                  <GoAtletaIcon name="phone" color={colors.primaryBg} size={compactUiMetrics.iconSize} />
                  <Text style={{ ...bodyStyle, color: colors.primaryBg, textDecorationLine: "underline" }}>{phone}</Text>
                </Pressable>
              </Link>
            )
          ) : phone && !isUnitContact ? <Text style={bodyStyle}>{phone}</Text> : null}
        </View>
        {failed ? (
          <>
            <Text accessibilityRole="alert" style={bodyStyle}>
              {active ? "Não foi possível carregar todas as opções da ficha." : "Não foi possível carregar a ficha da instituição."}
            </Text>
            <View style={{ alignSelf: "flex-start" }}>
              <Button label="Tentar carregar a ficha" variant="outline" loading={loading} onPress={onRetry} />
            </View>
          </>
        ) : loading ? (
          <Text accessibilityLiveRegion="polite" style={bodyStyle}>Carregando ficha da instituição…</Text>
          ) : !coverUrl && !address && !phone ? (
          <Text style={bodyStyle}>Sem dados de contato disponíveis.</Text>
        ) : null}
        {address ? (
          <View style={sectionStyle}>
            <Text accessibilityRole="header" style={sectionTitleStyle}>Localização</Text>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Ver endereço no Google Maps: ${address}`}
              suppressWebHoverFeedback
              style={{ minHeight: compactUiMetrics.touchTarget, flexDirection: "row", alignItems: "center",
                gap: spacing.xs, borderRadius: radius.internal, flex: 1 }}
              onPress={() => confirmMap(address)}>
              {({ hovered }: { pressed: boolean; hovered?: boolean }) => (
                <>
                  <GoAtletaIcon name="location" color={colors.primaryBg} size={compactUiMetrics.iconSize} />
                  <Text style={{ ...bodyStyle, flex: 1, color: hovered ? colors.primaryBg : colors.muted,
                    textDecorationLine: hovered ? "underline" : "none" }}>{address}</Text>
                </>
              )}
              </Pressable>
            </View>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}
