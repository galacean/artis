export type Point = [number, number, number];
export type Frame = { center: Point; corners: Point[]; radius: number };
export const fov = 40;
export const initialYaw = Math.atan2(0.4, 1);
export const initialPitch = Math.atan2(0.2, Math.hypot(0.4, 1));

/** Keep the transformed bounds of each primitive. A single world box wastes
 * most of the viewport on thin, tilted objects. */
export function addBounds(corners: Point[], min: number[], max: number[], matrix: number[]): void {
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? min[0] : max[0];
    const y = i & 2 ? min[1] : max[1];
    const z = i & 4 ? min[2] : max[2];

    corners.push([
      matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
      matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
      matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
    ]);
  }
}

export function modelFrame(corners: Point[]): Frame {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  for (const point of corners) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], point[i]);
      max[i] = Math.max(max[i], point[i]);
    }
  }
  const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;

  if (!Number.isFinite(radius) || radius === 0) { throw new Error('Empty model scene.'); }

  return { center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], corners, radius };
}

export function frameDistance(frame: Frame, aspect: number): number {
  const halfHeight = Math.tan(fov * Math.PI / 360);
  const halfWidth = halfHeight * aspect;
  const { corners, center } = frame;
  const cy = Math.cos(initialYaw), sy = Math.sin(initialYaw);
  const cp = Math.cos(initialPitch), sp = Math.sin(initialPitch);
  let distance = frame.radius;

  for (const point of corners) {
    const x = point[0] - center[0], y = point[1] - center[1], z = point[2] - center[2];
    const depth = x * sy + z * cy;
    const fit = Math.max(Math.abs(x * cy - z * sy) / halfWidth, Math.abs(y * cp - depth * sp) / halfHeight);

    distance = Math.max(distance, y * sp + depth * cp + 1.15 * fit);
  }

  return distance;
}
