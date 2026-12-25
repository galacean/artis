import type { CardTypeConfig } from '@galacean/artis';

const DEDICATED_DEMO_CARD_TYPES = new Set([
  'prototype',
  'preview',
  'previewReadonly',
  'previewEditable',
  'flowCardHeightOffScaleOn',
  'flowCardHeightOffScaleOff',
  'flowCardHeightOnScaleOn',
  'flowCardHeightOnScaleOff',
  'markdown',
  'agent.ui.card-design-system',
  'agent.ui.card-html',
]);

export function getGenericCreateCardTypes<T extends Pick<CardTypeConfig, 'type'>> (cardTypes: T[]): T[] {
  return cardTypes.filter(cardType => !DEDICATED_DEMO_CARD_TYPES.has(cardType.type));
}
