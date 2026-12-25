import type { Command } from '../../types';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type SpriteTextInfo = {
  text: string;
  fontSize: number;
  fontFamily: string;
  color: [number, number, number, number];
  /** Other attributes that may change */
  [key: string]: unknown;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type SpriteTextEditCommitCommandArgs = {
  /** Target item ID; must be a player instanceId. Artis converts through toVfxItemId; SceneArtis passes it directly. */
  itemId: string;
  newTextInfo: SpriteTextInfo;
  oldTextInfo: SpriteTextInfo;
  /**
   * Apply a complete SpriteText information.
   * @param itemId The Player instance ID; Artis should translate the ID before calling.
   * @param info The information to be written to the SpriteText.
   */
  applyTextInfo: (itemId: string, info: SpriteTextInfo) => void;
}

/**
 * @internal
 * Submit the command to revert the SpriteText edit result.
 */
export class SpriteTextEditCommitCommand implements Command {
  readonly id: string;
  readonly commandId = 'spriteTextEdit.commit';

  private itemId: string;
  private newTextInfo: SpriteTextInfo;
  private oldTextInfo: SpriteTextInfo;
  private applyTextInfo: (itemId: string, info: SpriteTextInfo) => void;

  /**
   * Construct a command to submit a SpriteText edit, caching both the new and old text information along with a callback.
   * @param args Command parameters (including ID, new and old SpriteText information, and applyTextInfo callback)
   */
  constructor (args: SpriteTextEditCommitCommandArgs) {
    this.id = `spriteTextEdit.commit_${Date.now()}`;
    this.itemId = args.itemId;
    this.newTextInfo = args.newTextInfo;
    this.oldTextInfo = args.oldTextInfo;
    this.applyTextInfo = args.applyTextInfo;
  }

  /** Apply the edited SpriteText information. */
  execute (): void {
    this.applyTextInfo(this.itemId, this.newTextInfo);
  }

  /** Restore the SpriteText information to the state before editing. */
  undo (): void {
    this.applyTextInfo(this.itemId, this.oldTextInfo);
  }

  /** Reapply the edited information */
  redo (): void {
    this.applyTextInfo(this.itemId, this.newTextInfo);
  }
}
