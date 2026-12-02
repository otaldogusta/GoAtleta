import { Asset } from "expo-asset";
import { EncodingType, readAsStringAsync } from "expo-file-system/legacy";
import { Platform } from "react-native";

export async function loadPromoonAttendanceLogo(): Promise<string> {
  const logo = Asset.fromModule(require("../../assets/images/promoon-associacao-esportiva.jpg"));
  if (Platform.OS === "web") return logo.uri;

  const { localUri } = await logo.downloadAsync();
  if (!localUri) throw new Error("Não foi possível carregar a marca da Promoon.");
  const base64 = await readAsStringAsync(localUri, { encoding: EncodingType.Base64 });
  return `data:image/jpeg;base64,${base64}`;
}
