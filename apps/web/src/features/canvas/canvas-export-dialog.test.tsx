// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArtisItemType, ShapeItem, PenItem } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import { UI_DESIGN_EXTENSION_KEY, UI_HTML_CARD_TYPE } from '@galacean/artis-plugins/ui-design/web';
import { designExport } from '../plugins/design-export';
import type { ExportDesign } from '../plugins/design-export';
import { CanvasExportDialog } from './canvas-export-dialog';
import { CanvasExportService, triggerDownload } from './canvas-export-service';
import type { ExportResult } from './canvas-export-service';
import type * as CanvasExportServiceModule from './canvas-export-service';
import type { CanvasExportTask } from './canvas-export-model';

vi.mock('./canvas-export-service', async importOriginal => ({
  ...await importOriginal<typeof CanvasExportServiceModule>(),
  triggerDownload: vi.fn(),
}));

const artifactRef = { id: 'html-artifact', revision: 2, contentHash: 'a'.repeat(64) };
const htmlCard: ItemSchema = {
  id: 'html-card',
  name: 'Welcome page',
  type: ArtisItemType.CARD,
  property: { cardType: UI_HTML_CARD_TYPE, width: 1280, height: 800, position: [0, 0] },
  extension: {
    [UI_DESIGN_EXTENSION_KEY]: {
      schemaVersion: 1,
      artifactRef,
      kind: 'html',
      logicalViewport: { width: 1280, height: 800 },
      title: 'Welcome page',
    },
  },
};
const secondHtmlCard: ItemSchema = {
  ...htmlCard,
  id: 'second-html-card',
  name: 'Secondary page',
  extension: {
    [UI_DESIGN_EXTENSION_KEY]: {
      schemaVersion: 1,
      artifactRef: { id: 'second-html-artifact', revision: 1, contentHash: 'b'.repeat(64) },
      kind: 'html',
      logicalViewport: { width: 1280, height: 800 },
      title: 'Secondary page',
    },
  },
};
const imageItem: ItemSchema = {
  id: 'image-item',
  type: ArtisItemType.SPRITE,
  property: { image: 'assets/image.png', width: 640, height: 480, position: [0, 0] },
};
const videoItem: ItemSchema = {
  id: 'video-item',
  type: ArtisItemType.VIDEO,
  property: { video: 'assets/video.mp4', width: 830, height: 1108, position: [0, 0] },
};
const effectItem: ItemSchema = {
  id: 'effect-item',
  name: 'Animated effect',
  type: ArtisItemType.EFFECTS,
  property: { effects: 'assets/effect.json', width: 640, height: 480, position: [0, 0] },
};
const shapeItem = new ShapeItem({ id: 'shape-item', name: 'Shape' }).toSchema();
const penItem = new PenItem({ id: 'pen-item', name: 'Pen' }).toSchema();

const service = {
  dispatch: vi.fn(async (task: CanvasExportTask): Promise<ExportResult> => CanvasExportService.prototype.dispatch.call(service as unknown as CanvasExportService, task)),
  getNaturalSize: vi.fn((schema: ItemSchema | ItemSchema[]) => {
    if (Array.isArray(schema)) {
      return { width: 1600, height: 900 };
    }
    const property = schema.property as { width?: number; height?: number };

    return { width: property.width, height: property.height };
  }),
  exportImage: vi.fn(async () => ({ fileName: 'image.png', mime: 'image/png', blob: new Blob(['image']) })),
  exportGroupAsImage: vi.fn(async () => ({ fileName: 'group.png', mime: 'image/png', blob: new Blob(['group']) })),
  exportVideo: vi.fn(async () => ({ fileName: 'video.mp4', mime: 'video/mp4', blob: new Blob(['video']) })),
  exportVideoPoster: vi.fn(async () => ({ fileName: 'poster.jpeg', mime: 'image/jpeg', blob: new Blob(['poster']) })),
  exportMergedImage: vi.fn(async () => ({ fileName: 'merged.png', mime: 'image/png', blob: new Blob(['merged']) })),
  exportEffect: vi.fn(async () => ({ fileName: 'effect.json', mime: 'application/json', blob: new Blob(['{}']) })),
  exportPsd: vi.fn(async () => ({ fileName: 'group.psd', mime: 'application/vnd.adobe.photoshop', blob: new Blob(['psd']) })),
  exportBatch: vi.fn(),
};

