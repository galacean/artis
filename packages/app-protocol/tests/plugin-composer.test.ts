import { describe, expect, it } from 'vitest';
import { composerFields, parsePluginPackage } from '../src';

const format = {
  type: 'select', title: 'Device', scope: 'project', default: 'desktop', agent: true,
  options: [{ label: 'Phone', value: 'phone' }, { label: 'Desktop', value: 'desktop' }],
};
const linked = { configKey: 'device', icons: ['smartphone', 'desktop'] };
const temporary = { key: 'width', title: 'Width', type: 'number', min: 2, step: 2, default: 4 };
const parse = (controls: unknown[], field = format, skill = 'draw') => parsePluginPackage({
  apiVersion: 1, name: 'Drawing', description: 'Drawing', id: 'drawing', version: '1',
  config: { device: field },
  contributes: {
    skills: [{ id: 'draw', description: 'Draw scenes', instructions: 'Draw a scene' }],
    composerMode: { label: 'Draw', skill, controls },
  },
}, () => { throw new Error('Unexpected renderer'); });

describe('installable composer modes', () => {
  it('shares icon choices with settings and keeps per-request values out of settings', () => {
    const pkg = parse([linked, temporary]);

    expect(composerFields(pkg.contributes.composerMode!, pkg.config)).toMatchObject([
      { linked: true, key: 'device', icons: linked.icons, field: format },
      { linked: false, key: 'width', field: { default: 4 } },
    ]);
    expect(Object.keys(pkg.config!)).toEqual(['device']);
  });

  it('rejects unknown skills and non-agent or personal config', () => {
    expect(() => parse([], format, 'other')).toThrow();
    expect(() => parse([linked], { ...format, agent: false })).toThrow();
    expect(() => parse([linked], { ...format, scope: 'user', agent: false })).toThrow();
  });

  it.each([
    [[linked, linked]], [[{ configKey: 'missing' }]], [[{ ...linked, icons: ['desktop'] }]],
    [[{ ...temporary, default: 3 }]], [[{ ...temporary, key: 'device' }]], [[{ ...temporary, code: 'run()' }]],
  ])('rejects malformed controls %j', controls => {
    expect(() => parse(controls)).toThrow();
  });
});
