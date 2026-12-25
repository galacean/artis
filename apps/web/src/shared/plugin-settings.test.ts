// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { resolvePluginConfig } from '@galacean/artis-app-protocol';
import type { PluginConfig } from '@galacean/artis-app-protocol';
import { readPersonal, writePersonal } from './plugin-settings';

const config: PluginConfig = {
  autoplay: { type: 'boolean', scope: 'user', title: 'Autoplay', default: true },
  speed: { type: 'number', scope: 'user', title: 'Speed', default: 1 },
  fps: { type: 'number', scope: 'project', title: 'FPS', default: 24 },
};
const initial = resolvePluginConfig(config);
const read = () => readPersonal('local', config, 'frames');

beforeEach(() => localStorage.clear());

it('a stale project-only save never touches personal preferences in another tab', () => {
  writePersonal('local', config, 'frames', initial, { ...initial, autoplay: false });
  expect(writePersonal('local', config, 'frames', initial, { ...initial, fps: 12 })).toBe(false);
  expect(read()).toEqual({ autoplay: false });
});

it('merges distinct personal changes and resets one override without losing another', () => {
  writePersonal('local', config, 'frames', initial, { ...initial, autoplay: false });
  writePersonal('local', config, 'frames', initial, { ...initial, speed: 2 });
  expect(read()).toEqual({ autoplay: false, speed: 2 });
  writePersonal('local', config, 'frames', { ...initial, speed: 2 }, initial);
  expect(read()).toEqual({ autoplay: false });
  expect(readPersonal('other', config, 'frames')).toEqual({});
  expect(readPersonal('local', config, 'other')).toEqual({});
});