let root: Root | undefined;
let host: HTMLDivElement | undefined;

function renderDialog (onExportUIArtifacts: ExportDesign, schemas: ItemSchema[] = [htmlCard]): void {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(<CanvasExportDialog schemas={schemas} service={service} selectionExport={items => designExport(items, onExportUIArtifacts)} onClose={vi.fn()} />);
  });
}

function changeInput (input: HTMLInputElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
  vi.clearAllMocks();
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
});

describe('CanvasExportDialog shared capabilities', () => {
  const group: ItemSchema = { id: 'group', type: ArtisItemType.GROUP, property: { children: [] } };
  const otherGroup: ItemSchema = { ...group, id: 'other-group' };

  it.each([
    ['single shape', [shapeItem]],
    ['single pen', [penItem]],
    ['mixed geometry and image', [shapeItem, penItem, imageItem]],
  ] as const)('exports %s selections through the raster controls', async (_name, selection) => {
    renderDialog(vi.fn(async () => []), [...selection]);

    expect(document.body.textContent).not.toContain('不支持');
    const exportButton = document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!;

    expect(exportButton.disabled).toBe(false);
    await act(async () => {
      exportButton.click();
    });

    expect(service.exportImage).toHaveBeenCalledTimes(selection.length);
    for (const schema of selection) {
      expect(service.exportImage).toHaveBeenCalledWith(schema.id, expect.objectContaining({ format: 'png' }));
    }
  });

  it.each([
    ['single', [group]],
    ['multiple', [group, otherGroup]],
    ['mixed', [group, imageItem, videoItem, effectItem, htmlCard]],
  ] as const)('offers the same PSD capability for %s selections', async (_name, selection) => {
    renderDialog(vi.fn(async () => [{ fileName: 'page.html', blob: new Blob() }]), [...selection]);

    expect(document.body.querySelector<HTMLInputElement>('.canvas-export-group-section input[value="psd"]')?.checked).toBe(true);
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportPsd).toHaveBeenCalledTimes(selection.filter(schema => schema.type === ArtisItemType.GROUP).length);
    expect(service.exportGroupAsImage).not.toHaveBeenCalled();
  });

  it.each([1, 2])('uses the raster configuration for %i groups when PNG is selected', async count => {
    const selection = [group, otherGroup].slice(0, count);

    renderDialog(vi.fn(async () => []), selection);
    act(() => {
      document.body.querySelector<HTMLInputElement>('.canvas-export-group-section input[value="png"]')!.click();
    });
    expect(document.body.querySelector('.canvas-export-group-section [aria-label="编组宽度"]')).not.toBeNull();
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportGroupAsImage).toHaveBeenCalledTimes(count);
    expect(service.exportPsd).not.toHaveBeenCalled();
  });

  it('classifies frame export by capability instead of groupability', async () => {
    const frame = { id: 'frame', type: ArtisItemType.FRAME, property: { width: 800, height: 600, children: [], position: [0, 0] } } as ItemSchema;

    renderDialog(vi.fn(async () => []), [imageItem, frame]);

    expect(document.body.textContent).not.toContain('不支持');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportImage).toHaveBeenCalledTimes(2);
  });

  it.each(['image', 'video', 'effect', 'html'] as const)('restores controls and allows retry after cancelling %s export', async kind => {
    const result = { fileName: 'cancelled', mime: 'application/octet-stream', blob: new Blob() };
    let finish: () => void = () => {};
    const pending = new Promise<ExportResult>(resolve => { finish = () => resolve(result); });
    const onExport = vi.fn(async () => [await pending]);
    const schema = kind === 'image' ? imageItem : kind === 'video' ? videoItem : kind === 'effect' ? effectItem : htmlCard;

    if (kind === 'image') {
      service.exportImage.mockImplementationOnce(async () => pending);
    } else if (kind === 'video') {
      service.exportVideo.mockImplementationOnce(async () => pending);
    } else if (kind === 'effect') {
      service.exportEffect.mockImplementationOnce(async () => pending);
    }
    renderDialog(onExport, [schema]);
    act(() => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(Array.from(document.body.querySelectorAll<HTMLInputElement>('.canvas-export-dialog input')).every(input => input.disabled)).toBe(true);
    const progress = document.body.querySelector('.modal-footer .canvas-export-progress');

    expect(progress).not.toBeNull();
    expect(progress?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('0');
    expect(progress?.nextElementSibling?.textContent).toBe('取消');
    expect(document.body.querySelector('.canvas-export-body .canvas-export-progress')).toBeNull();
    const cancelButtons = Array.from(document.body.querySelectorAll<HTMLButtonElement>('.modal-footer button')).filter(button => button.textContent === '取消');

    expect(cancelButtons).toHaveLength(1);
    expect(cancelButtons[0]?.disabled).toBe(false);
    act(() => {
      cancelButtons[0].click();
    });
    await act(async () => { finish(); });

    expect(document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')?.disabled).toBe(false);
    expect(document.body.querySelector('.canvas-export-progress')).toBeNull();
    expect(triggerDownload).not.toHaveBeenCalled();
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });
    expect(triggerDownload).toHaveBeenCalledOnce();
    const success = document.body.querySelector('.modal-footer .canvas-export-dialog-success');

    expect(success?.textContent).toBe('已导出 1 个文件。');
    expect(success?.nextElementSibling?.textContent).toBe('关闭');
    expect(document.body.querySelector('.canvas-export-body .canvas-export-dialog-success')).toBeNull();
  });

  it.each(['image', 'video'] as const)('rejects invalid %s dimensions before dispatch', async kind => {
    renderDialog(vi.fn(async () => []), [kind === 'image' ? imageItem : videoItem]);
    changeInput(document.body.querySelector<HTMLInputElement>(`[aria-label="${kind === 'image' ? '图片' : '视频'}宽度"]`)!, '0');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(document.body.querySelector('.canvas-export-dialog-error')?.textContent).toContain('有效的正数');
    expect(service.dispatch).not.toHaveBeenCalled();
  });

  it('keeps fixed JSON and HTML choices in independent radio groups', () => {
    renderDialog(vi.fn(async () => []), [effectItem, htmlCard]);

    const json = document.body.querySelector<HTMLInputElement>('.canvas-export-effect-section input[value="json"]')!;
    const html = document.body.querySelector<HTMLInputElement>('.canvas-export-ui-section input[value="html"]')!;

    expect(json.name).not.toBe(html.name);
    expect(json.checked).toBe(true);
    expect(html.checked).toBe(true);
  });
});

