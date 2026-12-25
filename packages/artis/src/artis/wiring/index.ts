/**
 * @internal
 * Entry point for assembling the core services of Artis.
 */
export { setupCommands } from './setup-commands';
/** @internal */
export { setupPlugins } from './setup-plugins';
/** @internal */
export { setupCoreEventBindings, setupSelectionBindings } from './setup-event-bindings';
/** @internal */
export { registerBaseCommands } from './register-commands';
/** @internal */
export { setupKeyBindings } from './setup-keybindings';
/** @internal */
export { createHTMLCardHostPorts } from './html-card-host-ports';
