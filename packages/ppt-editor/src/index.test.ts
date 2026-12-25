import { expect, it } from 'vitest';
import * as pptEditor from './index';

it('exports the SVG inspector and editing utilities', () => {
  expect(pptEditor.createPPTElementSession).toBeTypeOf('function');
  expect(pptEditor.createPPTPageSession).toBeTypeOf('function');
  expect(pptEditor.readPPTElement).toBeTypeOf('function');
  expect(pptEditor.PPTSvgInspector).toBeTypeOf('function');
  expect(pptEditor.parsePPTImageFit).toBeTypeOf('function');
});
