import type { StateId, BaseState } from '../state';
import type { Gizmo, GizmoOwner } from '../../shared';

/** The stable identifier in the Gizmo factory registry. Suggested to use a prefixed string with a business context. */
export type GizmoRegistrationId = string & {}

/** The Artis internal Gizmo registration ID. */
export enum BuiltinGizmoId {
  /** Hand-shaped interaction Gizmo. */
  HAND = 'hand',
  /** Icon for Gizmo. */
  ICON = 'icon',
  /** Load the resource Gadget. */
  LOADING = 'loading',
  /** Viewport coverage layer Gizmo. */
  VIEWPORT_OVERLAY = 'viewport-overlay',
  /** Read-only selection Gizmo. */
  READONLY_SELECTION = 'readonly-selection',
  /** Image cropping Gizmo. */
  IMAGE_CUT = 'image-cut',
  /** Add image expansion Gadget. */
  IMAGE_EXPAND = 'image-expand',
  /** Sprite Text Editor Gizmo. */
  SPRITE_TEXT_EDIT = 'sprite-text-edit',
  /** Edit the mask Gizmo. */
  MASK = 'mask',
  /** Create a Gizmo element. */
  ITEM_CREATE = 'item-create',
}

/** When creating a custom Gizmo, the runtime context is available. */
export type GizmoFactoryContext = {
  /** Get the owner of the Gizmo for the current Artis instance. */
  readonly owner: GizmoOwner;
  /** Create a State for the Gizmo collection request. */
  readonly state: BaseState;
  /** The Gizmo registry used by the current instance is being referred to. */
  readonly registry: GizmoRegistry;
}

/**
 * Create one or more Gizmo to bind to the State.
 * @param context All owners, states, and registries available from the factory.
 */
export type RegisteredGizmoFactory = (context: GizmoFactoryContext) => Gizmo | readonly Gizmo[]

/** The reference to the State object, which can be an ID or an inline factory. */
export type StateGizmoBinding = GizmoRegistrationId | RegisteredGizmoFactory
/**
 * @internal
 * The instance assembly options for the GizmoRegistry; use `artis.gizmos` to access the assembled registry.
 */
export type GizmoRegistryOptions = {
  /**
   * The factory has been replaced, so it should be called.
   * @param id Register the ID for the ID change in the factory.
   */
  readonly onReplace?: (id: GizmoRegistrationId) => void;
}

/** Manages a collection of ordered Gizmos that are combinable in business states. */
export class GizmoRegistry {
  private readonly factories = new Map<GizmoRegistrationId, RegisteredGizmoFactory>();
  private readonly consumers = new Map<GizmoRegistrationId, Map<StateId, number>>();

  /**
   * @internal
   * Create a Gizmo registry.
   * @param options The lifecycle hook for the replacement operation.
   * Create an Artis instance; use `artis.gizmos` for business extensions.
   */
  constructor (private readonly options: GizmoRegistryOptions = {}) {}

  /**
   * Register a new factory using an unused ID.
   * @param id Register ID
   * @param factory Associated with the given ID.
   */
  register (id: GizmoRegistrationId, factory: RegisteredGizmoFactory): void {
    if (this.factories.has(id)) {
      throw new Error(`[GizmoRegistry] Gizmo "${id}" is already registered.`);
    }
    this.factories.set(id, factory);
  }

