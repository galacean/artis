import { it, vi, expect, describe } from 'vitest';
import { GizmoType } from '../../../../../src/shared';
import { registerBuiltinCommandBindings } from '../../../../../src/core/gizmo/bindings';
import type { GizmoCommandBinder } from '../../../../../src/core/gizmo/gizmo-command-binder';

describe('registerBuiltinCommandBindings', () => {
  it('为共有交互类型注册一次', () => {
    const register = vi.fn();
    const binder = { register } as unknown as GizmoCommandBinder;

    registerBuiltinCommandBindings(binder);

    const registeredTypes = register.mock.calls.map(([type]) => type as string);

    expect(registeredTypes).toEqual([
      GizmoType.CORNER_ROTATION,
      GizmoType.RESIZE_SELECTION,
      GizmoType.CHANGE_SELECTION,
      GizmoType.MOVE_SELECTION,
      GizmoType.BOX_SELECTION,
    ]);
    expect(new Set(registeredTypes).size).toBe(registeredTypes.length);
  });
});
