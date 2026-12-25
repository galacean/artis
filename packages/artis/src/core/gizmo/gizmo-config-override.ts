
import { loadingConfig } from '../../shared';
import type { ConfigValue, GizmoManager, AnyConfigDefinition } from '../../shared';

/** Gizmo configuration definitions and their initialization values. */
export type GizmoConfigOverride<D extends AnyConfigDefinition = AnyConfigDefinition> =
  readonly [definition: D, partial: D extends typeof loadingConfig
    ? Omit<Partial<ConfigValue<D>>, 'loadingFragment'> & { loadingFragment?: string | false }
    : Partial<ConfigValue<D>>]

const HIDDEN_LOADING_FRAGMENT = `
precision highp float;
void main() {
  discard;
}
`;

/**
 * Create a Gizmo configuration override.
 * @param definition Gizmo configuration definition
 * @param partial Partial configuration values
 * @returns Define a tuple composed of a configuration object and a value.
 */
export function gizmoConfig (
  definition: typeof loadingConfig,
  partial: Omit<Partial<ConfigValue<typeof loadingConfig>>, 'loadingFragment'> & { loadingFragment?: string | false },
): GizmoConfigOverride<typeof loadingConfig>;
/**
 * Create a generic Gizmo configuration override.
 * @param definition Gizmo configuration definition
 * @param partial Partial configuration values
 * @returns Define a tuple composed of a configuration object and a value.
 */
export function gizmoConfig<D extends AnyConfigDefinition> (
  definition: D,
  partial: Partial<ConfigValue<D>>,
): GizmoConfigOverride<D>;
/**
 * Return the implementation of the Gizmo configuration tuple.
 * @param definition Gizmo configuration definition
 * @param partial Partial configuration values
 * @returns Define a tuple composed of a configuration object and a value.
 */
export function gizmoConfig (
  definition: AnyConfigDefinition,
  partial: unknown,
): GizmoConfigOverride {
  return [definition, partial] as GizmoConfigOverride;
}

/**
 * @internal
 * Apply the configuration to the Gizmo manager.
 * @param gizmoManager Gizmo Manager
 * @param overrides Configure the list of overlays.
 */
export function applyGizmoConfigs (
  gizmoManager: GizmoManager,
  overrides?: readonly GizmoConfigOverride[],
): void {
  if (!overrides) {
    return;
  }
  const { configs } = gizmoManager;

  for (const [definition, partial] of overrides) {
    if (definition === loadingConfig) {
      const loadingFragment = (partial as { loadingFragment?: string | false }).loadingFragment;

      if (loadingFragment === false || loadingFragment === '') {
        configs.set(loadingConfig, { loadingFragment: HIDDEN_LOADING_FRAGMENT });
        continue;
      }
    }
    configs.set(definition, partial);
  }
}