describe('CanvasExportDialog multiple-image configuration', () => {
  const secondImage: ItemSchema = {
    ...imageItem,
    id: 'second-image',
    property: { ...imageItem.property, width: 1280, height: 720 },
  };

  function selectImageOption (label: string, option: string): void {
    act(() => {
      document.body.querySelector<HTMLButtonElement>(`.canvas-export-media-section [aria-label="${label}"]`)!.click();
    });
    act(() => {
      document.body.querySelector<HTMLButtonElement>(`[role="option"][aria-label="${option}"]`)!.click();
    });
  }

  it('keeps the original size of each image at the default 100% preset', async () => {
    renderDialog(vi.fn(async () => []), [imageItem, secondImage]);

    expect(document.body.querySelector<HTMLInputElement>('[aria-label="图片宽度"]')?.value).toBe('640');
    expect(document.body.querySelector<HTMLInputElement>('[aria-label="图片高度"]')?.value).toBe('480');
    expect(document.body.querySelector('.canvas-export-media-section [aria-label="尺寸预设"]')).not.toBeNull();
    expect(document.body.querySelector('[aria-label="图片质量"]')).toBeNull();
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportImage).toHaveBeenCalledWith('image-item', expect.objectContaining({ customSize: null }));
    expect(service.exportImage).toHaveBeenCalledWith('second-image', expect.objectContaining({ customSize: null }));
  });

  it('scales separately exported images relative to their own natural size', async () => {
    renderDialog(vi.fn(async () => []), [imageItem, secondImage]);
    selectImageOption('尺寸预设', '50%');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportImage).toHaveBeenCalledWith('image-item', expect.objectContaining({ customSize: { width: 320, height: 240 } }));
    expect(service.exportImage).toHaveBeenCalledWith('second-image', expect.objectContaining({ customSize: { width: 640, height: 360 } }));
  });

  it.each(['jpeg', 'webp'])('applies custom dimensions and %s quality to every image', async format => {
    renderDialog(vi.fn(async () => []), [imageItem, secondImage]);
    act(() => {
      document.body.querySelector<HTMLInputElement>(`.canvas-export-media-section input[value="${format}"]`)!.click();
    });
    changeInput(document.body.querySelector<HTMLInputElement>('[aria-label="图片质量"]')!, '0.65');
    changeInput(document.body.querySelector<HTMLInputElement>('[aria-label="图片宽度"]')!, '320');
    expect(document.body.querySelector<HTMLInputElement>('[aria-label="图片高度"]')?.value).toBe('240');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    for (const id of ['image-item', 'second-image']) {
      expect(service.exportImage).toHaveBeenCalledWith(id, expect.objectContaining({ format, quality: 0.65, customSize: { width: 320, height: 240 } }));
    }
  });

  it('uses the combined image bounds for merged export size presets', async () => {
    renderDialog(vi.fn(async () => []), [imageItem, secondImage]);
    selectImageOption('图片导出方式', '合并导出');
    expect(document.body.querySelector<HTMLInputElement>('[aria-label="图片宽度"]')?.value).toBe('1600');
    expect(document.body.querySelector<HTMLInputElement>('[aria-label="图片高度"]')?.value).toBe('900');
    selectImageOption('尺寸预设', '50%');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportMergedImage).toHaveBeenCalledWith(['image-item', 'second-image'], expect.objectContaining({ customSize: { width: 800, height: 450 } }));
    expect(service.exportImage).not.toHaveBeenCalled();
  });

  it('applies custom dimensions and quality to the merged output', async () => {
    renderDialog(vi.fn(async () => []), [imageItem, secondImage]);
    selectImageOption('图片导出方式', '合并导出');
    act(() => {
      document.body.querySelector<HTMLInputElement>('.canvas-export-media-section input[value="jpeg"]')!.click();
    });
    changeInput(document.body.querySelector<HTMLInputElement>('[aria-label="图片高度"]')!, '450');
    changeInput(document.body.querySelector<HTMLInputElement>('[aria-label="图片质量"]')!, '0.8');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportMergedImage).toHaveBeenCalledWith(['image-item', 'second-image'], expect.objectContaining({ format: 'jpeg', quality: 0.8, customSize: { width: 800, height: 450 } }));
  });
});

