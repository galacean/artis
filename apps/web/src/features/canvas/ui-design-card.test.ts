import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import type { UIArtifactDocumentResponse } from '@galacean/artis-plugins/ui-design/protocol';
import { describe, expect, it, vi } from 'vitest';
import {
  UI_DESIGN_EXTENSION_KEY,
  UI_DESIGN_SYSTEM_CARD_TYPE,
  UI_HTML_CARD_TYPE,
} from '@galacean/artis-plugins/ui-design/web';
import type { UIDesignCardReference } from '@galacean/artis-plugins/ui-design/web';
import { cards } from './ui-design-card';
import { AnnotationSurfaceRegistry } from '../annotations/surface';

const {
  attachUIArtifactCard,
  attachUIImageArtifact,
  canReplaceUIArtifactCard,
  collectUIDesignCardReferences,
  createUIDraftCardDocument,
  createUIDraftCardReference,
  createUIDraftCardSchema,
  createUIArtifactCardDocument,
  createUIDesignCardSchema,
  createUIDesignCardTypes,
  isUIArtifactAttached,
    isUIDraftCardSchema,
  isUIDesignCardSchema,
  isUIDesignCardReference,
  loadUIDesignCardDocuments,
  uiArtifactCacheKey,
  withUIArtifactAttachLock,
} = cards!;

const surfaces = new AnnotationSurfaceRegistry();
const host = {
  artis: () => undefined,
  annotations: (id: string) => surfaces.forItem(id, 'Annotate'),
};

const reference = {
  id: 'artifact-a',
  revision: 2,
  contentHash: 'a'.repeat(64),
};

const cardReference = {
  schemaVersion: 1,
  artifactRef: reference,
  kind: 'html' as const,
  logicalViewport: { width: 1280, height: 800 },
  title: 'Prototype',
};

const cardItem: ItemSchema = {
  type: ArtisItemType.CARD,
  property: { cardType: UI_HTML_CARD_TYPE, width: 1280, height: 800, position: [0, 0] },
  extension: {
    [UI_DESIGN_EXTENSION_KEY]: cardReference,
  },
};

const htmlArtifact: UIArtifactDocumentResponse['artifact'] = {
  artifactRef: reference,
  kind: 'html',
  renderer: 'html',
  title: 'Prototype',
  entry: 'index.html',
  files: {
    'index.html': '<!doctype html><html><head><meta http-equiv="refresh" content="0;url=https://example.com"><base href="https://example.com/"></head><body><script>document.body.dataset.ready = "yes"</script></body></html>',
    'app.js': 'window.localOnly = true;',
  },
};

