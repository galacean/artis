/**
 * Import from the Gizmo source contract.
 */
import { it, expect, describe } from 'vitest';
// namespace import checks the complete runtime exports of barrel.
import * as gizmoBarrel from '../../../../src/core/gizmo';
import * as gizmoInternal from '../../../../src/core/gizmo/internal';
import * as core from '../../../../src/core';
import { GizmoManager } from '../../../../src/shared/gizmo';

describe('Gizmo import 来源契约', () => {
  it('GizmoManager 及相关类型不再经 core/gizmo barrel 导出', () => {
    const leaked = [
      'GizmoManager',
      'GizmoTypeMap',
      'GizmoTypeKey',
      'GizmoManagerContext',
    ].filter(name => name in gizmoBarrel);

    // Type symbols are not present in the namespace object during runtime. Hence, GizmoManager is a class instead of a namespace, which is a regression.
    expect(leaked).not.toContain('GizmoManager');
  });

  it('Gizmo 命令装配由内部 barrel 提供，公共 barrel 保留注册和配置能力', () => {
    expect(gizmoInternal.GizmoCommandBinder).toBeTypeOf('function');
    expect('GizmoCommandBinder' in gizmoBarrel).toBe(false);
    expect('GizmoCommandBinder' in core).toBe(false);
    expect(gizmoBarrel.GizmoRegistry).toBeTypeOf('function');
    expect(gizmoBarrel.gizmoConfig).toBeTypeOf('function');
  });

  it('顶层 core barrel 同样不再透传 GizmoManager', () => {
    expect('GizmoManager' in core).toBe(false);
  });

  it('shared/gizmo 转发 @galacean/effects-plugin-editor-gizmo 的原始 GizmoManager', async () => {
    const mod = await import('@galacean/effects-plugin-editor-gizmo');

    expect(mod.GizmoManager).toBeTypeOf('function');
    expect(GizmoManager).toBe(mod.GizmoManager);
  });
});
