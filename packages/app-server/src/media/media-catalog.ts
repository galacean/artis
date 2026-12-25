import type { MediaCapability, MediaProviderDescriptor, MediaProviderId, MediaSurface } from '@galacean/artis-app-protocol';

export const MEDIA_PROVIDERS: readonly MediaProviderDescriptor[] = [
  {
    id: 'custom-image',
    label: 'Custom Image API',
    hint: 'OpenAI-compatible images/generations + images/edits (local or cloud)',
    surfaces: ['image'],
    defaultBaseUrl: 'https://api.openai.com/v1',
    docsUrl: 'https://platform.openai.com/docs/api-reference/images',
  },
  {
    id: 'custom-gateway',
    label: 'Custom Gateway',
    hint: 'Unified gateway endpoint for image + video models (body-embedded method routing)',
    surfaces: ['image', 'video'],
    defaultBaseUrl: '',
    docsUrl: '',
  },
  {
    id: 'volcengine',
    label: 'Volcengine Ark',
    hint: 'Seedream, SeedEdit, Seedance and Doubao TTS',
    surfaces: ['image', 'video', 'audio'],
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    docsUrl: 'https://www.volcengine.com/docs/82379',
  },
];

export type ImageModelEntry = { id: string; caps: MediaCapability[]; pattern: RegExp }

/** Known image model families and the capabilities each supports. Order
 * matters — the first entry whose `pattern` matches the configured model id
 * wins. Any model that does not match a row here defaults to text-only (`t2i`)
 * so the agent cannot accidentally submit an edit-style prompt to a model
 * that cannot consume reference images. Add a new model family by appending a
 * row. */
export const IMAGE_MODELS: readonly ImageModelEntry[] = [
  { id: 'seededit', caps: ['i2i'], pattern: /seededit/i },
  // Qwen Image 3.0 supports reference-image editing (I2I), but its
  // OpenAI-compatible endpoint does not support multipart `/images/edits` or
  // masks, so it must not be advertised as an inpaint model.
  { id: 'qwen', caps: ['t2i', 'i2i'], pattern: /qwen/i },
  { id: 'gpt-image', caps: ['t2i', 'i2i', 'inpaint'], pattern: /^gpt-image-/i },
  { id: 'dall-e-2', caps: ['t2i', 'i2i'], pattern: /dall-?e-?2\b/i },
  { id: 'seedream', caps: ['t2i', 'i2i'], pattern: /seedream/i },
  { id: 'nano-banana', caps: ['t2i', 'i2i'], pattern: /nano-banana/i },
  { id: 'flux-kontext', caps: ['t2i', 'i2i'], pattern: /flux-kontext/i },
];

export function imageModelCapabilities (model: string, providerId: MediaProviderId): MediaCapability[] {
  const capabilities = IMAGE_MODELS.find(entry => entry.pattern.test(model))?.caps ?? ['t2i'];

  // Both OpenAI-compatible providers forward the image-edit mask for the
  // declared GPT Image family. Volcengine keeps the generic I2I contract and
  // must not be advertised as mask-capable by this adapter.
  return providerId === 'volcengine' ? capabilities.filter(capability => capability !== 'inpaint') : capabilities;
}

export function resolveCapabilities (surface: MediaSurface, model: string, providerId: MediaProviderId): MediaCapability[] {
  if (surface === 'image') {
    return imageModelCapabilities(model, providerId);
  }
  if (surface === 'video') {
    return ['t2v', 'i2v'];
  }

  return ['tts'];
}
