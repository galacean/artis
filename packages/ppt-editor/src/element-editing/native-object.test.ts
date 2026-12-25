// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { readPPTNativeObject } from './native-object';

afterEach(() => {
  document.body.innerHTML = '';
});

it('resolves native charts from an internal fallback node to the outer object', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><g id="chart" data-pptx-replace-with="chart" data-pptx-native-authority="json"><rect/><text>Fallback</text></g></svg>';
  const fallback = document.querySelector('svg text')!;

  expect(readPPTNativeObject(fallback)).toMatchObject({
    element: document.querySelector('svg g'),
    kind: 'chart',
    label: '原生图表',
    authority: 'json',
  });
});

it.each([
  ['table', '原生表格'],
  ['formula', '公式'],
] as const)('wraps native %s objects', (kind, label) => {
  document.body.innerHTML =
    `<svg xmlns="http://www.w3.org/2000/svg"><g id="native" data-pptx-replace-with="${kind}"><path/></g></svg>`;
  const path = document.querySelector('path')!;

  expect(readPPTNativeObject(path)).toMatchObject({
    element: document.getElementById('native'),
    kind,
    label,
  });
});

it.each([
  ['chart', '原生图表'],
  ['table', '原生表格'],
  ['formula', '公式'],
] as const)('recognizes compatible native %s markers', (kind, label) => {
  document.body.innerHTML =
    `<svg xmlns="http://www.w3.org/2000/svg"><g id="native" data-pptx-native=" ${kind.toUpperCase()} "><path/></g></svg>`;

  expect(readPPTNativeObject(document.querySelector('path')!)).toMatchObject({
    element: document.getElementById('native'),
    kind,
    label,
  });
});

it('keeps conflicting native marker aliases protected', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><g id="native" data-pptx-replace-with="chart" data-pptx-native="table" data-pptx-object="shape"><path/></g></svg>';

  expect(readPPTNativeObject(document.querySelector('path')!)).toMatchObject({
    element: document.getElementById('native'),
    kind: 'protected',
  });
});

it('does not treat a legacy metadata payload as a native object marker', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><g><metadata data-pptx-native="chart">{}</metadata><path/></g></svg>';

  expect(readPPTNativeObject(document.querySelector('path')!)).toBeUndefined();
});

it('wraps imported PowerPoint objects and icons without exposing their ids', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><g id="imported-id" data-pptx-source-ref="opaque" data-pptx-object="connector"><path/></g><g id="icon-id" data-icon="arrow"><path/></g></svg>';
  const connector = document.querySelector('[data-pptx-object="connector"] path')!;
  const icon = document.querySelector('[data-icon] path')!;

  expect(readPPTNativeObject(connector)).toMatchObject({
    element: document.getElementById('imported-id'),
    kind: 'connector',
    label: 'PowerPoint 原生连接线',
  });
  expect(readPPTNativeObject(icon)).toMatchObject({
    element: document.getElementById('icon-id'),
    kind: 'icon',
    label: '图标',
  });
});

it('returns undefined for ordinary editable SVG objects', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><rect id="shape" width="10" height="10"/></svg>';

  expect(readPPTNativeObject(document.getElementById('shape')!)).toBeUndefined();
});
