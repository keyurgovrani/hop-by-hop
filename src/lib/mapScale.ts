// How far to shrink the map canvas so it fits its container. It never grows past its drawn size.
export function mapScale({ available, width }: { available: number; width: number }): number {
  return Math.min(1, available / width);
}
