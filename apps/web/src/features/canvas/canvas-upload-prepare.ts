import { validateGeScene } from '@galacean/artis-app-protocol';
import { convertIRToGE } from '@galacean/ge-ir';
import { convertLottieToIR, extractLottieFromZip } from '@galacean/lottie-ir';
import type { LottieToIRResult } from '@galacean/lottie-ir';
import { LocalizedError } from '../../shared/i18n';

/** ZIP local file header: PK\x03\x04. */
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

export interface PreparedEffect {
  /** GE JSON file ready for bridge.importAsset. */
  geFile: File;
  /** GE scene object (including `type: 'ge'`) for final structural validation by the caller. */
  geScene: unknown;
  /** Nonfatal conversion diagnostics, such as unsupported/clipped features, shown only as UI notices without blocking import. */
  warnings: string[];
}

/** Identify ZIP archives by filename extension for routing, not full validation. */
export function isZipByName (name: string): boolean {
  return /\.(zip|lottie)$/i.test(name);
}

/**
 * Read the preview dimensions of a GE scene's entry composition.
 *
 * Match `compositionId` in `compositions` and read `previewSize: [width, height]`; return null if any step fails,
 * leaving the caller to decide whether to use default dimensions.
 */
export function parseGePreviewSize (scene: unknown): { width: number; height: number } | null {
  if (scene == null || typeof scene !== 'object' || Array.isArray(scene)) {
    return null;
  }
  const json = scene as { compositionId?: unknown; compositions?: unknown };

  if (typeof json.compositionId !== 'string' || !Array.isArray(json.compositions)) {
    return null;
  }
  const composition = (json.compositions as unknown[]).find(
    (comp): comp is { previewSize?: unknown } =>
      comp != null &&
      typeof comp === 'object' &&
      !Array.isArray(comp) &&
      (comp as { id?: unknown }).id === json.compositionId,
  );

  if (!composition || !Array.isArray(composition.previewSize)) {
    return null;
  }
  const [width, height] = composition.previewSize as unknown[];

  if (typeof width !== 'number' || typeof height !== 'number') {
    return null;
  }

  return { width, height };
}

/** Detect ZIP data from the Uint8Array prefix for general format sniffing. */
export function isZipBytes (bytes: Uint8Array): boolean {
  return ZIP_MAGIC.every((byte, index) => bytes[index] === byte);
}

/** Check whether an object follows the SDK GE scene convention (top-level `type === 'ge'`). */
export function isGeScene (value: unknown): boolean {
  return validateGeScene(value).length === 0;
}

/** Combine diagnostics from both conversion stages into UI warnings, retaining only warning severity and noting feature. */
function toWarnings (diagnostics: LottieToIRResult['diagnostics']): string[] {
  return diagnostics
    .filter(diagnostic => diagnostic.severity === 'warning')
    .map(diagnostic => diagnostic.feature != null
      ? `${diagnostic.feature}: ${diagnostic.message}`
      : diagnostic.message);
}

/**
 * Preserve original GE JSON files. Plain Lottie JSON and ZIP archives with assets share IR → GE conversion.
 */
export async function prepareEffectsFromFile (file: File): Promise<PreparedEffect> {
  if (isZipByName(file.name) || file.type === 'application/zip' ||
    isZipBytes(new Uint8Array(await file.slice(0, ZIP_MAGIC.length).arrayBuffer()))) {
    const { json, ...zipResources } = await extractLottieFromZip(await file.arrayBuffer());

    return convertToGE(convertLottieToIR(json, { zipResources }), file.name);
  }

  const parsed = JSON.parse(await file.text());

  if (isGeScene(parsed)) {
    return { geFile: file, geScene: parsed, warnings: [] };
  }

  return convertToGE(convertLottieToIR(parsed), file.name);
}

/** Read the remote response only once, then detect its contents using local-file rules. */
export async function prepareEffectsFromURL (url: string): Promise<PreparedEffect> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new LocalizedError('canvas:canvasUploadPrepare.pullFailedHttp', { value1: String(response.status) });
  }

  const path = url.split(/[?#]/, 1)[0];
  const basename = path.slice(path.lastIndexOf('/') + 1) || 'scene';
  const isZip = isZipByName(basename) || /zip/i.test(response.headers.get('content-type') ?? '');
  const name = isZip || /\.json$/i.test(basename) ? basename : `${basename}.json`;
  const type = isZip ? 'application/zip' : 'application/json';

  return prepareEffectsFromFile(new File([await response.blob()], name, { type }));
}

function convertToGE (ir: LottieToIRResult, sourceName: string): PreparedEffect {
  const { scene, diagnostics } = convertIRToGE(ir.scene);
  const baseName = sourceName.replace(/\.[^.]+$/, '') || 'lottie';

  return {
    geFile: new File([JSON.stringify(scene)], `${baseName}.json`, { type: 'application/json' }),
    geScene: scene,
    warnings: toWarnings([...ir.diagnostics, ...diagnostics]),
  };
}
