import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { LookupFunction } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

export type ProviderDNSAddress = {
  address: string;
  family: 4 | 6;
}

export type ProviderDNSLookup = (hostname: string) => Promise<ProviderDNSAddress[]>

export type ProviderRequest = {
  body?: unknown;
  headers?: Record<string, string>;
  method: 'GET' | 'POST';
  signal?: AbortSignal;
}

export type ProviderResponse = {
  close(): Promise<void>;
  response: Response;
}

export type OpenAICompatibleTransport = {
  fetch(url: URL, request: ProviderRequest): Promise<ProviderResponse>;
}

export type ResolvedProviderBaseURL = {
  addresses: ProviderDNSAddress[];
  url: URL;
}

function normalizedHost (value: string): string {
  return value.toLowerCase().replace(/^\[|\]$/g, '');
}

function isLoopbackAddress (address: string): boolean {
  const normalized = normalizedHost(address);

  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1' || normalized === 'localhost') {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    return isLoopbackAddress(normalized.slice('::ffff:'.length));
  }

  return isIP(normalized) === 4 && normalized.startsWith('127.');
}

function isBlockedAddress (address: string): boolean {
  const normalized = normalizedHost(address);

  if (isLoopbackAddress(normalized)) {
    return false;
  }
  if (normalized.includes(':')) {
    return normalized.startsWith('fc')
      || normalized.startsWith('fd')
      || normalized.startsWith('fe8')
      || normalized.startsWith('fe9')
      || normalized.startsWith('fea')
      || normalized.startsWith('feb')
      || normalized.startsWith('ff')
      || normalized === '::';
  }
  const octets = normalized.split('.').map(Number);

  if (octets.length !== 4 || octets.some(octet => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return true;
  }
  const [first, second] = octets;

  return first === 0
    || first === 10
    || first === 100 && second >= 64 && second <= 127
    || first === 169 && second === 254
    || first === 172 && second >= 16 && second <= 31
    || first === 192 && second === 168
    || first >= 224;
}

async function defaultDNSLookup (hostname: string): Promise<ProviderDNSAddress[]> {
  const addresses = await dnsLookup(hostname, { all: true, verbatim: true });

  return addresses.map(({ address, family }) => {
    if (family !== 4 && family !== 6) {
      throw new Error('Provider host DNS resolution returned an unsupported address family.');
    }

    return { address, family };
  });
}

export function validateProviderURL (value: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('Provider base URL must be a valid HTTP or HTTPS URL.');
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || url.username || url.password || url.hash || url.search) {
    throw new Error('Provider base URL must be an HTTP or HTTPS origin without credentials, query, or fragment.');
  }
  const hostname = normalizedHost(url.hostname);

  if (url.protocol !== 'https:' && !isLoopbackAddress(hostname) && hostname !== 'localhost') {
    throw new Error('Provider base URLs outside loopback must use HTTPS.');
  }
  if (isIP(hostname) && isBlockedAddress(hostname)) {
    throw new Error('Provider base URL must not target a private or restricted IP address.');
  }

  return url;
}

export function parseOpenAICompatibleBaseURL (value: string): URL {
  const url = validateProviderURL(value);

  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`;

  return url;
}

export function parsePublicMediaURL (value: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('Media download URL must be a valid HTTPS URL.');
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.hash) {
    throw new Error('Media download URL must be HTTPS without credentials or fragment.');
  }

  return url;
}

export async function resolveOpenAICompatibleBaseURL (value: string, lookup: ProviderDNSLookup = defaultDNSLookup): Promise<ResolvedProviderBaseURL> {
  const url = parseOpenAICompatibleBaseURL(value);
  const hostname = normalizedHost(url.hostname);
  const literalAddressFamily = isIP(hostname);

  if (literalAddressFamily === 4 || literalAddressFamily === 6) {
    return { url, addresses: [{ address: hostname, family: literalAddressFamily }] };
  }
  let addresses: ProviderDNSAddress[];

  try {
    addresses = await lookup(hostname);
  } catch {
    throw new Error('Provider host DNS resolution failed.');
  }
  if (addresses.length === 0) {
    throw new Error('Provider host DNS resolution returned no addresses.');
  }
  const loopbackHost = hostname === 'localhost' || hostname.endsWith('.localhost');

  if (loopbackHost) {
    if (addresses.some(address => !isLoopbackAddress(address.address))) {
      throw new Error('Loopback provider host resolved to a non-loopback address.');
    }
  } else if (addresses.some(address => isBlockedAddress(address.address))) {
    throw new Error('Provider host resolves to a private or restricted IP address.');
  }

  return { url, addresses };
}

export async function resolvePublicMediaURL (value: string, lookup: ProviderDNSLookup = defaultDNSLookup): Promise<ResolvedProviderBaseURL> {
  const url = parsePublicMediaURL(value);
  const hostname = normalizedHost(url.hostname);
  const literalAddressFamily = isIP(hostname);
  let addresses: ProviderDNSAddress[];

  if (literalAddressFamily === 4 || literalAddressFamily === 6) {
    addresses = [{ address: hostname, family: literalAddressFamily }];
  } else {
    try {
      addresses = await lookup(hostname);
    } catch {
      throw new Error('Media download host DNS resolution failed.');
    }
  }
  if (addresses.length === 0) {
    throw new Error('Media download host DNS resolution returned no addresses.');
  }
  if (addresses.some(({ address }) => isLoopbackAddress(address) || isBlockedAddress(address))) {
    throw new Error('Media download URL resolves to a private or restricted address.');
  }

  return { url, addresses };
}

function createPinnedTransport (resolveURL: (value: string) => Promise<ResolvedProviderBaseURL>): OpenAICompatibleTransport {
  return {
    async fetch (url: URL, request: ProviderRequest): Promise<ProviderResponse> {
      const requestURL = new URL(url.toString());
      const resolved = await resolveURL(url.toString());
      const pinnedAddress = resolved.addresses[0];
      const pinnedLookup: LookupFunction = (_hostname, options, callback) => {
        if (options.all) {
          callback(null, [pinnedAddress]);
        } else {
          callback(null, pinnedAddress.address, pinnedAddress.family);
        }
      };
      const dispatcher = new Agent({
        connect: {
          lookup: pinnedLookup,
        },
      });

      try {
        const response = await undiciFetch(requestURL, {
          method: request.method,
          headers: request.headers,
          body: request.body as never,
          signal: request.signal,
          redirect: 'error',
          dispatcher,
        });

        return {
          response: response as unknown as Response,
          close: () => dispatcher.close(),
        };
      } catch (error) {
        await dispatcher.destroy();
        throw error;
      }
    },
  };
}

export function createOpenAICompatibleTransport (lookup: ProviderDNSLookup = defaultDNSLookup): OpenAICompatibleTransport {
  return createPinnedTransport(value => resolveOpenAICompatibleBaseURL(value, lookup));
}

export function createPublicMediaTransport (lookup: ProviderDNSLookup = defaultDNSLookup): OpenAICompatibleTransport {
  return createPinnedTransport(value => resolvePublicMediaURL(value, lookup));
}
