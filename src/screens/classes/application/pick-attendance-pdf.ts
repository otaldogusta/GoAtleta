import * as DocumentPicker from "expo-document-picker";
import { Platform } from "react-native";

import { attendancePdfMaxBytes } from "./attendance-pdf-import";
import { AttendancePhotoError } from "./attendance-photo";

function requireAllowedSize(size: number) {
  if (size <= 0) throw new AttendancePhotoError("O PDF está vazio.");
  if (size > attendancePdfMaxBytes) throw new AttendancePhotoError("Escolha um PDF de até 20 MB.");
}

export async function pickAttendancePdf(isCurrent: () => boolean) {
  const result = await DocumentPicker.getDocumentAsync({
    type: "application/pdf",
    multiple: false,
    copyToCacheDirectory: true,
    base64: false,
  });
  const asset = result.assets?.[0];
  if (!asset) return null;
  if (Platform.OS === "web") {
    try {
      if (!isCurrent()) return null;
      const file = asset.file;
      if (!file) throw new AttendancePhotoError("Não foi possível abrir o PDF selecionado.");
      requireAllowedSize(file.size);
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => {
          const data = typeof reader.result === "string" ? reader.result.split(",", 2)[1] : undefined;
          if (data) resolve(data);
          else reject(new AttendancePhotoError("Não foi possível abrir o PDF selecionado."));
        };
        reader.readAsDataURL(file);
      });
    } finally {
      if (asset.uri.startsWith("blob:")) URL.revokeObjectURL(asset.uri);
    }
  }

  const { File, Paths } = await import("expo-file-system");
  const file = new File(asset.uri);
  try {
    if (!isCurrent()) return null;
    requireAllowedSize(file.size);
    return await file.base64();
  } finally {
    const copiesDirectory = `${Paths.cache.uri.replace(/\/$/, "")}/DocumentPicker/`;
    if (file.uri.startsWith(copiesDirectory)) {
      try { file.delete(); } catch { /* The picker copy may already be gone. */ }
    }
  }
}
