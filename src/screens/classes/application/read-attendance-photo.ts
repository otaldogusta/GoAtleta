import jsQR, { type QRCode } from "jsqr";

import {
  attendanceSheetColumnWidths, attendanceSheetGrid, attendanceSheetPageCount, attendanceSheetPageRowCount,
  attendanceSheetPageTagColumns, attendanceSheetQrBox, attendanceSheetRowsPerPage, attendanceSheetTargets,
  decodeAttendanceSheetPageTag, type AttendanceSheetMetadata,
} from "../../../core/attendance-sheet";
import { hasAttendanceFreeRowName, readAttendanceCell, type AttendancePhotoMark, type SheetSampler } from "./attendance-photo-marks";
import { AttendancePhotoError, attendancePhotoMaxDimension, readAttendancePhotoCode, type AttendancePhotoPixels } from "./attendance-photo";

type Point = { x: number; y: number };
type Component = Point & { width: number; height: number };
type Quad = [Point, Point, Point, Point];

const photoGeometryError = "A grade ficou difícil de ler. Tire outra foto com a folha inteira, boa luz e o celular de frente para o papel.";

function photoSheetAlignmentError(month: string) {
  const label = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`));
  return new AttendancePhotoError(`O QR indica ${label}. Fotografe uma página inteira do PDF com QR desse mês, com os quatro quadradinhos das margens visíveis.`);
}

export type AttendancePhotoDay = {
  date: string;
  marks: AttendancePhotoMark[];
  freeRows: number[];
};

function luminance(data: Uint8ClampedArray, pixel: number) {
  const offset = pixel * 4;
  return (data[offset] * 77 + data[offset + 1] * 150 + data[offset + 2] * 29) >> 8;
}

const qrDecodeOptions = { inversionAttempts: "dontInvert" } as const;

function decodeQrInCorners(photo: AttendancePhotoPixels, fraction: number) {
  const width = Math.ceil(photo.width * fraction);
  const height = Math.ceil(photo.height * fraction);
  const right = photo.width - width;
  const bottom = photo.height - height;
  const crop = new Uint8ClampedArray(width * height * 4);
  for (const [left, top] of [[right, 0], [0, 0], [right, bottom], [0, bottom]]) {
    for (let row = 0; row < height; row++) {
      const offset = ((top + row) * photo.width + left) * 4;
      crop.set(photo.data.subarray(offset, offset + width * 4), row * width * 4);
    }
    const decoded = jsQR(crop, width, height, qrDecodeOptions);
    if (decoded) {
      for (const point of Object.values(decoded.location)) {
        if (point) {
          point.x += left;
          point.y += top;
        }
      }
      return decoded;
    }
  }
  return null;
}

function decodePhotoQr(photo: AttendancePhotoPixels) {
  // A tight crop isolates the QR from the reference marks and the grid.
  return jsQR(photo.data, photo.width, photo.height, qrDecodeOptions) ??
    decodeQrInCorners(photo, 0.2) ?? decodeQrInCorners(photo, 0.58);
}

function qrPageCorners(version: number): Quad {
  const pitch = attendanceSheetQrBox.size / (17 + version * 4 + attendanceSheetQrBox.quietZone * 2);
  const inset = attendanceSheetQrBox.quietZone * pitch;
  const left = attendanceSheetQrBox.x + inset;
  const top = attendanceSheetQrBox.y + inset;
  const size = attendanceSheetQrBox.size - 2 * inset;
  return [{ x: left, y: top }, { x: left + size, y: top }, { x: left + size, y: top + size }, { x: left, y: top + size }];
}

function smallDarkComponents(photo: AttendancePhotoPixels, pointScale: number) {
  const stride = Math.max(1, Math.min(Math.floor(pointScale / 1.25), Math.ceil(Math.max(photo.width, photo.height) / 1550)));
  const width = Math.floor(photo.width / stride);
  const height = Math.floor(photo.height / stride);
  const mask = new Uint8Array(width * height);
  const queue = new Uint32Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      mask[y * width + x] = Number(luminance(photo.data, y * stride * photo.width + x * stride) < 138);
    }
  }

  const candidates: Component[] = [];
  const largest = Math.ceil(17 * pointScale / stride);
  for (let seed = 0; seed < mask.length; seed++) {
    if (!mask[seed]) continue;
    let end = 1;
    queue[0] = seed;
    mask[seed] = 0;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    const enqueue = (index: number) => {
      if (mask[index]) {
        mask[index] = 0;
        queue[end++] = index;
      }
    };
    for (let next = 0; next < end; next++) {
      const index = queue[next];
      const x = index % width;
      const y = Math.floor(index / width);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      if (x > 0) enqueue(index - 1);
      if (x + 1 < width) enqueue(index + 1);
      if (y > 0) enqueue(index - width);
      if (y + 1 < height) enqueue(index + width);
    }
    const w = maxX - minX + 1, h = maxY - minY + 1;
    if (end >= 3 && w >= 2 && h >= 2 && w <= largest && h <= largest && w / h > 0.45 && w / h < 2.2) {
      candidates.push({ x: (minX + maxX) * stride / 2, y: (minY + maxY) * stride / 2, width: w * stride, height: h * stride });
    }
  }

  // Only compare a possible target with components near its center.
  const bucketSize = 4 * pointScale + stride;
  const buckets = new Map<string, Component[]>();
  for (const item of candidates) {
    const key = `${Math.floor(item.x / bucketSize)}:${Math.floor(item.y / bucketSize)}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }
  return candidates.filter(outer => {
    if (outer.width < 4 * pointScale || outer.height < 4 * pointScale) return false;
    const bucketX = Math.floor(outer.x / bucketSize), bucketY = Math.floor(outer.y / bucketSize);
    for (let y = bucketY - 1; y <= bucketY + 1; y++) {
      for (let x = bucketX - 1; x <= bucketX + 1; x++) {
        if (buckets.get(`${x}:${y}`)?.some(inner =>
          inner.width >= outer.width * 0.19 && inner.width <= outer.width * 0.68 &&
          inner.height >= outer.height * 0.19 && inner.height <= outer.height * 0.68 &&
          Math.abs(inner.x - outer.x) < outer.width * 0.16 + stride &&
          Math.abs(inner.y - outer.y) < outer.height * 0.16 + stride,
        )) return true;
      }
    }
    return false;
  });
}

