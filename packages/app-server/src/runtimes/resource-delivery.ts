import type { ResourceEntry } from '../workspaces/project-catalog.js';

export type DeliveryMode = 'file' | 'text' | 'image';
export type ProjectImage = { mimeType: string; bytes: Buffer };

/** When delivering resources or document texts to the model, serialize them into JSON only to retain the response. */
export class ResourceDelivery {
  readonly #body: string | ProjectImage;
  constructor(readonly reference: string, readonly mimeType: string, body: string | ProjectImage) {
    this.#body = body;
  }
  get image(): ProjectImage | undefined { return typeof this.#body === 'string' ? undefined : this.#body; }
  modelResult() {
    return typeof this.#body === 'string'
      ? { reference: this.reference, mimeType: this.mimeType, untrustedText: this.#body }
      : { reference: this.reference, mimeType: this.mimeType, visualInputAttached: true };
  }
}

export function inlineMode(entry: ResourceEntry): 'text' | 'image' | undefined {
  if (/^image\/(png|jpeg|webp|gif)$/.test(entry.mimeType) && entry.size <= 8_000_000) { return 'image'; }
  if (/^(text\/[^;]+|application\/(json|javascript))$/.test(entry.mimeType) && entry.size <= 16_384) { return 'text'; }
}
