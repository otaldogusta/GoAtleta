export function fieldScrollOffset(
  fieldY: number,
  fieldHeight: number,
  offset: number,
  viewportHeight: number,
  gap: number,
): number {
  const availableGap = fieldHeight <= viewportHeight ? Math.min(gap, (viewportHeight - fieldHeight) / 2) : gap;
  const top = Math.max(0, fieldY - availableGap);
  const bottom = fieldY + fieldHeight + availableGap;
  if (top < offset) return top;
  if (bottom > offset + viewportHeight) return Math.min(top, bottom - viewportHeight);
  return offset;
}
