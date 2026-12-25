import { describe, expect, it } from 'vitest';
import {
  homeCanvasDialogueActions,
  homeCanvasDialogueSteps,
  parseHomeCanvasDialogueSteps,
} from './home-canvas-dialogue';

describe('home canvas dialogue configuration', () => {
  it('describes the localized message order, pauses, and canvas actions', () => {
    expect(homeCanvasDialogueSteps.map(step => step.messageKey)).toEqual([
      'homeAgentChatUserTitleRequest',
      'homeAgentChatAgentTitleSuggestion',
      'homeAgentChatUserTitleApproval',
      'homeAgentChatUserDescriptionRequest',
      'homeAgentChatAgentDescriptionSuggestion',
      'homeAgentChatUserDescriptionApproval',
      'homeAgentChatUserArtworkRequest',
      'homeAgentChatAgentArtworkSuggestion',
      'homeAgentChatUserArtworkApproval',
      'homeAgentChatUserArtworkTransformRequest',
      'homeAgentChatAgentArtworkTransformSuggestion',
      'homeAgentChatUserArtworkTransformApproval',
      'homeAgentChatAgentApplied',
    ]);
    expect(homeCanvasDialogueSteps.filter(step => step.action).map(step => step.action)).toEqual([
      'title',
      'description',
      'artwork',
      'artwork-transform',
    ]);
    expect(homeCanvasDialogueSteps.filter(step => step.waitAfterMs > 0)).toHaveLength(8);
    expect(homeCanvasDialogueSteps.filter(step => step.presentation === 'suggestion')).toHaveLength(4);
    expect(homeCanvasDialogueSteps.filter(step => step.typing)).toHaveLength(4);
    expect(homeCanvasDialogueSteps.at(-1)).toMatchObject({ status: 'applied', waitAfterMs: 0 });
    expect(homeCanvasDialogueActions.title).toMatchObject({
      type: 'text',
      itemId: 'canvas-title',
      textKey: 'homeAgentCanvasEditedHeadline',
      durationMs: 720,
    });
    expect(homeCanvasDialogueActions.artwork).toMatchObject({
      type: 'replace-image',
      itemId: 'canvas-image',
      url: expect.stringMatching(/^https:\/\//),
    });
    expect(homeCanvasDialogueActions['artwork-transform']).toMatchObject({
      type: 'transform-image',
      itemId: 'canvas-image',
      rotationDegrees: 45,
      rotationDelayMs: 280,
    });
    expect(
      homeCanvasDialogueActions.title.type === 'text' && homeCanvasDialogueActions.title.durationMs,
    ).toBeGreaterThan(0);
    const transformAction = homeCanvasDialogueActions['artwork-transform'];

    if (transformAction.type === 'transform-image') {
      expect(transformAction.durationMs).toBeGreaterThan(0);
    }
  });

  it('rejects unknown message keys, actions, and invalid delays', () => {
    const validStep = {
      messageKey: 'homeAgentChatUserTitleRequest',
      speaker: 'user',
      presentation: 'message',
      status: 'understanding',
      waitAfterMs: 900,
    };

    expect(() => parseHomeCanvasDialogueSteps([{ ...validStep, messageKey: 'homeAgentChatMissing' }])).toThrow(
      /message key/,
    );
    expect(() => parseHomeCanvasDialogueSteps([{ ...validStep, action: 'unknown' }])).toThrow(/action/);
    expect(() => parseHomeCanvasDialogueSteps([{ ...validStep, waitAfterMs: -1 }])).toThrow(/wait/);
  });
});