  /**
   * Replace the existing factory; rollback on failure of the hook.
   * @param id Register ID
   * @param factory "Replace the factory"
   */
  replace (id: GizmoRegistrationId, factory: RegisteredGizmoFactory): void {
    if (!this.factories.has(id)) {
      throw new Error(`[GizmoRegistry] Gizmo "${id}" is not registered.`);
    }
    const previous = this.factories.get(id)!;

    this.factories.set(id, factory);
    try {
      this.options.onReplace?.(id);
    } catch (error) {
      this.factories.set(id, previous);
      try {
        this.options.onReplace?.(id);
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          `[GizmoRegistry] Gizmo "${id}" replacement failed and the previous runtime could not be restored.`,
          { cause: rollbackError },
        );
      }
      throw error;
    }
  }

  /**
   * Remove unused factories; IDs that have been registered as States will be rejected.
   * @param id Register ID
   */
  unregister (id: GizmoRegistrationId): void {
    const consumers = this.getConsumers(id);

    if (consumers.length > 0) {
      throw new Error(`[GizmoRegistry] Gizmo "${id}" is used by State(s): ${consumers.join(', ')}.`);
    }
    this.factories.delete(id);
  }

  /**
   * Check if the factory has been registered.
   * @param id Register ID
   */
  has (id: GizmoRegistrationId): boolean {
    return this.factories.has(id);
  }

  /**
   * Returns the State ID corresponding to the specified Gizmo registration ID.
   * @param id Register ID
   */
  getConsumers (id: GizmoRegistrationId): readonly StateId[] {
    return [...(this.consumers.get(id)?.keys() ?? [])];
  }

  /**
   * Validate and retain the registered ID from the specified State reference.
   * @param state Registering the Gizmo binding to the State.
   * @internal
   */
  registerState (state: BaseState): void {
    const ids = state.gizmos.filter((binding): binding is GizmoRegistrationId => typeof binding === 'string');

    for (const id of ids) {
      if (!this.factories.has(id)) {
        throw new Error(`[GizmoRegistry] Gizmo "${id}" required by State "${state.id}" is not registered.`);
      }
    }
    const occurrences = new Map<GizmoRegistrationId, number>();

    for (const id of ids) {
      occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
    }
    for (const [id, occurrenceCount] of occurrences) {
      const consumers = this.consumers.get(id) ?? new Map<StateId, number>();

      consumers.set(state.id, (consumers.get(state.id) ?? 0) + occurrenceCount);
      this.consumers.set(id, consumers);
    }
  }

  /**
   * Release the registration ID associated with the specified State.
   * @param state Release the State bound to Gizmo
   * @internal
   */
  unregisterState (state: BaseState): void {
    const occurrences = new Map<GizmoRegistrationId, number>();

    for (const binding of state.gizmos) {
      if (typeof binding === 'string') {
        occurrences.set(binding, (occurrences.get(binding) ?? 0) + 1);
      }
    }
    for (const [id, occurrenceCount] of occurrences) {
      const consumers = this.consumers.get(id);
      const count = consumers?.get(state.id) ?? 0;

      if (count <= occurrenceCount) {
        consumers?.delete(state.id);
      } else {
        consumers?.set(state.id, count - occurrenceCount);
      }
      if (consumers?.size === 0) {
        this.consumers.delete(id);
      }
    }
  }

  /**
   * Instantiate the ordered Gizmo collection; dispose of partial results if creation fails.
   * @param bindings Register ordered IDs or inline factories
   * @param owner Pass the runtime owner to each factory.
   * @param state Request the State of the Gizmo Collection
   */
  createSet (bindings: readonly StateGizmoBinding[], owner: GizmoOwner, state: BaseState): Gizmo[] {
    const context: GizmoFactoryContext = { owner, state, registry: this };
    const gizmos: Gizmo[] = [];

    try {
      for (const binding of bindings) {
        const factory = typeof binding === 'string' ? this.factories.get(binding) : binding;

        if (!factory) {
          throw new Error(`[GizmoRegistry] Gizmo "${String(binding)}" is not registered.`);
        }
        const result = factory(context);
        const created: readonly Gizmo[] = Array.isArray(result) ? result : [result];

        for (const gizmo of created) {
          if (gizmos.includes(gizmo)) {
            throw new Error(`[GizmoRegistry] Factory "${String(binding)}" returned a duplicate Gizmo instance.`);
          }
          gizmos.push(gizmo);
        }
      }
    } catch (error) {
      const cleanupErrors: unknown[] = [];

      for (const gizmo of [...new Set(gizmos)].reverse()) {
        try {
          gizmo.dispose();
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
        }
      }
      if (cleanupErrors.length > 0) {
        throw new AggregateError(
          [error, ...cleanupErrors],
          '[GizmoRegistry] Gizmo creation failed and partial results could not be fully disposed.',
          { cause: error },
        );
      }
      throw error;
    }

    return gizmos;
  }
}
