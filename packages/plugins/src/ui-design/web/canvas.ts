import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import type { UIArtifactSummary, UIDraftPreviewResponse } from '../protocol.js';
import { UI_DESIGN_EXTENSION_KEY } from './ui-design-card.js';
import type { UIDesignCardDocumentState, createDesignCards } from './ui-design-card.js';
import type { UIDesignClient } from '../client.js';
import type { AnnotationHost } from './annotations.js';

interface CanvasHost extends AnnotationHost {
  selection(): string[];
  locked(): boolean;
  flush(): Promise<void>;
}

/** Create user interface design operations using the canvas capabilities provided by the host. */
export function createDesignCanvas(
  projectId: string,
  client: UIDesignClient,
  cards: ReturnType<typeof createDesignCards>,
  projectAssetURL: (project: string, reference: string) => string | undefined,
) {
  let host: CanvasHost | undefined;
  const { attachUIArtifactCard, attachUIImageArtifact, canReplaceUIArtifactCard, createUIDraftCardDocument, createUIDraftCardReference, createUIDraftCardSchema, createUIDesignCardTypes, getUIDraftCardWorkflowId, isUIDraftCardSchema, isUIDesignCardReference, isUIArtifactAttached, loadUIDesignCardDocuments, uiArtifactCacheKey, withUIArtifactAttachLock } = cards;
  const documents = new Map<string, UIDesignCardDocumentState>();
  const attaching = new Map<string, Promise<string>>();
  const published = new Set<string>();

  const hasUIArtifactAttached = async (artifact: UIArtifactSummary): Promise<boolean | undefined> => {
    const artis = host?.artis();

    if (!artis) {
      return undefined;
    }

    return isUIArtifactAttached(artis.element.getSchemas(), artifact);
  };
  const getAttachedUIArtifactRevision = async (artifactId: string): Promise<number | undefined> => {
    const artis = host?.artis();

    if (!artis) {
      return undefined;
    }
    for (const item of artis.element.getSchemas()) {
      const extension = item.extension?.[UI_DESIGN_EXTENSION_KEY];

      if (isUIDesignCardReference(extension) && !extension.draftWorkflowId && extension.artifactRef.id === artifactId) {
        return extension.artifactRef.revision;
      }
    }

    return undefined;
  };
  const syncUIDraftPreview = async (preview: UIDraftPreviewResponse): Promise<string | undefined> => {
    const artis = host?.artis();

    if (!artis || host?.locked() || published.has(preview.workflowId)) {
      return undefined;
    }
    const logicalViewport = preview.logicalViewport;
    const reference = createUIDraftCardReference(preview.workflowId, logicalViewport, preview.stateVersion);
    const key = uiArtifactCacheKey(projectId, reference.artifactRef);
    const items = artis.element.getSchemas();
    const draftItems = items.filter(isUIDraftCardSchema);
    const existing = draftItems.find(item => getUIDraftCardWorkflowId(item) === preview.workflowId);
    const revisingOnCanvas = preview.targetArtifact !== undefined && items.some(item => {
      const extension = item.extension?.[UI_DESIGN_EXTENSION_KEY];

      return !isUIDraftCardSchema(item) && isUIDesignCardReference(extension) &&
        extension.artifactRef.id === preview.targetArtifact!.id;
    });

    if (revisingOnCanvas) {
      if (existing?.id) {
        await artis.command.execute('item.delete', { itemIds: [existing.id] }).completion;
      }

      return undefined;
    }

    for (const stale of draftItems) {
      if (stale.id && getUIDraftCardWorkflowId(stale) !== preview.workflowId) {
        await artis.command.execute('item.delete', { itemIds: [stale.id] }).completion;
      }
    }

    if (existing?.id && existing.type === ArtisItemType.CARD) {
      const prior = existing.extension?.[UI_DESIGN_EXTENSION_KEY];

      if (isUIDesignCardReference(prior)) {
        const priorKey = uiArtifactCacheKey(projectId, prior.artifactRef);
        const state = documents.get(priorKey);

        if (state?.draft && state.draft.stateVersion >= preview.stateVersion) { return existing.id; }
        if (state?.draft && existing.property.width === logicalViewport.width && existing.property.height === logicalViewport.height &&
            artis.htmlCard.patch(existing.id, preview)) {
          state.draft = preview;

          return existing.id;
        }
        documents.delete(priorKey);
      }
    }
    const artifact = createUIDraftCardDocument(preview);

    documents.set(key, { artifact, draft: preview });
    if (existing?.id && existing.type === ArtisItemType.CARD) {
      if (isUIArtifactAttached([existing], reference.artifactRef) &&
        existing.property.width === logicalViewport.width && existing.property.height === logicalViewport.height) {
        return existing.id;
      }
      artis.command.execute('item.updateExtension', {
        itemId: existing.id,
        extension: { [UI_DESIGN_EXTENSION_KEY]: reference },
        mode: 'merge',
      });
      if (existing.property.width !== logicalViewport.width || existing.property.height !== logicalViewport.height) {
        await artis.command.execute('item.updateProperty', {
          itemId: existing.id,
          property: { width: logicalViewport.width, height: logicalViewport.height },
        }).completion;
      }

      return existing.id;
    }

    const rightmost = items.reduce((right, item) => {
      const itemPosition = 'position' in item.property ? item.property.position : undefined;
      const itemWidth = 'width' in item.property ? item.property.width : undefined;

      if (!itemPosition || typeof itemPosition[0] !== 'number' || typeof itemWidth !== 'number') {
        return right;
      }

      return Math.max(right, itemPosition[0] + itemWidth / 2);
    }, 0);
    const position: [number, number] = items.length === 0 ? [0, 0] : [rightmost + logicalViewport.width / 2 + 80, logicalViewport.height / 2];
    const schema = createUIDraftCardSchema(preview.workflowId, logicalViewport, position, `ui-draft-${preview.workflowId}`, preview.stateVersion);

    await artis.command.execute('item.create', { schemas: schema }).completion;
    artis.command.execute('viewport.fitToItems', { itemIds: [schema.id!] });
    if (artis.selection.getSelectedIds().length === 0) {
      artis.command.execute('selection.set', { newSelectedIds: [schema.id!] });
    }

    return schema.id;
  };
  const removeUIDraftCard = async (workflowId: string): Promise<void> => {
    const artis = host?.artis();

    if (!artis || host?.locked() || published.has(workflowId)) {
      return;
    }
    const ids = artis.element.getSchemas().filter(item => getUIDraftCardWorkflowId(item) === workflowId).flatMap(item => item.id ? [item.id] : []);

    if (ids.length > 0) {
      await artis.command.execute('item.delete', { itemIds: ids }).completion;
    }
  };
  const attachUIArtifact = async (
    artifact: UIArtifactSummary,
    logicalViewport: { width: number; height: number },
    draftWorkflowId?: string,
    selectAfter = false,
  ): Promise<string> => {
    const key = uiArtifactCacheKey(projectId, artifact);

    return withUIArtifactAttachLock(attaching, key, async () => {
      const artis = host?.artis();

      if (!artis) {
        throw new Error('Canvas is not ready for adding this UI artifact.');
      }

      const schemas = artis.element.getSchemas();
      const attachedItem = selectAfter
        ? schemas.find(candidate => candidate.id && isUIArtifactAttached([candidate], artifact))
        : undefined;

      if (attachedItem?.id) {
        artis.command.execute('selection.set', { newSelectedIds: [attachedItem.id] });

        return attachedItem.id;
      }
      const selectedTarget = (host?.selection() ?? [])
        .map(itemId => schemas.find(candidate => candidate.id === itemId))
        .find((candidate): candidate is ItemSchema => candidate !== undefined && canReplaceUIArtifactCard(candidate, artifact, draftWorkflowId));
      const replaceTarget = selectedTarget ??
        schemas.find(candidate => !isUIDraftCardSchema(candidate) && canReplaceUIArtifactCard(candidate, artifact, draftWorkflowId)) ??
        schemas.find(candidate => canReplaceUIArtifactCard(candidate, artifact, draftWorkflowId));
      const attachmentOptions = {
        artifact,
        logicalViewport,
        getItems: () => artis.element.getSchemas(),
        createItem: async (schema: ItemSchema) => {
          await artis.command.execute('item.create', { schemas: schema }).completion;
        },
        flush: () => host!.flush(),
        assertWritable: () => {
          if (host?.artis() !== artis || host?.locked()) {
            throw new Error('Canvas changed before the UI artifact could be added.');
          }
        },
        createId: () => `ui-artifact-${artifact.id}`,
      };
      const itemId = artifact.kind === 'image' ? await attachUIImageArtifact({
        ...attachmentOptions,
        loadImage: async () => {
          const image = await client.getUIArtifactImage(projectId, artifact);
          const uploaded = await client.uploadProjectBinaryAsset(projectId, new File([image], 'ui-artifact.png', { type: 'image/png' }));
          const url = projectAssetURL(projectId, uploaded.asset.path);

          if (!url) {
            throw new Error('UI artifact image asset path is invalid.');
          }

          return uploaded.asset.path;
        },
      }) : await attachUIArtifactCard({
        ...attachmentOptions,
        artifact,
        logicalViewport,
        getItems: () => artis.element.getSchemas(),
        loadDocument: async reference => {
          const document = await client.getUIArtifact(projectId, reference);

          if (!document) {
            throw new Error('UI artifact document service is unavailable.');
          }

          return document;
        },
        cacheDocument: document => {
          documents.set(uiArtifactCacheKey(projectId, document.artifactRef), { artifact: document });
        },
        targetItemId: replaceTarget?.id,
        targetDraftWorkflowId: draftWorkflowId,
        updateItem: async (targetId, reference, name) => {
          const current = artis.element.getSchemas().find(item => item.id === targetId);

          if (current?.name !== name) {
            await artis.command.execute('item.updateProperty', { itemId: targetId, property: { name } }).completion;
          }
          artis.command.execute('item.updateExtension', {
            itemId: targetId,
            extension: { [UI_DESIGN_EXTENSION_KEY]: reference, artisPublished: reference.artifactRef },
            mode: 'merge',
          });
        },
      });

      if (draftWorkflowId) {
        const strayDraftIds = artis.element.getSchemas()
          .filter(item => item.id !== itemId && getUIDraftCardWorkflowId(item) === draftWorkflowId)
          .flatMap(item => item.id ? [item.id] : []);

        if (strayDraftIds.length > 0) {
          await artis.command.execute('item.delete', { itemIds: strayDraftIds }).completion;
        }
        published.add(draftWorkflowId);
      }
      if (selectAfter || artis.selection.getSelectedIds().length === 0) {
        artis.command.execute('selection.set', { newSelectedIds: [itemId] });
      }

      return itemId;
    });
  };

  return {
    attachUIArtifact, hasUIArtifactAttached, getAttachedUIArtifactRevision, syncUIDraftPreview, removeUIDraftCard,
    connect(target: CanvasHost) {
      host = target;

      return {
        persistent: (item: ItemSchema) => !isUIDraftCardSchema(item),
        types: createUIDesignCardTypes(projectId, documents, target),
        async load(items: ItemSchema[], signal: AbortSignal) {
          const loaded = await loadUIDesignCardDocuments(projectId, items, (reference, cancel) => {
            const cached = documents.get(uiArtifactCacheKey(projectId, reference))?.artifact;

            return cached ? Promise.resolve(cached) : client.getUIArtifact(projectId, reference, cancel);
          }, signal);

          if (signal.aborted || host !== target) { return; }
          for (const [key, value] of loaded) { documents.set(key, value); }
        },
        dispose() {
          if (host !== target) { return; }
          host = undefined;
          documents.clear();
          attaching.clear();
          published.clear();
        },
      };
    },
  };
}
