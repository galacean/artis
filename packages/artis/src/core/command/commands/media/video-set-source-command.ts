import { CommandResourceStage } from '../../types';
import { CommandFailureSlot } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import type { VideoItemProperty } from '../../../types';

/** Public parameters of `video.setSource` */
export type VideoSetSourceCommandInput = {
  /** The ID of the target element. */
  itemId: string;
  /** New video resource address. */
  newVideoUrl: string;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type VideoSetSourceCommandArgs = VideoSetSourceCommandInput & {
  itemService: ItemService;
  store: BaseStore;
}

/**
 * Modify the command to revoke a video resource.
 */
export class VideoSetSourceCommand implements Command {
  readonly id: string;
  readonly commandId = 'video.setSource';
  readonly syncSource = 'store';
  completion: Promise<void> = Promise.resolve();

  private itemId: string;
  private newVideoUrl: string;
  private oldVideoUrl: string;
  private itemService: ItemService;
  private store: BaseStore;
  /** Details of the last source switch failure. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * Construct a command to modify the video source, and snapshot the old video URL from the store.
   * @param args The command parameters (including the ID, new video URL, ItemService, and Store).
   * @internal
   */
  constructor (args: VideoSetSourceCommandArgs) {
    this.id = `video.setSource_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.itemId = args.itemId;
    this.newVideoUrl = args.newVideoUrl;
    this.itemService = args.itemService;
    this.store = args.store;

    // snap old video URL
    const item = this.store.items.find(i => i.id === this.itemId);

    this.oldVideoUrl = (item?.property as VideoItemProperty | undefined)?.video ?? '';
  }

  /** Replace the element's video source with a new URL asynchronously and return the result through the completion. */
  execute (): void {
    this.completion = this.replaceSource(this.newVideoUrl);
  }

  /** Restore the video source snapshot asynchronously, returning the result through the completion. */
  undo (): void {
    this.completion = this.replaceSource(this.oldVideoUrl);
  }

  /** Reapply the target video source asynchronously, returning the result via the completion. */
  redo (): void {
    this.completion = this.replaceSource(this.newVideoUrl);
  }

  /** Detailed structure details of the last failed source migration; retain the original exception even on completion reject. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureSlot.failure;
  }

  /** Unified Command Failure Details Export. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureSlot.failures;
  }

  /** Update video resources and collect the failure of the current operation. @param url The target video address. */
  private replaceSource (url: string): Promise<void> {
    const context = { stage: CommandResourceStage.REPLACE, itemId: this.itemId, resourceUrl: url };

    return this.failureSlot.run(this.itemService,
      () => this.itemService.updateVideoContent(this.itemId, { videoUrl: url }), context);
  }
}
