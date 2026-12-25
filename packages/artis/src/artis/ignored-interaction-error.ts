/**
 * @internal
 * Internal business rejection error; package root is not exported, the business code is sensed to fail through public events and command results.
 */
export class IgnoredInteractionError extends Error {
  /** Error code, indicating that the interaction has been ignored and configuration rejection. */
  readonly code = 'IGNORED_INTERACTION' as const;
  /** The ID of the rejected command. */
  readonly commandId: string;
  /** The ID of the target element that the rejected operation targets. */
  readonly itemId: string;
  /** The name of the element that is on the hit ignore list. */
  readonly itemName: string;

  /**
   * Construct a command with its context containing the target element, ignoring interaction errors.
   * @param commandId The ID of the command that was refused to be executed.
   * @param itemId ID of the element that was refused operation on.
   * @param itemName The name of the element that is ignored from the interaction blacklist.
   */
  constructor (commandId: string, itemId: string, itemName: string) {
    super(`Command "${commandId}" rejected: item "${itemName}" (id=${itemId}) is configured to ignore interaction.`);
    this.name = 'IgnoredInteractionError';
    this.commandId = commandId;
    this.itemId = itemId;
    this.itemName = itemName;
  }
}