describe('UI design artifact canvas cards', () => {
  it('attaches an image as a reference-backed sprite and reuses it after a failed save', async () => {
    const artifact = { ...reference, kind: 'image' as const, renderer: 'image' as const, title: 'Welcome' };
    const items: ItemSchema[] = [];
    const loadImage = vi.fn(async () => 'artis-resource:7d57511abed451cbb0dc5dc9c2e90ee34661bea45de46fdc402b08d5e7722909.png');
    const createItem = vi.fn(async (schema: ItemSchema) => { items.push(schema); });
    const options = {
      artifact, logicalViewport: { width: 390, height: 844 },
      getItems: () => items, loadImage, createItem,
      flush: vi.fn().mockRejectedValueOnce(new Error('save failed')).mockResolvedValue(undefined),
      assertWritable: vi.fn(), createId: () => 'welcome-image',
    };

    await expect(attachUIImageArtifact(options)).rejects.toThrow('save failed');
    expect(items[0]).toMatchObject({
      type: ArtisItemType.SPRITE, name: 'Welcome',
      property: { image: 'artis-resource:7d57511abed451cbb0dc5dc9c2e90ee34661bea45de46fdc402b08d5e7722909.png', sizeMode: 'auto' },
      extension: { [UI_DESIGN_EXTENSION_KEY]: { artifactRef: reference, kind: 'image' } },
    });
    expect(items[0].property).not.toHaveProperty('width');
    expect(items[0].property).not.toHaveProperty('height');
    expect(isUIArtifactAttached(items, artifact)).toBe(true);
    expect(isUIArtifactAttached(items, { ...artifact, revision: 3 })).toBe(false);
    expect(isUIArtifactAttached(items, { ...artifact, contentHash: 'b'.repeat(64) })).toBe(false);
    expect(isUIDesignCardSchema(items[0])).toBe(false);
    await expect(attachUIImageArtifact(options)).resolves.toBe('welcome-image');
    expect(createItem).toHaveBeenCalledTimes(1);
    expect(loadImage).toHaveBeenCalledTimes(1);
  });

  it('does not create an image when media loading fails or the canvas becomes read-only', async () => {
    const createItem = vi.fn();
    const assertWritable = vi.fn();
    const options = {
      artifact: { ...reference, kind: 'image' as const, renderer: 'image' as const, title: 'Welcome' },
      logicalViewport: { width: 390, height: 844 }, getItems: () => [], createItem,
      loadImage: vi.fn(async () => { throw new Error('media failed'); }),
      flush: vi.fn(), assertWritable, createId: () => 'welcome-image',
    };

    await expect(attachUIImageArtifact(options)).rejects.toThrow('media failed');
    assertWritable.mockImplementationOnce(() => { throw new Error('read-only'); });
    await expect(attachUIImageArtifact(options)).rejects.toThrow('read-only');
    expect(createItem).not.toHaveBeenCalled();
  });

  it('keeps the brush loading shell around streamed HTML until the final artifact replaces it', () => {
    const preview = {
      protocolVersion: 1 as const, workflowId: 'ui-1', status: 'running' as const,
      stateVersion: 0, draftCursor: -1, logicalViewport: { width: 390, height: 844 }, content: '',
    };
    const document = createUIDraftCardDocument(preview);

    expect(document.files['index.html']).toContain('hm-patch-brush-cursor');
    expect(document.files['index.html']).toContain('data-agent-empty-html="true"');
    const card = createUIArtifactCardDocument(document);

    expect(card.content).toMatchObject({ sandbox: 'allow-scripts' });
    expect(JSON.stringify(card.content)).toContain("connect-src 'none'");
    const streamed = createUIDraftCardDocument({ ...preview, stateVersion: 2, draftCursor: 0, content: '<main>Ready</main>' }).files['index.html'];

    expect(streamed).toContain('hm-patch-brush-cursor');
    expect(streamed).toContain('<main>Ready</main>');
    expect(streamed).not.toContain('<section class="hm-generator-loading-card"');
    const paused = createUIDraftCardDocument({ ...preview, status: 'paused', draftCursor: 0, content: '<main>Ready</main>' }).files['index.html'];

    expect(paused).toContain('<main>Ready</main>');
    expect(paused).not.toContain('hm-patch-brush-cursor');
  });

  it('enables double-click interaction for HTML prototypes without enabling design-system editing', () => {
    const types = createUIDesignCardTypes('project-a', new Map(), host);

    expect(types.find(type => type.type === UI_HTML_CARD_TYPE)?.editable).toBe(true);
    expect(types.find(type => type.type === UI_HTML_CARD_TYPE)?.focusMode).toBe('fit');
    expect(types.find(type => type.type === UI_DESIGN_SYSTEM_CARD_TYPE)?.editable).toBe(false);
  });

  it('validates and deduplicates references persisted in card extensions', () => {
    expect(isUIDesignCardReference(cardReference)).toBe(true);
    expect(cardItem.property).not.toHaveProperty('html');
    expect(collectUIDesignCardReferences([cardItem, cardItem])).toEqual([reference]);
  });

  it('restores attached state only for a matching UI artifact revision and hash', () => {
    expect(isUIArtifactAttached([cardItem], reference)).toBe(true);
    expect(isUIArtifactAttached([cardItem], { ...reference, revision: 3 })).toBe(false);
    expect(isUIArtifactAttached([cardItem], { ...reference, contentHash: 'b'.repeat(64) })).toBe(false);
    expect(isUIArtifactAttached([{
      ...cardItem,
      property: { ...cardItem.property, cardType: 'other.card' },
    }], reference)).toBe(false);
    expect(isUIArtifactAttached([{
      ...cardItem,
      extension: { [UI_DESIGN_EXTENSION_KEY]: { ...cardReference, schemaVersion: 2 } },
    }], reference)).toBe(false);
  });

  it('identifies only registered UI artifact Card schemas for Canvas export gating', () => {
    expect(isUIDesignCardSchema(cardItem)).toBe(true);
    expect(isUIDesignCardSchema({ ...cardItem, property: { ...cardItem.property, cardType: 'other.card' } })).toBe(false);
    expect(isUIDesignCardSchema({ ...cardItem, extension: undefined })).toBe(false);
  });

  it('coalesces concurrent attaches and releases the lock after success or failure', async () => {
    const inFlight = new Map<string, Promise<string>>();
    let resolveAttach: (id: string) => void = () => undefined;
    const attach = vi.fn(() => new Promise<string>(resolve => { resolveAttach = resolve; }));
    const first = withUIArtifactAttachLock(inFlight, 'artifact-a', attach);
    const second = withUIArtifactAttachLock(inFlight, 'artifact-a', attach);

    expect(attach).toHaveBeenCalledTimes(0);
    await Promise.resolve();
    expect(attach).toHaveBeenCalledTimes(1);
    resolveAttach('card-a');
    await expect(Promise.all([first, second])).resolves.toEqual(['card-a', 'card-a']);
    expect(inFlight.size).toBe(0);

    await expect(withUIArtifactAttachLock(inFlight, 'artifact-a', async () => {
      throw new Error('save failed');
    })).rejects.toThrow('save failed');
    expect(inFlight.size).toBe(0);
    await expect(withUIArtifactAttachLock(inFlight, 'artifact-a', async () => 'card-b')).resolves.toBe('card-b');
  });

  it('reuses a created card when saving fails and the user retries the attach', async () => {
    const items: ItemSchema[] = [];
    const loadDocument = vi.fn(async () => htmlArtifact);
    const createItem = vi.fn(async (schema: ItemSchema) => {
      items.push(schema);
    });
    const flush = vi.fn()
      .mockRejectedValueOnce(new Error('save failed'))
      .mockResolvedValue(undefined);
    const options = {
      artifact: {
        id: reference.id,
        revision: reference.revision,
        contentHash: reference.contentHash,
        kind: 'html' as const,
        renderer: 'html' as const,
        title: 'Prototype',
      },
      logicalViewport: { width: 1280, height: 800 },
      getItems: () => items,
      loadDocument,
      cacheDocument: vi.fn(),
      createItem,
      updateItem: vi.fn(),
      flush,
      assertWritable: vi.fn(),
      createId: () => 'ui-artifact-card-retry',
    };

    await expect(attachUIArtifactCard(options)).rejects.toThrow('save failed');
    await expect(attachUIArtifactCard(options)).resolves.toBe('ui-artifact-card-retry');
    expect(createItem).toHaveBeenCalledTimes(1);
    expect(loadDocument).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it.each(['Prototype', 'Custom page name'])('updates a revision while preserving a custom name: %s', async name => {
    const items: ItemSchema[] = [{ ...cardItem, id: 'selected-card', name }];
    const updateItem = vi.fn(async (itemId: string, nextReference: UIDesignCardReference, nextName: string) => {
      items[0] = {
        ...items[0],
        name: nextName,
        extension: { [UI_DESIGN_EXTENSION_KEY]: nextReference },
      };
    });
    const nextArtifact = {
      id: reference.id,
      revision: 3,
      contentHash: 'b'.repeat(64),
      kind: 'html' as const,
      renderer: 'html' as const,
      title: 'Prototype v3',
    };
    const createItem = vi.fn(async () => undefined);

    expect(canReplaceUIArtifactCard(items[0], nextArtifact)).toBe(true);
    await expect(attachUIArtifactCard({
      artifact: nextArtifact,
      logicalViewport: { width: 1280, height: 800 },
      getItems: () => items,
      loadDocument: async () => ({
        ...htmlArtifact,
        artifactRef: nextArtifact,
        title: nextArtifact.title,
      }),
      cacheDocument: vi.fn(),
      createItem,
      targetItemId: 'selected-card',
      updateItem,
      flush: vi.fn(async () => undefined),
      assertWritable: vi.fn(),
      createId: () => 'unused-card',
    })).resolves.toBe('selected-card');
    expect(updateItem).toHaveBeenCalledWith('selected-card', expect.objectContaining({
      artifactRef: {
        id: reference.id,
        revision: 3,
        contentHash: 'b'.repeat(64),
      },
    }), name === 'Prototype' ? 'Prototype v3' : name);
    expect(createItem).not.toHaveBeenCalled();
    expect(isUIArtifactAttached(items, nextArtifact)).toBe(true);
    expect(items[0].name).toBe(name === 'Prototype' ? 'Prototype v3' : name);
  });

  it.each(['原型草稿', '自定义欢迎页'])('promotes the draft and updates only the system name: %s', async name => {
    const draftSchema = createUIDraftCardSchema('workflow-a', { width: 1280, height: 800 }, [0, 0], 'draft-card-a', 4);

    draftSchema.name = name;
    const items: ItemSchema[] = [draftSchema];
    const finalArtifact = {
      id: 'artifact-final',
      revision: 1,
      contentHash: 'c'.repeat(64),
      kind: 'html' as const,
      renderer: 'html' as const,
      title: 'Artis 欢迎页',
    };
    const updateItem = vi.fn(async (itemId: string, nextReference: UIDesignCardReference, nextName: string) => {
      items[0] = { ...items[0], name: nextName, extension: { [UI_DESIGN_EXTENSION_KEY]: nextReference } };
    });
    const createItem = vi.fn(async () => undefined);

    await expect(attachUIArtifactCard({
      artifact: finalArtifact,
      logicalViewport: { width: 1280, height: 800 },
      getItems: () => items,
      loadDocument: async () => ({ ...htmlArtifact, artifactRef: finalArtifact, title: finalArtifact.title }),
      cacheDocument: vi.fn(),
      createItem,
      targetItemId: draftSchema.id,
      targetDraftWorkflowId: 'workflow-a',
      updateItem,
      flush: vi.fn(async () => undefined),
      assertWritable: vi.fn(),
      createId: () => 'unused-final-card',
    })).resolves.toBe('draft-card-a');

    expect(updateItem).toHaveBeenCalledTimes(1);
    expect(items[0].name).toBe(name === '原型草稿' ? 'Artis 欢迎页' : name);
    expect(createItem).not.toHaveBeenCalled();
    expect(isUIArtifactAttached(items, finalArtifact)).toBe(true);
    expect(collectUIDesignCardReferences(items)).toEqual([{
      id: finalArtifact.id,
      revision: finalArtifact.revision,
      contentHash: finalArtifact.contentHash,
    }]);
  });

  it('preloads referenced revisions and reports per-artifact read failures', async () => {
    const broken = { ...reference, id: 'artifact-b' };
    const items = [
      cardItem,
      {
        ...cardItem,
        extension: { [UI_DESIGN_EXTENSION_KEY]: { ...cardReference, artifactRef: broken } },
      },
    ];
    const documents = await loadUIDesignCardDocuments(
      'project-a',
      items,
      async requested => {
        if (requested.id === 'artifact-b') {
          throw new Error('Artifact is unavailable.');
        }

        return htmlArtifact;
      },
      new AbortController().signal,
    );

    expect(documents.get(uiArtifactCacheKey('project-a', reference))?.artifact).toEqual(htmlArtifact);
    expect(documents.get(uiArtifactCacheKey('project-a', broken))?.error).toBe('Artifact is unavailable.');
  });

  it('uses a sandboxed document with a restrictive CSP and no stored HTML in the card', () => {
    const document = createUIArtifactCardDocument(htmlArtifact);

    expect(document.content.kind).toBe('document');
    if (document.content.kind !== 'document') {
      return;
    }
    expect(document.content.sandbox).toBe('allow-scripts');
    expect(document.content.allowAnchorNavigation).toBe(false);
    expect(document.content.files['index.html']).toContain("connect-src 'none'");
    expect(document.content.files['index.html']).toContain("style-src 'unsafe-inline' data: blob:");
    expect(document.content.files['index.html']).not.toContain('navigate-to');
    expect(document.content.files['index.html']).not.toContain('<base');
    expect(document.content.files['index.html']).not.toContain('http-equiv="refresh"');
    expect(document.content.files['index.html']).toContain('document.body.dataset.ready');
  });

  it('resolves local project image URLs through the project asset API allowed by the CSP', () => {
    const imageHash = 'a'.repeat(64);
    const videoHash = 'b'.repeat(64);
    const source = `<html><head></head><body><img src="artis-resource:${imageHash}.png"><video src="artis-resource:${videoHash}.mp4"></video><img src="https://external.example/image.png"></body></html>`;
    const document = createUIArtifactCardDocument({ ...htmlArtifact, files: { 'index.html': source } }, 'project-a');

    expect(document.content.kind).toBe('document');
    if (document.content.kind !== 'document') {
      return;
    }
    const html = document.content.files['index.html'];
    const imageURL = html.match(/<img src="([^"]+)"/)![1];

    expect(imageURL).toContain(`/v1/projects/project-a/resources/${imageHash}`);
    expect(html).toContain(`/v1/projects/project-a/resources/${videoHash}`);
    expect(html).toContain(`media-src data: blob: ${new URL(imageURL).origin}`);
    expect(html).toContain(`img-src data: blob: ${new URL(imageURL).origin}`);
    expect(html).not.toContain('img-src data: blob: https://external.example');
  });

  it('renders design-system Markdown as escaped content without enabling scripts', () => {
    const document = createUIArtifactCardDocument({
      artifactRef: reference,
      kind: 'design-system',
      renderer: 'design-system',
      title: 'Rules',
      files: { 'DESIGN.md': '<script>alert(1)</script>' },
    });

    expect(document.content.kind).toBe('document');
    if (document.content.kind !== 'document') {
      return;
    }
    expect(document.content.sandbox).toBe('');
    expect(document.content.files['index.html']).toContain('&lt;script&gt;');
    expect(document.content.files['index.html']).not.toContain('<script>');
  });

  it('registers reference-backed HTML and design-system card types', () => {
    const types = createUIDesignCardTypes('project-a', new Map(), host);

    expect(types.map(config => config.type)).toEqual([UI_HTML_CARD_TYPE, UI_DESIGN_SYSTEM_CARD_TYPE]);
    expect(types.every(config => config.autoScale === false && config.autoHeight === false)).toBe(true);
  });

  it('creates a reference-only Canvas card using the requested viewport and position', () => {
    const schema = createUIDesignCardSchema({
      id: reference.id,
      revision: reference.revision,
      contentHash: reference.contentHash,
      kind: 'html',
      renderer: 'html',
      title: 'Prototype',
    }, { width: 390, height: 844 }, [1480, 80], 'ui-artifact-card-1');

    expect(schema).toMatchObject({
      type: ArtisItemType.CARD,
      id: 'ui-artifact-card-1',
      property: { cardType: UI_HTML_CARD_TYPE, width: 390, height: 844, position: [1480, 80] },
      extension: {
        [UI_DESIGN_EXTENSION_KEY]: {
          artifactRef: reference,
          kind: 'html',
          logicalViewport: { width: 390, height: 844 },
        },
      },
    });
    expect(schema.property).not.toHaveProperty('html');
  });

  it('rejects visual artifacts that do not have a reference-backed HTML card renderer', () => {
    expect(() => createUIDesignCardSchema({
      id: reference.id,
      revision: reference.revision,
      contentHash: reference.contentHash,
      kind: 'image',
      renderer: 'image',
      title: 'Visual',
    }, { width: 1280, height: 800 }, [0, 0], 'ui-artifact-card-2')).toThrow(/not supported/);
  });
});

  it('creates selectable transient HTML cards without treating them as persisted artifacts', () => {
    const schema = createUIDraftCardSchema('workflow-a', { width: 1280, height: 800 }, [10, 20], 'draft-card-a');
    const extension = schema.extension?.[UI_DESIGN_EXTENSION_KEY];

    expect(schema.type).toBe(ArtisItemType.CARD);
    expect((schema.property as { cardType?: string }).cardType).toBe(UI_HTML_CARD_TYPE);
    expect(isUIDraftCardSchema(schema)).toBe(true);
    expect(createUIDraftCardReference('workflow-a', { width: 1280, height: 800 })).toEqual(extension);
    expect(collectUIDesignCardReferences([schema])).toEqual([]);
    expect(canReplaceUIArtifactCard(schema, { ...htmlArtifact.artifactRef, kind: 'html', renderer: 'html', title: 'Prototype' }, 'workflow-a')).toBe(true);
    expect(canReplaceUIArtifactCard(schema, { ...htmlArtifact.artifactRef, kind: 'html', renderer: 'html', title: 'Prototype' }, 'workflow-b')).toBe(false);
  });
