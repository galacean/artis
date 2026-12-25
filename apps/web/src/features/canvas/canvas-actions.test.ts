// @vitest-environment jsdom
import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import type { CanvasAction } from '@galacean/artis-plugins/web';
import { UI_HTML_CARD_TYPE, UI_DESIGN_SYSTEM_CARD_TYPE, UI_DESIGN_EXTENSION_KEY } from '@galacean/artis-plugins/ui-design/web';
import { expect, it, vi } from 'vitest';
import { empty, enabledEntries, shipped } from '../../shared/plugins';
import type { WebPlugin } from '../../shared/plugins';
import { actionsFor } from './canvas-actions';

it('allows an action-only contribution on native images and scopes identities per plugin', () => {
  const action: CanvasAction = { id: 'save', label: 'Save', icon: 'download', placements: ['toolbar'], run: vi.fn() };
  const plugins: WebPlugin[] = shipped.slice(0, 2).map(({ manifest }) => ({
    manifest, canvasActions: item => item.type === ArtisItemType.SPRITE ? [action, action] : [],
  }));
  const image = { type: ArtisItemType.SPRITE } as ItemSchema;

  expect(actionsFor(plugins, image, 'toolbar').map(value => value.id)).toEqual(plugins.map(plugin => plugin.manifest.id + '/save'));
  expect(actionsFor(plugins, image, 'context-menu')).toEqual([]);
  expect(actionsFor(plugins, { type: ArtisItemType.TEXT } as ItemSchema, 'toolbar')).toEqual([]);
});

it('keeps exports on the selected deck independent of its viewer and removes them when disabled', () => {
  const deck: ItemSchema = { type: ArtisItemType.CARD, property: { cardType: 'artis.workspace', width: 600, height: 400, position: [0, 0] },
    extension: { artisWorkspace: { viewType: 'slides.deck' } } };

  expect(actionsFor(shipped, deck, 'context-menu').map(action => action.label)).toEqual(['PPTX', 'ZIP']);
  expect(actionsFor(enabledEntries(empty), deck, 'toolbar')).toEqual([]);
});

it('offers presentation and design system exports only on published UI cards', () => {
  const card = (kind: 'html' | 'design-system', draftWorkflowId?: string): ItemSchema => ({
    id: 'page', type: ArtisItemType.CARD,
    property: { cardType: kind === 'html' ? UI_HTML_CARD_TYPE : UI_DESIGN_SYSTEM_CARD_TYPE, width: 600, height: 400, position: [0, 0] },
    extension: { [UI_DESIGN_EXTENSION_KEY]: { schemaVersion: 1, kind, draftWorkflowId, logicalViewport: { width: 600, height: 400 },
      artifactRef: { id: 'page', revision: 1, contentHash: 'a'.repeat(64) } } },
  });

  expect(actionsFor(shipped, card('html', 'run'), 'toolbar')).toEqual([]);
  expect(actionsFor(shipped, card('html'), 'toolbar').map(value => value.id)).toEqual(['ui-design/present']);
  expect(actionsFor(shipped, card('design-system'), 'context-menu').map(value => value.label)).toEqual(['Markdown', 'ZIP']);
});