describe('CanvasExportDialog video configuration', () => {
  const secondVideo: ItemSchema = {
    ...videoItem,
    id: 'second-video',
    property: { ...videoItem.property, width: 1920, height: 1080 },
  };

  it('exports images and videos individually by default and keeps each video size', async () => {
    renderDialog(vi.fn(async () => []), [imageItem, { ...imageItem, id: 'second-image' }, videoItem, secondVideo]);

    expect(document.body.querySelector('#canvas-export-media-title')?.textContent).toBe('图片元素');
    expect(document.body.querySelector('#canvas-export-video-title')?.textContent).toBe('视频元素');
    expect(document.body.querySelector('[aria-label="图片导出方式"]')?.textContent).toContain('分别导出');
    expect(document.body.querySelector('.canvas-export-video-section input[aria-label="视频宽度"]')).not.toBeNull();
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportImage).toHaveBeenCalledTimes(2);
    expect(service.exportVideo).toHaveBeenCalledWith('video-item', expect.objectContaining({ width: 830, height: 1108 }));
    expect(service.exportVideo).toHaveBeenCalledWith('second-video', expect.objectContaining({ width: 1920, height: 1080 }));
    expect(service.exportMergedImage).not.toHaveBeenCalled();
    expect(service.exportBatch).not.toHaveBeenCalled();
    expect(triggerDownload).toHaveBeenCalledTimes(4);
  });

  it('exposes single-video dimensions and GIF frame rate when mixed with an image', async () => {
    renderDialog(vi.fn(async () => []), [imageItem, videoItem]);

    const widthInput = document.body.querySelector<HTMLInputElement>('[aria-label="视频宽度"]')!;
    const heightInput = document.body.querySelector<HTMLInputElement>('[aria-label="视频高度"]')!;

    expect(widthInput.value).toBe('830');
    expect(heightInput.value).toBe('1108');
    changeInput(widthInput, '415');
    expect(heightInput.value).toBe('554');
    act(() => {
      document.body.querySelector<HTMLInputElement>('.canvas-export-video-section input[value="gif"]')!.click();
    });
    changeInput(document.body.querySelector<HTMLInputElement>('[aria-label="视频帧率"]')!, '45');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportVideo).toHaveBeenCalledWith('video-item', expect.objectContaining({ format: 'gif', width: 415, height: 554, fps: 45 }));
    expect(service.exportImage).toHaveBeenCalledWith('image-item', expect.objectContaining({ format: 'png' }));
  });

  it('scales each selected video relative to its own original dimensions', async () => {
    renderDialog(vi.fn(async () => []), [videoItem, secondVideo]);

    expect(document.body.querySelector('[aria-label="图片导出方式"]')).toBeNull();
    act(() => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-video-section [aria-label="尺寸预设"]')!.click();
    });
    act(() => {
      document.body.querySelector<HTMLButtonElement>('[role="option"][aria-label="50%"]')!.click();
    });
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportVideo).toHaveBeenCalledWith('video-item', expect.objectContaining({ width: 415, height: 554 }));
    expect(service.exportVideo).toHaveBeenCalledWith('second-video', expect.objectContaining({ width: 960, height: 540 }));
  });

  it('applies custom dimensions to each selected video', async () => {
    renderDialog(vi.fn(async () => []), [videoItem, secondVideo]);
    changeInput(document.body.querySelector<HTMLInputElement>('[aria-label="视频高度"]')!, '554');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportVideo).toHaveBeenCalledWith('video-item', expect.objectContaining({ width: 415, height: 554 }));
    expect(service.exportVideo).toHaveBeenCalledWith('second-video', expect.objectContaining({ width: 415, height: 554 }));
  });

  it('exports JPEG posters separately without video dimensions or frame-rate controls', async () => {
    renderDialog(vi.fn(async () => []), [videoItem, secondVideo]);
    act(() => {
      document.body.querySelector<HTMLInputElement>('.canvas-export-video-section input[value="jpeg"]')!.click();
    });

    expect(document.body.querySelector('[aria-label="视频宽度"]')).toBeNull();
    expect(document.body.querySelector('[aria-label="视频帧率"]')).toBeNull();
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportVideoPoster).toHaveBeenCalledWith('video-item');
    expect(service.exportVideoPoster).toHaveBeenCalledWith('second-video');
    expect(service.exportVideo).not.toHaveBeenCalled();
    expect(triggerDownload).toHaveBeenCalledTimes(2);
  });
});

