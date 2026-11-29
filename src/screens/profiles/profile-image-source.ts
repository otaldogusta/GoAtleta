import { Platform } from "react-native";

export function usesDesktopProfileImagePicker() {
  if (Platform.OS !== "web") return false;
  if (typeof navigator === "undefined") return true;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const desktopModeIPad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return !mobile && !desktopModeIPad;
}
