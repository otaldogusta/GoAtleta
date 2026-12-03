import type { ImagePickerAsset } from "expo-image-picker";

import { attendancePhotoSize, type AttendancePhotoPixels } from "./attendance-photo";

export async function loadAttendancePhotoPixels(asset: ImagePickerAsset): Promise<AttendancePhotoPixels> {
  const image = new Image();
  image.src = asset.uri;
  await image.decode();
  const { width, height } = attendancePhotoSize(image.naturalWidth, image.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || !width || !height) throw new Error("Imagem inválida.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return { width, height, data: context.getImageData(0, 0, width, height).data };
}