describe('CanvasExportDialog UI HTML artifacts', () => {
  it('uses one HTML/ZIP choice and waits for the primary export action', async () => {
    const onExportUIArtifacts = vi.fn(async () => [{ fileName: 'Welcome page.html', blob: new Blob(['<html/>']) }]);

    renderDialog(onExportUIArtifacts);

    const htmlOption = document.body.querySelector<HTMLInputElement>('.canvas-export-ui-section .canvas-export-format-options input[value="html"]');
    const zipOption = document.body.querySelector<HTMLInputElement>('.canvas-export-ui-section .canvas-export-format-options input[value="zip"]');
    const exportButton = document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button');

    expect(htmlOption?.checked).toBe(true);
    expect(zipOption?.checked).toBe(false);
    expect(document.body.querySelector('label[data-tooltip="分别下载"]')).not.toBeNull();
    expect(document.body.querySelector('label[data-tooltip="打包下载"]')).not.toBeNull();
    expect(document.body.querySelector('.canvas-export-ui-format-hint')).toBeNull();
    expect(document.body.textContent).not.toContain('当前选区不支持导出');
    await act(async () => {
      zipOption!.click();
    });
    expect(onExportUIArtifacts).not.toHaveBeenCalled();
    expect(htmlOption?.checked).toBe(false);
    expect(zipOption?.checked).toBe(true);
    await act(async () => {
      exportButton!.click();
    });
    expect(onExportUIArtifacts).toHaveBeenCalledWith([artifactRef], 'zip');
    expect(triggerDownload).toHaveBeenCalledOnce();
  });

  it('exports selected HTML artifacts together with ordinary canvas elements', async () => {
    const onExportUIArtifacts = vi.fn(async () => [{ fileName: 'ui-prototypes.zip', blob: new Blob(['zip']) }]);

    renderDialog(onExportUIArtifacts, [htmlCard, imageItem]);

    expect(document.body.querySelector('.canvas-export-ui-section .canvas-export-format-options')).not.toBeNull();
    expect(document.body.querySelector('.canvas-export-format-options')).not.toBeNull();
    expect(document.body.textContent).toContain('PNG');
    expect(document.body.textContent).toContain('2 项内容');
    await act(async () => {
      document.body.querySelector<HTMLInputElement>('.canvas-export-ui-section .canvas-export-format-options input[value="zip"]')!.click();
    });
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportImage).toHaveBeenCalledWith('image-item', expect.objectContaining({ format: 'png' }));
    expect(onExportUIArtifacts).toHaveBeenCalledWith([artifactRef], 'zip');
    expect(triggerDownload).toHaveBeenCalledTimes(2);
  });

  it('places canvas options before HTML artifacts and keeps artifact list beside format options', () => {
    renderDialog(vi.fn(async () => []), [htmlCard, imageItem]);

    const canvasSection = document.body.querySelector('.canvas-export-media-section');
    const htmlSection = document.body.querySelector('.canvas-export-ui-section');

    expect(canvasSection).not.toBeNull();
    expect(htmlSection).not.toBeNull();
    expect(canvasSection!.compareDocumentPosition(htmlSection!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(htmlSection!.querySelector('.canvas-export-ui-layout > .canvas-export-field')).not.toBeNull();
    expect(htmlSection!.querySelector('.canvas-export-ui-layout > .canvas-export-ui-artifacts')).not.toBeNull();
    expect(htmlSection!.querySelector('.canvas-export-ui-artifacts > .canvas-export-field-label')?.textContent).toBe('所选原型');
  });

  it('offers one shared format choice for multiple HTML elements', () => {
    renderDialog(vi.fn(async () => []), [htmlCard, secondHtmlCard]);

    const htmlOption = document.body.querySelector<HTMLInputElement>('.canvas-export-ui-section .canvas-export-format-options input[value="html"]');
    const zipOption = document.body.querySelector<HTMLInputElement>('.canvas-export-ui-section .canvas-export-format-options input[value="zip"]');

    expect(htmlOption?.checked).toBe(true);
    act(() => {
      zipOption!.click();
    });
    expect(zipOption?.checked).toBe(true);
    expect(document.body.querySelector('label[data-tooltip="打包下载"]')).not.toBeNull();
  });

  it('keeps a short single-video form content-sized instead of forcing a scroll region', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 480 });
    renderDialog(vi.fn(async () => []), [videoItem]);

    expect(document.body.querySelector('.canvas-export-body')?.classList.contains('is-scrollable')).toBe(false);
  });
});

