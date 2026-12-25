/** This is the entry point for public registration and configuration; instance assembly is performed via ./internal. */
export { BuiltinGizmoId, GizmoRegistry } from './gizmo-registry';
export type {
  GizmoFactoryContext,
  GizmoRegistrationId,
  RegisteredGizmoFactory,
  StateGizmoBinding,
} from './gizmo-registry';

// Gizmo configuration overrides.
export { gizmoConfig } from './gizmo-config-override';
export type { GizmoConfigOverride } from './gizmo-config-override';
