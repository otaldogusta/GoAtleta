import { AlphaType, ColorType, Skia } from "@shopify/react-native-skia";
import type { ImagePickerAsset } from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import { attendancePhotoSize, type AttendancePhotoPixels } from "./attendance-photo";

export async function loadAttendancePhotoPixels(asset: ImagePickerAsset): Promise<AttendancePhotoPixels> {
  const context = ImageManipulator.manipulate(asset.uri);
  try {
    // A single dimension preserves the orientation normalized by the native decoder.
    const target = attendancePhotoSize(asset.width, asset.height);
    if (target.width < asset.width || target.height < asset.height) {
      context.resize(asset.width >= asset.height ? { width: target.width, height: null } : { width: null, height: target.height });
    }
    const rendered = await context.renderAsync();
    try {
      const pixels = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.94, base64: true });
      const data = Skia.Data.fromBase64(pixels.base64 ?? "");
      try {
        const image = Skia.Image.MakeImageFromEncoded(data);
        if (!image) throw new Error("Imagem inválida.");
        try {
          const width = image.width();
          const height = image.height();
          const rgba = image.readPixels(0, 0, { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Opaque });
          if (!(rgba instanceof Uint8Array)) throw new Error("Não foi possível ler os pixels da foto.");
          return { width, height, data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength) };
        } finally {
          image.dispose();
        }
      } finally {
        data.dispose();
        const { File } = await import("expo-file-system");
        try { new File(pixels.uri).delete(); } catch { /* The resized temporary copy may already have expired. */ }
      }
    } finally {
      rendered.release();
    }
  } finally {
    context.release();
  }
}
