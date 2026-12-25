import { describe, expect, it } from 'vitest';

import {
  createAgentExtension,
  toAgentArtifactPhase,
  toUiAgentCardPhase,
  UI_GENERATOR_ARTIFACT_EXTENSION_KEY,
} from './agent-protocol';

describe('agent protocol', () => {
  it('stores structured patch content only on uiGeneratorArtifact with protocol phases', () => {
    const extension = createAgentExtension({
      artifactType: 'html',
      id: 'html-card',
      metadata: {
        height: 520,
        layout: {
          footer: 'global-footer',
          header: 'global-header',
          shell: 'prototype-shell',
          sharedRegions: ['global-header', 'global-footer'],
        },
        width: 760,
      },
      pageId: 'home',
      patchContent: {
        artifactType: 'html',
        kind: 'html-stream-chunk',
        pageId: 'home',
        revision: 1,
        htmlChunk: '<main id="hm-page">Home</main>',
      },
      phase: 'patching',
      requirementId: 'REQ_1',
    });

    expect(extension).not.toHaveProperty('patchContent');
    expect(extension).not.toHaveProperty('patchContentText');
    expect(extension[UI_GENERATOR_ARTIFACT_EXTENSION_KEY]).toMatchObject({
      artifactType: 'html',
      metadata: {
        layout: {
          header: 'global-header',
          sharedRegions: ['global-header', 'global-footer'],
        },
      },
      pageId: 'home',
      phase: 'patch',
      requirementId: 'REQ_1',
    });
    expect(extension[UI_GENERATOR_ARTIFACT_EXTENSION_KEY].patchContent).toMatchObject({
      kind: 'html-stream-chunk',
      pageId: 'home',
      revision: 1,
    });
  });

  it('maps protocol patch phases to card visual phases', () => {
    expect(toAgentArtifactPhase('patching')).toBe('patch');
    expect(toAgentArtifactPhase('patch')).toBe('patch');
    expect(toUiAgentCardPhase('patch')).toBe('patching');
    expect(toUiAgentCardPhase('final')).toBe('final');
  });
});
