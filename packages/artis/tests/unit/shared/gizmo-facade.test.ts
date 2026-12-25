import { it, expect, describe } from 'vitest';
import {
  maskConfig,
  GizmoManager,
  computeFrameAutoLayout,
} from '@galacean/effects-plugin-editor-gizmo';
import { Box2 } from '@galacean/effects-math/es/extension/index';
import {
  Box2 as FacadeBox2,
  maskConfig as facadeMaskConfig,
  GizmoManager as FacadeGizmoManager,
  computeFrameAutoLayout as facadeComputeFrameAutoLayout,
} from '../../../src/shared';

describe('shared gizmo facade', () => {
  it('preserves class identity', () => {
    expect(FacadeBox2).toBe(Box2);
    expect(FacadeGizmoManager).toBe(GizmoManager);
  });

  it('preserves function and config token identity', () => {
    expect(facadeComputeFrameAutoLayout).toBe(computeFrameAutoLayout);
    expect(facadeMaskConfig).toBe(maskConfig);
  });
});
