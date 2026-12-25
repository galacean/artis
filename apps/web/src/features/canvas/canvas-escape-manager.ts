import { createContext, useContext } from 'react';

/**
 * Escape cancellation signal scoped to the canvas.
 *
 * Handle Escape once at the canvas root and increment the signal; tools that need local cleanup
 * only subscribe to the signal, without maintaining Escape queues or handler registries.
 */
export const CanvasEscapeContext = createContext(0);

export function useCanvasEscapeVersion (): number {
  return useContext(CanvasEscapeContext);
}