function findPhotoTargets(photo: AttendancePhotoPixels, qr: QRCode): Quad | null {
  const [origin, right, , bottom] = qrPageCorners(qr.version);
  const { topLeftCorner, topRightCorner, bottomLeftCorner } = qr.location;
  const a = topRightCorner.x - topLeftCorner.x, b = bottomLeftCorner.x - topLeftCorner.x;
  const c = topRightCorner.y - topLeftCorner.y, d = bottomLeftCorner.y - topLeftCorner.y;
  const determinant = a * d - b * c;
  const pointScale = Math.sqrt(Math.abs(determinant)) / (right.x - origin.x);
  if (!Number.isFinite(pointScale) || pointScale < 1.15) return null;
  const candidates = smallDarkComponents(photo, pointScale).map(point => {
    const x = point.x - topLeftCorner.x;
    const y = point.y - topLeftCorner.y;
    return {
      point,
      sheetX: origin.x + (d * x - b * y) / determinant * (right.x - origin.x),
      sheetY: origin.y + (a * y - c * x) / determinant * (bottom.y - origin.y),
    };
  });
  const points = attendanceSheetTargets.map(target => {
    let best: Point | null = null;
    let closest = 1;
    for (const { point, sheetX, sheetY } of candidates) {
      const distance = Math.hypot((sheetX - target.x) / 180, (sheetY - target.y) / 148);
      if (distance < closest) {
        closest = distance;
        best = point;
      }
    }
    return best;
  });
  return points.every(point => point !== null) ? points as Quad : null;
}

function projectSheet(points: Quad) {
  const [a, b, c, d] = points;
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y;
  const sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / determinant;
  const h = (dx1 * sy - sx * dy1) / determinant;
  const xx = b.x - a.x + g * b.x, xy = d.x - a.x + h * d.x;
  const yx = b.y - a.y + g * b.y, yy = d.y - a.y + h * d.y;
  const anchor = attendanceSheetTargets[0];
  const width = attendanceSheetTargets[1].x - anchor.x, height = attendanceSheetTargets[3].y - anchor.y;
  return (x: number, y: number): Point => {
    const u = (x - anchor.x) / width, v = (y - anchor.y) / height;
    const z = 1 + g * u + h * v;
    return { x: (a.x + xx * u + xy * v) / z, y: (a.y + yx * u + yy * v) / z };
  };
}

function createSheetSampler(photo: AttendancePhotoPixels, qr: QRCode, month: string): SheetSampler {
  const targets = findPhotoTargets(photo, qr);
  if (!targets) throw photoSheetAlignmentError(month);
  const project = projectSheet(targets);
  const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } = qr.location;
  const corners = [topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner];
  const tolerance = Math.hypot(topRightCorner.x - topLeftCorner.x, topRightCorner.y - topLeftCorner.y) * 0.085;
  if (!qrPageCorners(qr.version).every(({ x, y }, index) => {
    const { x: px, y: py } = project(x, y);
    return Math.hypot(px - corners[index].x, py - corners[index].y) <= tolerance;
  })) throw photoSheetAlignmentError(month);

  return (x, y) => {
    const point = project(x, y);
    const px = Math.round(point.x), py = Math.round(point.y);
    return px >= 0 && px < photo.width && py >= 0 && py < photo.height
      ? luminance(photo.data, py * photo.width + px) : 255;
  };
}

