import { FormData } from 'undici';
import {
  createOpenAICompatibleTransport,
  parseOpenAICompatibleBaseURL,
} from '../../providers/openai-compatible-client.js';
import type { OpenAICompatibleTransport, ProviderResponse } from '../../providers/openai-compatible-client.js';
import { openAIMediaBytes, optionString, parseJSONResponse } from './provider-utils.js';
import { commandTimeoutSignal, resolveBudgetMS } from '../env.js';
import { MediaTimeoutError } from '../errors.js';
import { fetchImageGenerationWithResponseRetry } from '../image-generation-retry.js';
import type { MediaProvider } from './types.js';

const DEFAULT_IMAGE_TIMEOUT_MS = 5 * 60_000;

export type CustomImageProviderOptions = {
  transport?: OpenAICompatibleTransport;
  downloadTransport?: OpenAICompatibleTransport;
  imageTimeoutMs?: number;
}

export function createCustomImageProvider (options: CustomImageProviderOptions = {}): MediaProvider {
  const transport = options.transport ?? createOpenAICompatibleTransport();

  return {
    id: 'custom-image',
    async generate (input, config, signal, _onProgress) {
      const baseURL = parseOpenAICompatibleBaseURL(config.baseUrl);
      const model = input.model;

      if (input.surface !== 'image') {
        throw new Error('Custom Image API only supports image generation.');
      }
      const imageTimeoutMs = resolveBudgetMS('AA_CUSTOM_IMAGE_TIMEOUT_MS', options.imageTimeoutMs, DEFAULT_IMAGE_TIMEOUT_MS);
      const headers: Record<string, string> = {};

      if (config.apiKey) {
        headers.authorization = `Bearer ${config.apiKey}`;
      }
      let body: unknown;
      let endpoint: string;

      if (input.inputImages.length > 0) {
        endpoint = 'images/edits';
        const form = new FormData();

        form.set('model', model);
        form.set('prompt', input.prompt);
        form.set('size', optionString(input.options, 'size', '1024x1024'));
        input.inputImages.forEach((image, index) => {
          form.append('image', new Blob([Uint8Array.from(image.bytes)], { type: image.mimeType }), `input-${index}.png`);
        });
        if (input.maskImage) {
          form.set('mask', new Blob([Uint8Array.from(input.maskImage.bytes)], { type: input.maskImage.mimeType }), 'mask.png');
        }
        body = form;
      } else {
        endpoint = 'images/generations';
        headers['content-type'] = 'application/json';
        body = JSON.stringify({ model, prompt: input.prompt, n: 1, size: optionString(input.options, 'size', '1024x1024'), response_format: 'b64_json' });
      }
      const issueRequest = (): Promise<ProviderResponse> => {
        const fetchSignal = commandTimeoutSignal(signal, imageTimeoutMs);

        return transport.fetch(new URL(endpoint, baseURL), { method: 'POST', headers, body, signal: fetchSignal }).catch(error => {
          if (signal.aborted) {
            throw new DOMException('Media generation cancelled.', 'AbortError');
          }
          if (imageTimeoutMs > 0 && error instanceof Error && (error.name === 'TimeoutError' || /timed?\s*out/i.test(error.message))) {
            throw new MediaTimeoutError(`Custom Image image POST timed out after ${imageTimeoutMs}ms: ${error.message}`);
          }
          throw error;
        });
      };
      const upstream = await fetchImageGenerationWithResponseRetry(issueRequest, undefined, { signal });

      try {
        const data = await parseJSONResponse(upstream.response, 'Custom Image API');

        return { bytes: await openAIMediaBytes(data, signal, options.downloadTransport) };
      } finally {
        await upstream.close();
      }
    },
  };
}