describe('CanvasExportDialog effects', () => {
  it('exports effects as separate JSON files alongside images and HTML artifacts', async () => {
    const onExportUIArtifacts = vi.fn(async () => [{ fileName: 'page.html', blob: new Blob(['<html/>']) }]);

    renderDialog(onExportUIArtifacts, [imageItem, effectItem, htmlCard]);

    expect(document.body.querySelector('.canvas-export-effect-section input[value="json"]')).not.toBeNull();
    expect(document.body.querySelector('.canvas-export-effect-section')?.textContent).toContain('Animated effect');
    expect(document.body.textContent).not.toContain('MP4');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportImage).toHaveBeenCalledWith('image-item', expect.objectContaining({ format: 'png' }));
    expect(service.exportEffect).toHaveBeenCalledWith('effect-item');
    expect(service.exportBatch).not.toHaveBeenCalled();
    expect(service.exportVideo).not.toHaveBeenCalled();
    expect(onExportUIArtifacts).toHaveBeenCalledWith([artifactRef], 'html');
    expect(triggerDownload).toHaveBeenCalledWith('effect.json', expect.any(Blob));
    expect(triggerDownload).toHaveBeenCalledTimes(3);
  });

  it('only merges images while exporting videos and effects separately', async () => {
    renderDialog(vi.fn(async () => []), [imageItem, { ...imageItem, id: 'second-image' }, videoItem, effectItem]);

    expect(document.body.textContent).toContain('视频格式');
    expect(document.body.querySelector('.canvas-export-media-section')?.textContent).not.toContain('视频格式');
    expect(document.body.querySelector('.canvas-export-video-section [aria-label="图片导出方式"]')).toBeNull();
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[aria-label="图片导出方式"]')!.click();
    });
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[role="option"][aria-label="合并导出"]')!.click();
    });
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    expect(service.exportMergedImage).toHaveBeenCalledWith(['image-item', 'second-image'], expect.objectContaining({ format: 'png' }));
    expect(service.exportVideo).toHaveBeenCalledWith('video-item', expect.objectContaining({ format: 'mp4', width: 830, height: 1108 }));
    expect(service.exportEffect).toHaveBeenCalledWith('effect-item');
    expect(triggerDownload).toHaveBeenCalledTimes(3);
  });

  it.each([1, 2])('exports %i selected effects through the single-effect JSON path', async count => {
    const effects = Array.from({ length: count }, (_, index) => ({ ...effectItem, id: `effect-${index}` }));

    renderDialog(vi.fn(async () => []), effects);

    expect(document.body.querySelector('.canvas-export-media-section')).toBeNull();
    expect(document.body.querySelector('.canvas-export-effect-section')).not.toBeNull();
    expect(document.body.textContent).not.toContain('MP4');
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('.canvas-export-dialog .primary-button')!.click();
    });

    effects.forEach(schema => expect(service.exportEffect).toHaveBeenCalledWith(schema.id));
    expect(service.exportBatch).not.toHaveBeenCalled();
    expect(service.exportVideo).not.toHaveBeenCalled();
    expect(triggerDownload).toHaveBeenCalledTimes(count);
  });
});