function locateLine(expected: number, measure: (position: number) => number) {
  let best = expected;
  let bestScore = 0;
  for (let offset = -3; offset <= 3; offset += 0.25) {
    const score = measure(expected + offset);
    if (score > bestScore || (score === bestScore && Math.abs(offset) < Math.abs(best - expected))) {
      best = expected + offset;
      bestScore = score;
    }
  }
  if (bestScore < 0.52) throw new AttendancePhotoError(photoGeometryError);
  return best;
}

function lineCoverage(sample: SheetSampler, fixed: number, from: number, to: number, horizontal: boolean) {
  let dark = 0;
  const sampleCount = 72;
  for (let index = 0; index < sampleCount; index++) {
    const value = from + (to - from) * (index + 0.5) / sampleCount;
    const level = horizontal ? sample(value, fixed) : sample(fixed, value);
    if (level < 165) dark++;
  }
  return dark / sampleCount;
}

function readAttendancePhotoPage(sample: SheetSampler, metadata: AttendanceSheetMetadata) {
  if (metadata.version === 1) return 0;
  const error = "O número da página ficou ilegível. Fotografe a página inteira do PDF com QR.";
  const tag: (0 | 1)[] = [];
  for (const { x, top, bottom, size } of attendanceSheetPageTagColumns) {
    const center = x + size / 2;
    const level = (y: number) => (sample(center - 0.8, y) + sample(center, y) + sample(center + 0.8, y)) / 3;
    const contrast = level(bottom + size / 2) - level(top + size / 2);
    if (Math.abs(contrast) < 55) throw new AttendancePhotoError(error);
    tag.push(contrast > 0 ? 1 : 0);
  }
  const page = decodeAttendanceSheetPageTag(tag);
  if (page === null || page >= attendanceSheetPageCount(metadata.rosterCount)) throw new AttendancePhotoError(error);
  return page;
}

export function readAttendancePhoto(photo: AttendancePhotoPixels) {
  if (!Number.isInteger(photo.width) || !Number.isInteger(photo.height) || Math.min(photo.width, photo.height) < 384 ||
      Math.max(photo.width, photo.height) > attendancePhotoMaxDimension || photo.data.length !== photo.width * photo.height * 4) {
    throw new AttendancePhotoError("Use uma foto nítida da folha inteira.");
  }
  const qr = decodePhotoQr(photo);
  if (!qr) throw new AttendancePhotoError("Não encontrei o QR na foto. Fotografe a folha inteira com o QR visível.");
  const code = readAttendancePhotoCode(qr.data);
  const sample = createSheetSampler(photo, qr, code.month);
  const pageIndex = readAttendancePhotoPage(sample, code);
  const rowStart = pageIndex * attendanceSheetRowsPerPage;
  const { top, width, left, rowHeight } = attendanceSheetGrid;
  const widths = attendanceSheetColumnWidths(code.days.length);
  const rowCount = attendanceSheetPageRowCount(code.rosterCount, pageIndex);
  const expectedColumns = widths.map((_, index) => left + widths.slice(0, index).reduce((sum, col) => sum + col, 0) / 100 * width);
  const dateRange = expectedColumns.slice(2);
  const rowEdges = Array.from({ length: rowCount + 2 }, (_, index) => locateLine(top + index * rowHeight,
    y => lineCoverage(sample, y, dateRange[0] + 1, dateRange.at(-1)! - 1, true),
  ));
  const columnEdges = expectedColumns.slice(1).map(expected => locateLine(expected,
    x => lineCoverage(sample, x, rowEdges[1] + 0.5, rowEdges.at(-1)! - 0.5, false),
  ));
  const dates: AttendancePhotoDay[] = code.days.map(day => ({
    date: `${code.month}-${String(day).padStart(2, "0")}`,
    marks: [],
    freeRows: [],
  }));
  for (let row = 0; row < rowCount; row++) {
    const rowIndex = rowStart + row;
    const y0 = rowEdges[row + 1], y1 = rowEdges[row + 2];
    const marks = dates.map((_, index) => readAttendanceCell(sample, columnEdges[index + 1], y0, columnEdges[index + 2], y1));
    const undatedName = rowIndex >= code.rosterCount && marks.every(mark => mark === "blank") &&
      hasAttendanceFreeRowName(sample, columnEdges[0], columnEdges[1], y0, y1);
    dates.forEach((day, index) => {
      const mark = marks[index];
      if (rowIndex < code.rosterCount) day.marks.push(mark);
      else if (undatedName || mark !== "blank") day.freeRows.push(rowIndex + 1);
    });
  }
  return { code, dates, pageIndex, rowStart };
}
