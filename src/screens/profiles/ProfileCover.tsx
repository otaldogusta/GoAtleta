import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { OperationalText as Text } from "../../ui/OperationalText";
import { useAppTheme } from "../../ui/app-theme";

export function ProfileCover({ compact, testID, imageUrl }: { compact: boolean; testID: string; imageUrl?: string | null }) {
  const { colors, mode } = useAppTheme();
  const [failedUrl, setFailedUrl] = useState<string>();
  const showPhoto = imageUrl && imageUrl !== failedUrl;
  const coverColor = mode === "light" ? "#DCE5EF" : "#223450";

  return (
    <View testID={testID} style={{ height: compact ? 72 : 84, backgroundColor: coverColor, overflow: "hidden" }}>
      {showPhoto ? (
        <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory"
          onError={() => setFailedUrl(imageUrl)} />
      ) : <>
        <Svg width={compact ? 290 : 420} height={330} viewBox="0 0 420 330" fill="none" style={{ position: "absolute", right: compact ? -20 : 50, top: -120, transform: [{ rotate: "-15deg" }] }}>
          <Rect x="40" y="50" width="340" height="230" rx="2" stroke="#506786" strokeWidth="2" opacity="0.7" />
          <Path d="M210 50v230M153 50v230M267 50v230M15 165h390" stroke="#506786" strokeWidth="2" opacity="0.7" />
          <Circle cx="350" cy="250" r="46" stroke="#506786" strokeWidth="2" opacity="0.7" />
          <Path d="M315 220q60 0 55 60M309 248q20 30 68 23M334 207q-8 46 29 85" stroke="#506786" strokeWidth="2" opacity="0.7" />
        </Svg>
        {!compact ? <Text style={{ position: "absolute", right: 24, bottom: 18, color: mode === "light" ? colors.muted : "#B6C3D7", fontSize: 11, letterSpacing: 1.4 }}>GO ATLETA</Text> : null}
      </>}
    </View>
  );
}
