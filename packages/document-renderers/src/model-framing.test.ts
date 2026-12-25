import { expect, it } from 'vitest';
import { addBounds, fov, frameDistance, initialPitch, initialYaw, modelFrame } from './model-framing';
import type { Point } from './model-framing';

it.each([0.5, 1, 1.4, 2])('keeps the full tilted model in the initial frame at aspect %s', aspect => {
  const corners: Point[] = [];
  const c = Math.cos(0.72), s = Math.sin(0.72);
  const matrix = (x: number, y: number, z: number) => [
    1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 7 + x, 8 + c * y - s * z, 9 + s * y + c * z, 1,
  ];

  addBounds(corners, [-2, -0.225, -1.5], [2, 0.225, 1.5], matrix(0, 0, 0));
  for (const sign of [1, -1]) {
    addBounds(corners, [-0.15, -0.1, -0.15], [0.15, 0.1, 0.15], matrix(sign * 1.8, -0.325, sign * 1.3));
  }

  const frame = modelFrame(corners);
  const distance = frameDistance(frame, aspect);
  const right = [Math.cos(initialYaw), 0, -Math.sin(initialYaw)];
  const up = [-Math.sin(initialYaw) * Math.sin(initialPitch), Math.cos(initialPitch), -Math.cos(initialYaw) * Math.sin(initialPitch)];
  const back = [Math.sin(initialYaw) * Math.cos(initialPitch), Math.sin(initialPitch), Math.cos(initialYaw) * Math.cos(initialPitch)];
  let reach = 0;

  for (const point of corners) {
    const dot = (axis: number[]) => axis.reduce((sum, v, i) => sum + v * (point[i] - frame.center[i]), 0);
    const depth = distance - dot(back);
    const halfHeight = depth * Math.tan(fov * Math.PI / 360);

    expect(depth).toBeGreaterThan(frame.radius * 0.01);
    reach = Math.max(reach, Math.abs(dot(right) / (halfHeight * aspect)), Math.abs(dot(up) / halfHeight));
  }
  expect(reach).toBeLessThan(1);
  expect(reach).toBeGreaterThan(0.75);
});

it('rejects scenes without usable bounds', () => {
  expect(() => modelFrame([])).toThrow();
  expect(() => modelFrame([[0, 0, 0], [NaN, 1, 1]])).toThrow();
});
