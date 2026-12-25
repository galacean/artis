import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BuiltInDesignSystemCatalogError,
  loadBuiltInDesignSystems,
  resolveBuiltInDesignSystemsDirectory,
} from '@galacean/artis-plugins/ui-design/server/catalog';

describe('built-in design system catalog', () => {
  it('loads seven linted systems with stable hashes, semantic previews, and passing contrast', async () => {
    const systems = await loadBuiltInDesignSystems();
    const repeated = await loadBuiltInDesignSystems();
    const reports = JSON.parse(await readFile(path.join(resolveBuiltInDesignSystemsDirectory(), 'previews.json'), 'utf8')) as {
      schemaVersion: number;
      systems: { id: string; revision: number; contentHash: string; preview: unknown; validation: unknown }[];
    };

    expect(systems.map(system => system.manifest.id)).toEqual([
      'builtin:artis-standard',
      'builtin:linear',
      'builtin:vercel',
      'builtin:stripe',
      'builtin:notion',
      'builtin:apple',
      'builtin:claude',
    ]);
    expect(systems).toEqual(repeated);
    expect(reports.schemaVersion).toBe(1);
    expect(reports.systems).toEqual(systems.map(({ manifest, contentHash, preview, validation }) => ({
      id: manifest.id,
      revision: manifest.revision,
      contentHash,
      preview,
      validation,
    })));

    for (const system of systems) {
      expect(system.contentHash).toMatch(/^[a-f0-9]{64}$/);
      expect(system.validation.errors).toBe(0);
      expect(system.validation.contrast.length).toBe(7);
      expect(system.validation.contrast.every(check => check.pass)).toBe(true);
      expect(system.preview.fonts.systemFallback).toBe(true);
      expect(system.manifest.files).toEqual(['DESIGN.md']);
    }
  });

  it('rejects a manifest revision that differs from the catalog contract', async () => {
    const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'artis-design-systems-'));
    const sourceDirectory = resolveBuiltInDesignSystemsDirectory();

    try {
      await cp(sourceDirectory, temporaryDirectory, { recursive: true });
      const manifestPath = path.join(temporaryDirectory, 'linear', 'manifest.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;

      manifest.revision = 2;
      await writeFile(manifestPath, `${JSON.stringify(manifest)}\n`, 'utf8');

      await expect(loadBuiltInDesignSystems(temporaryDirectory)).rejects.toBeInstanceOf(BuiltInDesignSystemCatalogError);
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  });
});
