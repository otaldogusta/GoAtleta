type Point = { x: number; y: number };
type Path = readonly (readonly [number, number])[];
type Letter = "C" | "F";
export type AttendancePhotoMark = Letter | "uncertain" | "blank";
export type SheetSampler = (x: number, y: number) => number;

function stroke(paths: readonly Path[]) {
  return paths.flatMap(path => path.slice(1).flatMap(([x, y], index) => {
    const [startX, startY] = path[index];
    const length = Math.max(1, Math.ceil(Math.hypot(x - startX, y - startY) * 16));
    return Array.from({ length: length + 1 }, (_, index) => ({
      x: startX + (x - startX) * index / length,
      y: startY + (y - startY) * index / length,
    }));
  }));
}

const letterStrokes: Record<Letter, Point[][]> = {
  C: ([
    [[[1, 0.13], [0.61, 0], [0.23, 0.13], [0, 0.42], [0.06, 0.68], [0.28, 0.91], [0.65, 1], [1, 0.86]]],
    [[[1, 0.06], [0.58, 0], [0.29, 0.13], [0.08, 0.34], [0, 0.63], [0.2, 0.9], [0.53, 1], [0.95, 0.87]]],
    [[[1, 0.16], [0.62, 0], [0.25, 0.07], [0.02, 0.34], [0, 0.65], [0.22, 0.91], [0.59, 1], [0.88, 0.82]]],
  ] as const).map(stroke),
  F: ([
    [[[0, 1], [0, 0], [1, 0]], [[0, 0.45], [0.76, 0.45]]],
    [[[0, 1], [0.09, 0.56], [0.19, 0], [1, 0.03]], [[0.11, 0.48], [0.83, 0.43]]],
    [[[0.13, 1], [0.04, 0.56], [0, 0.06], [1, 0]], [[0.05, 0.52], [0.80, 0.49]]],
  ] as const).map(stroke),
};

function distanceToSet(points: Point[], reference: Point[]) {
  let sum = 0;
  for (const { x, y } of points) {
    let nearest = Infinity;
    for (const point of reference) {
      const dx = x - point.x;
      const dy = y - point.y;
      nearest = Math.min(nearest, dx * dx + dy * dy);
    }
    sum += nearest;
  }
  return Math.sqrt(sum / points.length);
}

function distanceToLetter(points: Point[], letter: Letter) {
  return Math.min(...letterStrokes[letter].map(reference =>
    Math.max(distanceToSet(points, reference), distanceToSet(reference, points)),
  ));
}

export function readAttendanceCell(
  sample: SheetSampler,
  left: number,
  top: number,
  right: number,
  bottom: number,
): AttendancePhotoMark {
  const inset = 1.35;
  const density = 2.6;
  const width = Math.floor((right - left - inset * 2) * density);
  const height = Math.floor((bottom - top - inset * 2) * density);
  const levels = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const level = sample(left + inset + (x + 0.5) / density, top + inset + (y + 0.5) / density);
      levels[y * width + x] = level;
      histogram[level]++;
    }
  }

  let background = 255;
  let brightCount = histogram[255];
  while (background > 0 && brightCount < levels.length * 0.3) brightCount += histogram[--background];
  const threshold = Math.min(210, background - 35);
  const points: Point[] = [];
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (levels[y * width + x] >= threshold) continue;
      points.push({ x, y });
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (points.length < 5) return "blank";
  const inkWidth = maxX - minX + 1;
  const inkHeight = maxY - minY + 1;
  const ratio = inkWidth / inkHeight;
  if (inkWidth < 5 || inkHeight < 8 || ratio < 0.26 || ratio > 2.1 ||
      points.length / (inkWidth * inkHeight) > 0.75) return "uncertain";

  const normalized = points.map(({ x, y }) => ({ x: (x - minX) / (inkWidth - 1), y: (y - minY) / (inkHeight - 1) }));
  const c = distanceToLetter(normalized, "C");
  const f = distanceToLetter(normalized, "F");
  if (Math.min(c, f) > 0.135 || Math.abs(c - f) < 0.035) return "uncertain";
  if (c < f) {
    const insideOpening = normalized.filter(({ x, y }) => x > 0.74 && y > 0.34 && y < 0.67).length;
    return insideOpening < normalized.length * 0.065 ? "C" : "uncertain";
  }
  const lowerRight = normalized.filter(({ x, y }) => x > 0.43 && y > 0.75).length;
  const middleStroke = normalized.filter(({ x, y }) => x > 0.42 && y > 0.27 && y < 0.68).length;
  return lowerRight < normalized.length * 0.05 && middleStroke > normalized.length * 0.045 ? "F" : "uncertain";
}

export function hasAttendanceFreeRowName(sample: SheetSampler, left: number, right: number, top: number, bottom: number) {
  let dark = 0;
  for (let y = top + 2; y < bottom - 2; y += 1.1) {
    for (let x = left + 4; x < right - 3; x += 1.2) {
      if (sample(x, y) < 150 && ++dark >= 10) return true;
    }
  }
  return false;
}
