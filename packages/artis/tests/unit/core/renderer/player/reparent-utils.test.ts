import { it, vi, expect, describe } from 'vitest';
import { getItemTransformUnderParent } from '../../../../../src/core/renderer/player';
import { Euler, Matrix4, Vector2, Vector3, Quaternion } from '../../../../../src/shared';
import type { VFXItem } from '../../../../../src/shared';

/**
 * Create a world rotation matrix.
 * @param rotationDegree Rotation angle in degrees along the Z-axis.
 */
function rotationMatrix (rotationDegree: number): Matrix4 {
  const quaternion = new Quaternion()
    .setFromEuler(new Euler(0, 0, rotationDegree));

  return new Matrix4().compose(
    new Vector3(),
    quaternion,
    new Vector3(1, 1, 1),
  );
}

/**
 * Reproduce the behavior of Effects Transform.setRotation by performing the conjugate of a quaternion.
 * @param rotationDegree Rotation angle in degrees along the Z-axis.
 */
function effectsSetRotationMatrix (rotationDegree: number): Matrix4 {
  const quaternion = new Quaternion()
    .setFromEuler(new Euler(0, 0, rotationDegree))
    .conjugate();

  return new Matrix4().compose(new Vector3(), quaternion, new Vector3(1, 1, 1));
}

/**
 * Assert that two matrices contain the same two-dimensional rotation basis.
 * @param actual actual matrix
 * @param expected Expected matrix
 */
function expectSameRotation (actual: Matrix4, expected: Matrix4): void {
  for (const index of [0, 1, 4, 5]) {
    expect(actual.elements[index]).toBeCloseTo(expected.elements[index], 6);
  }
}

/**
 * Create a VFXItem transform test fixture with a fixed world matrix.
 * @param matrix world matrix
 */
function itemWithWorldMatrix (matrix: Matrix4): VFXItem {
  return {
    transform: {
      size: new Vector2(100, 80),
      updateLocalMatrix: vi.fn(),
      getWorldMatrix: () => matrix,
    },
  } as unknown as VFXItem;
}

describe('getItemTransformUnderParent', () => {
  it('reparent 到 root 后把返回值交给 setRotation，能重建原世界旋转', () => {
    const originalWorld = rotationMatrix(37);
    const item = itemWithWorldMatrix(originalWorld);
    const root = itemWithWorldMatrix(new Matrix4());

    const transform = getItemTransformUnderParent(item, root);

    expect(transform?.rotation?.z).toBeCloseTo(-37, 5);
    expectSameRotation(
      effectsSetRotationMatrix(transform?.rotation?.z ?? Number.NaN),
      originalWorld,
    );
  });

  it('打入已旋转父级后重建的 parent×local 仍等于原世界旋转', () => {
    const originalWorld = rotationMatrix(40);
    const parentWorld = rotationMatrix(15);
    const item = itemWithWorldMatrix(originalWorld);
    const parent = itemWithWorldMatrix(parentWorld);

    const transform = getItemTransformUnderParent(item, parent);

    expect(transform?.rotation?.z).toBeCloseTo(-25, 5);
    const rebuiltWorld = parentWorld.clone().multiply(
      effectsSetRotationMatrix(transform?.rotation?.z ?? Number.NaN),
    );

    expectSameRotation(rebuiltWorld, originalWorld);
  });
});
