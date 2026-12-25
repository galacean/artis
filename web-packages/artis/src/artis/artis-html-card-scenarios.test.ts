import { describe, expect, it } from 'vitest';
import { ArtisItemType } from '@galacean/artis';
import { HTML_CARD_SCENARIO_GROUPS } from './artis-html-card-scenarios';

describe('HTML_CARD_SCENARIO_GROUPS', () => {
  it('覆盖六组 HTML Card 场景', () => {
    expect(HTML_CARD_SCENARIO_GROUPS.map(group => [group.key, group.scenarios.length])).toEqual([
      ['authoring', 1],
      ['regression', 1],
      ['preview', 5],
      ['flow-card', 4],
      ['prototype', 2],
      ['markdown', 6],
    ]);
  });

  it('提供 Tailwind-first 元素编辑验证样本', () => {
    const scenario = HTML_CARD_SCENARIO_GROUPS
      .find(group => group.key === 'authoring')
      ?.scenarios.find(item => item.key === 'tailwind-authoring');
    const schema = scenario?.createSchema();

    expect(schema?.property).toMatchObject({
      cardType: 'tailwindAuthoringDemo',
      width: 1200,
      height: 760,
    });
    expect(schema?.extension).toMatchObject({ authoringFixture: 'tailwind-v3' });
    expect(scenario?.fitViewport).toBe(true);
  });

  it('提供 autoHeight 反馈回归样本', () => {
    const scenario = HTML_CARD_SCENARIO_GROUPS
      .find(group => group.key === 'regression')
      ?.scenarios.find(item => item.key === 'auto-height-feedback');
    const schema = scenario?.createSchema();

    expect(schema?.property).toMatchObject({
      cardType: 'autoHeightFeedbackRepro',
      width: 1440,
      height: 900,
    });
    expect(schema?.extension).toMatchObject({
      regressionFixture: 'design_1790041773578',
    });
    expect(scenario?.fitViewport).toBe(true);
  });

  it('每次创建均生成完整且独立的 CardItemSchema', () => {
    const schemas = HTML_CARD_SCENARIO_GROUPS.flatMap(group => (
      group.scenarios.map(scenario => scenario.createSchema())
    ));

    expect(new Set(schemas.map(schema => schema.id)).size).toBe(schemas.length);
    schemas.forEach(schema => {
      expect(schema.type).toBe(ArtisItemType.CARD);
      expect(schema.property.cardType).toBeTruthy();
      expect(schema.property.width).toBeGreaterThan(0);
      expect(schema.property.height).toBeGreaterThan(0);
    });
  });
});
