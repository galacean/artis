import type {
  HtmlStreamChunkContent,
  HtmlStreamCompleteContent,
} from '../utils/html-preview-runtime';

export type {
  HtmlStreamChunkContent,
  HtmlStreamCompleteContent,
} from '../utils/html-preview-runtime';

/** Collection of streaming update messages that the card can receive. */
export type HtmlStreamPatchContent = HtmlStreamChunkContent | HtmlStreamCompleteContent

/** Interface for controlling the batch dispatch of HTML fragments. */
export type HtmlStreamPatchController = {
  /** Append content to the pending buffer, ignoring calls made during cancellation or completion. */
  push: (chunk: string) => void;
  /** Immediately send the remaining content and the completion mark, then call onComplete. The call is ineffective. */
  complete: () => void;
  /** Cancel pending patches and discard untransmitted content, without sending the completion marker. */
  cancel: () => void;
}

/** Control the sending interval and write mode of the patch. */
export type CreateHtmlStreamPatchControllerOptions = {
  pageId: string;
  patch: (payload: HtmlStreamPatchContent) => boolean | undefined;
  /** The number of milliseconds to wait from the first untransmitted fragment, defaulting to 200. */
  flushMs?: number;
  onComplete?: () => void;
}

/** The settings used when converting continuous content into card patches. */
export type CreateHtmlStreamPatchesFromChunksOptions = {
  complete?: boolean;
  pageId: string;
}

/** The default batch send interval for streaming patches, in milliseconds. */
export const DEFAULT_HTML_STREAM_PATCH_FLUSH_MS = 200;

/** Convert sequences of consecutive HTML content fragments into patches that are compatible with card components. */
export function createHtmlStreamPatchesFromChunks (
  chunks: readonly string[],
  {
    complete = true,
    pageId,
  }: CreateHtmlStreamPatchesFromChunksOptions,
): HtmlStreamPatchContent[] {
  const patches: HtmlStreamPatchContent[] = chunks.map((htmlChunk, index) => ({
    artifactType: 'html',
    htmlChunk,
    kind: 'html-stream-chunk',
    pageId,
    revision: index + 1,
  }));

  if (complete) {
    patches.push({
      artifactType: 'html',
      done: true,
      kind: 'html-stream-complete',
      pageId,
      revision: patches.length + 1,
    });
  }

  return patches;
}

/** Create a controller that merges and sends HTML patches at the specified intervals. */
export function createHtmlStreamPatchController ({
  flushMs = DEFAULT_HTML_STREAM_PATCH_FLUSH_MS,
  onComplete,
  pageId,
  patch,
}: CreateHtmlStreamPatchControllerOptions): HtmlStreamPatchController {
  let canceled = false;
  let completed = false;
  let pendingChunk = '';
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearPendingFlush = () => {
    if (timer === undefined) {
      return;
    }
    clearTimeout(timer);
    timer = undefined;
  };

  const flush = () => {
    clearPendingFlush();
    if (canceled || !pendingChunk) {
      return;
    }
    const htmlChunk = pendingChunk;

    pendingChunk = '';
    patch({
      artifactType: 'html',
      htmlChunk,
      kind: 'html-stream-chunk',
      pageId,
      revision: revision += 1,
    });
  };

  const scheduleFlush = () => {
    if (timer !== undefined || canceled || completed) {
      return;
    }
    timer = setTimeout(flush, flushMs);
  };

  return {
    cancel: () => {
      canceled = true;
      pendingChunk = '';
      clearPendingFlush();
    },
    complete: () => {
      if (canceled || completed) {
        return;
      }
      flush();
      patch({
        artifactType: 'html',
        done: true,
        kind: 'html-stream-complete',
        pageId,
        revision: revision += 1,
      });
      completed = true;
      onComplete?.();
    },
    push: chunk => {
      if (canceled || completed || !chunk) {
        return;
      }
      pendingChunk += chunk;
      scheduleFlush();
    },
  };
}
