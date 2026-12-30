import { describe, expect, it } from 'vitest';
import {
  createHomeItems,
  getEffectContentPositionOffset,
  getEffectContentFitScale,
  getThemeEffects,
} from './home-canvas-scene';
import type { HomeCanvasMessages } from './home-canvas-scene';

const messages: HomeCanvasMessages = {
  homeCanvasKicker: 'CANVAS x AGENT / INTERACTIVE',
  homeHeroCanvasHeadline: 'Headline',
  homeHeroCanvasDescription: 'Description',
  homeAgentCanvasEditedHeadline: 'Edited headline',
  homeAgentCanvasEditedDescription: 'Edited description',
  homeCanvasAriaLabel: 'Canvas',
  homeCanvasStatusLoading: 'Loading',
  homeCanvasStatusError: 'Error',
  homeLiveStageLabel: 'Interactive canvas',
  homeLiveStageInstruction: 'Drag to arrange',
  homeCanvasReset: 'Reset',
  homeAgentChatAriaLabel: 'Canvas and agent conversation',
  homeAgentChatTitle: 'Creative collaboration',
  homeAgentChatStart: 'Start conversation',
  homeAgentChatStatusIdle: 'Ready to begin',
  homeAgentChatStatusUnderstanding: 'Reading the canvas',
  homeAgentChatStatusSuggesting: 'Preparing a suggestion',
  homeAgentChatStatusApplying: 'Applying suggestion',
  homeAgentChatStatusApplied: 'Suggestion applied',
  homeAgentChatUserRole: 'You',
  homeAgentChatUserTitleRequest: 'Make the headline green and move it right.',
  homeAgentChatAgentTitleSuggestion: 'I will leave other elements untouched.',
  homeAgentChatUserTitleApproval: 'Sounds good.',
  homeAgentChatUserDescriptionRequest: 'Shorten the description.',
  homeAgentChatAgentDescriptionSuggestion: 'I will update only the description.',
  homeAgentChatUserDescriptionApproval: 'Go ahead.',
  homeAgentChatUserArtworkRequest: 'Replace the artwork.',
  homeAgentChatAgentArtworkSuggestion: 'I will swap it without moving it.',
  homeAgentChatUserArtworkApproval: 'Replace it.',
  homeAgentChatUserArtworkTransformRequest: 'Move and rotate the artwork.',
  homeAgentChatAgentArtworkTransformSuggestion: 'I will move, then rotate it.',
  homeAgentChatUserArtworkTransformApproval: 'Apply that.',
  homeAgentChatAgentApplied: 'Done.',
  homeAgentChatDisclaimer: 'Animated collaboration demo',
  homeAgentTry: 'Try with my agent',
};

describe('getEffectContentFitScale', () => {
  it('contains portrait effects in a landscape canvas without changing their aspect ratio', () => {
    expect(getEffectContentFitScale([750, 1624], [871, 400])).toBeCloseTo(0.2121, 3);
  });

  it('shrinks landscape effects when the canvas is wider than their aspect ratio', () => {
    expect(getEffectContentFitScale([1920, 1080], [871, 400])).toBeCloseTo(0.8164, 3);
  });

  it('uses a neutral scale when a dimension is invalid', () => {
    expect(getEffectContentFitScale([0, 1080], [871, 400])).toBe(1);
  });

  it('converts configured desktop positions into canvas pixels', () => {
    const activeEffect = getThemeEffects('light')[0];
    const items = createHomeItems('light', messages, activeEffect, [1280, 520]);

    expect(items[0].id).toBe(activeEffect.id);
    expect(items.find(item => item.id === 'canvas-title')).toMatchObject({
      property: {
        color: [74, 82, 77, 1],
        position: [390.4, 252.2],
        width: 665.6,
        fontWeight: 'bold',
        fontFamily: 'Manrope',
      },
    });
    expect(items.find(item => item.id === 'canvas-title')?.property).not.toHaveProperty('height');
    expect(items.find(item => item.id === 'canvas-image')).toMatchObject({
      property: { position: [1107.2, 416], scale: [0.37, 0.37], sizeMode: 'auto' },
    });
    expect(items.find(item => item.id === 'canvas-image')?.property).not.toHaveProperty('width');
    expect(items.find(item => item.id === 'canvas-image')?.property).not.toHaveProperty('height');
    expect(items.find(item => item.id === activeEffect.id)).toMatchObject({
      property: { position: [640, 260], width: 1280, height: 520 },
    });
    expect(items.find(item => item.id === 'canvas-kicker')).toMatchObject({
      property: {
        color: [26, 135, 99, 1],
        fontFamily: 'monospace',
        letterSpacing: 1,
      },
    });
    expect(items.find(item => item.id === 'canvas-note')).toMatchObject({
      property: { color: [0, 0, 0, 0.5], fontFamily: 'Noto Sans SC', letterSpacing: 0.25 },
    });
  });

  it('resolves text fill, family, and weight from the active theme', () => {
    const activeEffect = getThemeEffects('dark')[0];
    const items = createHomeItems('dark', messages, activeEffect, [1280, 520]);
    const title = items.find(item => item.id === 'canvas-title');

    expect(title).toMatchObject({
      property: { color: [224, 228, 226, 1], fontWeight: 'bold', fontFamily: 'Manrope' },
    });
    expect(title?.property).not.toHaveProperty('outlineColor');
    expect(title?.property).not.toHaveProperty('outlineEnabled');
    expect(items.find(item => item.id === 'canvas-note')).toMatchObject({
      property: { color: [255, 255, 255, 0.5] },
    });
  });
});

it('leaves the effect name to the SDK so the gizmo can select the whole effect', () => {
  const activeEffect = getThemeEffects('light')[0];
  const items = createHomeItems('light', messages, activeEffect, [1280, 520]);

  expect(items.find(item => item.id === activeEffect.id)).not.toHaveProperty('name');
});

it('creates the home image with intrinsic sizing and uniform scale', () => {
  const activeEffect = getThemeEffects('light')[0];
  const items = createHomeItems('light', messages, activeEffect, [1280, 520]);
  const image = items.find(item => item.id === 'canvas-image');

  expect(image).toMatchObject({
    property: { position: [1107.2, 416], scale: [0.37, 0.37], sizeMode: 'auto' },
  });
  expect(image?.property).not.toHaveProperty('width');
  expect(image?.property).not.toHaveProperty('height');
});

describe('getEffectContentPositionOffset', () => {
  it('keeps centered content at the canvas center', () => {
    expect(getEffectContentPositionOffset([0.5, 0.5], [1280, 520])).toEqual([0, 0]);
  });

  it('converts normalized content positions into canvas pixel offsets', () => {
    expect(getEffectContentPositionOffset([0.75, 0.25], [1280, 520])).toEqual([320, -130]);
  });
});
