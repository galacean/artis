import type { Command } from '../command/types';

/** History records and associated Commands. */
export type HistoryOperation = {
  /** Type identifier. */
  type: 'push' | 'undo' | 'redo' | 'session' | 'clear';
  /** Command example. */
  command?: Command;
}
