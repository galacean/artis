import { EngineAssetManager, TextComponent } from '../../../shared';
import type { spec } from '../../../shared';
import { getNormalizeColorByColor } from '../../../utils';
import { enrichResourceError, getResourceErrorDetails, normalizeResourceError } from '../../asset/resource-error';
import { isTextItem } from '../../item';
import type { RichTextItem, TextItem } from '../../item';
import type { ItemOperationFailureSink, ItemTextServiceHost } from './types';
import type { AnyArtisErrorInfo } from '../../quality/error-monitor/types';
/** Manage text content, font loading retries, concurrent deduplication, and expired requests isolation. @internal */
export class ItemTextService {
  /** Font-switch request generation: only the latest request may update TextComponent after asynchronous loading completes. */
  private fontRequestSequence = 0;
  private readonly fontRequestByItem = new Map<string, number>();
  /** Reuse tasks with the same font source; failure tasks are removed to allow retry after source replacement. */
  private readonly fontLoadTaskBySource = new Map<string, Promise<void>>();
  /** The shared download task should publish only once for a general error; subsequent retries, even if using the same `Error`, should independently report the error. */
  private readonly reportedFontTasks = new WeakSet<Promise<void>>();
  /** Inject the required models and runtime capabilities.
   * @param host Host port
   */
  constructor (private readonly host: ItemTextServiceHost) {}

  /**
   * After switching the font, recompute the layout metrics and synchronize them with the runtime component and Artis data model.
   *
   * @param artisItem Data for text elements.
   * @param textComponent Run-time text component
   */
  private refreshTextMetrics (artisItem: TextItem, textComponent: TextComponent): void {
    const component = textComponent as unknown as {
      getLineCount?: (text: string) => number;
      lineCount?: number;
      text?: string;
      textLayout?: {
        width?: number;
        height?: number;
        lineHeight?: number;
      };
      setTextHeight?: (value: number) => void;
      updateTexture?: () => void;
    };

    // The font change will only dirty the `TextComponent`; try to synchronize the layout first to allow the automatic width and height mode.
    // Also, the renderer can update the dimensions based on the new font. The renderer will re-run in the next frame, so the dirty flag can be preserved to avoid re-computing the dimensions.
    if (typeof component.updateTexture === 'function') {
      try {
        component.updateTexture();
      } catch {
        textComponent.isDirty = true;
      }
    }
    const text = component.text ?? artisItem.property.text;
    const lineCount = typeof component.getLineCount === 'function'
      ? component.getLineCount(text)
      : component.lineCount;

    if (typeof lineCount !== 'number' || !Number.isFinite(lineCount)) {
      return;
    }

    component.lineCount = lineCount;
    const layout = component.textLayout;

    if (!layout) {
      return;
    }

    if (typeof layout.width === 'number' && Number.isFinite(layout.width)) {
      artisItem.property.width = layout.width;
    }

    const lineHeight = layout.lineHeight;

    if (typeof lineHeight !== 'number' || !Number.isFinite(lineHeight)) {
      return;
    }

    const textHeight = Math.ceil(lineHeight * lineCount);

    component.setTextHeight?.(textHeight);
    artisItem.property.height = textHeight;
    artisItem.property.lineHeight = lineHeight;
  }
  /**
   * Preload font files and register them in `document.fonts`.
   * @param fontURL fontURL for the font file
   * @param fontFamily The font name (fontFamily) must match the FontFace registration name.
   * @returns resolve after the font has been registered in `document.fonts`, `updateTextContent` can be used to switch the font name.
   */
  loadFontFamily (fontURL: string, fontFamily: string): Promise<void> {
    if (!fontURL || !fontFamily) {
      return Promise.resolve();
    }

    const sourceKey = `${fontFamily}\0${fontURL}`;
    const existingTask = this.fontLoadTaskBySource.get(sourceKey);

    if (existingTask) {
      return existingTask;
    }

    const task = (async (): Promise<void> => {
      let lastError: unknown;
      let requestUrl = fontURL;

      for (let attempt = 1; attempt <= this.host.fontLoadMaxAttempts; attempt++) {
        try {
          requestUrl = this.host.resolveResource?.(fontURL) ?? fontURL;
          // The current GE AssetManager captures FontFace.load exceptions internally and resolves them, preventing the business recovery callback from being invoked.
          // Register FontFace in the browser environment, preserving rejection in real scenarios; continue using the GE (Gecko) compatible entry in non-DOM environments.
          if (typeof FontFace === 'undefined' || typeof document === 'undefined' || document.fonts == null) {
            await EngineAssetManager.loadFontFamily([{ fontURL: requestUrl, fontFamily }]);

            return;
          }

          const fontFace = new FontFace(fontFamily, `url(${JSON.stringify(requestUrl)})`);
          const loadedFontFace = await fontFace.load();

          document.fonts.add(loadedFontFace);

          return;
        } catch (error) {
          lastError = error;
        }
      }
      throw await enrichResourceError(lastError ?? new Error(`字体加载失败: ${fontURL}`), requestUrl, { resourceUrl: fontURL });
    })().catch((error: unknown) => {
      this.fontLoadTaskBySource.delete(sourceKey);
      throw error;
    });

    this.fontLoadTaskBySource.set(sourceKey, task);

    return task;
  }

  /**
   * Complete the dynamic subset of the font family to the current text with the `text` query parameter. Generate the runtime font name isolated by resources.
   * @param fontUrl The font address provided by the caller is used.
   * @param fontFamily Save the font name externally.
   * @param text The current content is the text.
   * @returns The actual font information is handed over to GE and TextComponent.
   */
  resolveFontLoadTarget (
    fontUrl: string,
    fontFamily: string,
    text: string,
  ): { fontUrl: string; fontFamily: string } {
    try {
      const baseUrl = typeof document === 'undefined' ? undefined : document.baseURI;
      const address = this.host.resolveResource?.(fontUrl) ?? fontUrl;
      const url = baseUrl != null && baseUrl !== '' ? new URL(address, baseUrl) : new URL(address);

      if (!url.searchParams.has('text')) {
        return { fontUrl, fontFamily };
      }

      const subsetText = url.searchParams.get('text') ?? '';
      const mergedText = Array.from(new Set(Array.from(`${subsetText}${text}`))).join('');

      url.searchParams.set('text', mergedText);

      const resourceKey = `${fontFamily}\0${url.href}`;
      let hash = 2166136261;

      for (let i = 0; i < resourceKey.length; i++) {
        hash ^= resourceKey.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }

      return {
        fontUrl: url.href,
        fontFamily: `ArtisFont-${(hash >>> 0).toString(36)}`,
      };
    } catch {
      return { fontUrl, fontFamily };
    }
  }

  /**
   * Synchronize the submission of the font target state and project it onto the current `TextComponent` once the font resources are ready.
   * @param id Text element ID
   * @param fontFamily The target font name.
   * @param fontUrl Optional font resource address; default font is synchronized with the system.
   * @returns Promise for font request completion or failure.
   */
  updateTextFontFamily (id: string, fontFamily: string, fontUrl?: string): Promise<void> {
    const failureSink = this.host.captureFailureSink?.();
    const artisItem = this.host.store.items.find(item => item.id === id);

    if (!isTextItem(artisItem)) {
      return Promise.resolve();
    }

    const requestId = ++this.fontRequestSequence;

    this.fontRequestByItem.set(id, requestId);

    // Store should first record user intent to ensure that Commands have a history, events, and JSON replay to restore the full new state.
    artisItem.property.fontFamily = fontFamily;
    artisItem.property.fontUrl = fontUrl;

    /** Check if the current font request still has the submit right. */
    const isCurrent = (): boolean =>
      this.fontRequestByItem.get(id) === requestId &&
      this.host.store.items.find(item => item.id === id) === artisItem &&
      artisItem.property.fontFamily === fontFamily &&
      artisItem.property.fontUrl === fontUrl;

    /** Apply the loaded font to the current text component. @param runtimeFontFamily runtime font family name */
    const apply = (runtimeFontFamily: string): void => {
      if (!isCurrent()) {
        return;
      }

      const textComponent = this.host.findPlayerItemById(id)?.getComponent(TextComponent);

      if (textComponent) {
        textComponent.setFontFamily(runtimeFontFamily);
        // If the font name is unchanged but FontFace has just loaded, GE returns early inside setFontFamily.
        textComponent.isDirty = true;
        this.refreshTextMetrics(artisItem, textComponent);
        this.host.renderer.gotoEdit();
      }
      if (isCurrent()) {
        this.fontRequestByItem.delete(id);
      }
    };

    if (fontUrl == null || fontUrl === '') {
      artisItem.loadError = null;
      apply(fontFamily);

      return Promise.resolve();
    }

    const loadTarget = this.resolveFontLoadTarget(fontUrl, fontFamily, artisItem.property.text);
    const fontTask = this.host.loadFontFamily(loadTarget.fontUrl, loadTarget.fontFamily);

    return fontTask
      .then(() => {
        if (isCurrent()) {
          artisItem.loadError = null;
        }
        apply(loadTarget.fontFamily);
      })
      .catch((error: unknown) => {
        if (!isCurrent()) {
          return;
        }

        this.fontRequestByItem.delete(id);
        throw this.reportFontLoadFailure(artisItem, fontUrl, fontTask, error, failureSink, loadTarget.fontUrl);
      });
  }

  /** Log a failure to set the font for text or rich text, allowing the host to source and retry. @internal */
  reportFontLoadFailure (
    artisItem: TextItem | RichTextItem,
    fontUrl: string,
    fontTask: Promise<void>,
    error: unknown,
    failureSink?: ItemOperationFailureSink,
    requestUrl = fontUrl,
  ): Error {
    const { id, property: { fontFamily, text } } = artisItem;

    const sourceError = normalizeResourceError(error);
    const details = getResourceErrorDetails(sourceError);
    // One subset download may serve different business URLs. Create an operation-specific Error only when rewriting a URL; never mutate a shared task's exception.
    const loadError = details.resourceUrl !== undefined && details.resourceUrl !== fontUrl
      ? Object.assign(new Error(sourceError.message, { cause: sourceError }), details, {
        name: sourceError.name,
        resourceUrl: fontUrl,
        requestUrl: details.requestUrl ?? requestUrl,
      })
      : sourceError;

    artisItem.loadError = loadError;
    this.host.emitWarning({
      code: 'font-load-failed',
      itemId: id,
      message: `字体预加载失败：${loadError.message}`,
      params: { fontFamily, fontURL: fontUrl, text },
    });
    try {
      this.host.emit?.('font.loadfailed', {
        itemId: id,
        fontFamily,
        fontUrl,
        text,
        error: loadError,
        ...getResourceErrorDetails(loadError),
      });
    } catch (listenerError) {
      console.error('[Artis] font.loadfailed listener failed:', listenerError);
    }
    // Restore events are emitted by elements, while generic events are re-issued based on download tasks. All consumption commands must receive the 'reported' flag.
    let reported: AnyArtisErrorInfo | true | undefined = this.reportedFontTasks.has(fontTask) ? true : undefined;

    if (reported === undefined && this.host.emitResourceError) {
      reported = this.host.emitResourceError(loadError, `font-load:${id}`) ?? true;
      this.reportedFontTasks.add(fontTask);
    }

    failureSink?.({ error: loadError, itemId: id, resource: { ...getResourceErrorDetails(loadError), resourceUrl: fontUrl }, ...(reported === undefined ? {} : { reported }) });

    return loadError;
  }

  /**
   * Modify the content of the text element.
   * @param id Item ID
   * @param content Text property delta containing only fields to change
   * @returns Promise when synchronous attribute submission completes, font async projection completes, or fails.
   */
  updateTextContent (id: string, content: Partial<{
    text: string;
    fontSize: number;
    fontFamily: string;
    fontUrl: string;
    lineHeight: number;
    color: spec.vec4;
    fontWeight: spec.TextWeight;
    fontStyle: spec.FontStyle;
    textAlign: spec.TextAlignment;
    outlineColor: spec.vec4;
    outlineWidth: number;
    outlineEnabled: boolean;
    letterSpacing: number;
    width: number;
    height: number;
  }>): Promise<void> {
    const artisItem = this.host.store.items.find(item => item.id === id);

    if (!isTextItem(artisItem)) {
      return Promise.resolve();
    }
    const playerItem = this.host.findPlayerItemById(id);

    if (!playerItem) {
      return Promise.resolve();
    }

    const textComponent = playerItem.getComponent(TextComponent);

    if (textComponent == null) {
      return Promise.resolve();
    }

    const snapshots = this.host.snapshotItemMutations([id]);
    const { property } = artisItem;
    let completion = Promise.resolve();

    /**
     * Use the engine's fresh-measurement API to recalculate text line count/pixel height and write to ArtisItem.property.
     * @param lineHeight Line height (true value after clipping, consistent with engine `textLayout.lineHeight`).
     */
    const refreshTextSize = (lineHeight: number): void => {
      const lineCount = textComponent.getLineCount(textComponent.text);
      const textHeight = Math.ceil(lineHeight * lineCount);

      property.height = textHeight;
      property.lineHeight = lineHeight;
      textComponent.setLineHeight(lineHeight);
      textComponent.setTextHeight(textHeight);
    };

    if (content.width !== undefined) {
      property.width = content.width;
      textComponent.setTextWidth(content.width);
      refreshTextSize(content.fontSize !== undefined
        ? Math.max(content.fontSize, textComponent.textLayout.lineHeight)
        : textComponent.textLayout.lineHeight);
    }

    if (content.height !== undefined) {
      property.height = content.height;
      textComponent.setTextHeight(content.height);
    }

    if (content.text !== undefined) {
      textComponent.setText(content.text);
      property.text = content.text;
      refreshTextSize(content.fontSize !== undefined
        ? Math.max(content.fontSize, textComponent.textLayout.lineHeight)
        : textComponent.textLayout.lineHeight);
    }
    if (content.fontSize !== undefined) {
      const originFontSize = property.fontSize;

      textComponent.setFontSize(content.fontSize);
      property.fontSize = content.fontSize;
      const lineHeight = textComponent.textLayout.lineHeight * (content.fontSize / originFontSize);

      refreshTextSize(lineHeight);
    }
    if (content.fontFamily !== undefined) {
      completion = this.updateTextFontFamily(id, content.fontFamily, content.fontUrl);
    }
    if (content.lineHeight !== undefined) {
      refreshTextSize(property.lineHeight);
    }
    if (content.color !== undefined) {
      const color = getNormalizeColorByColor(content.color);

      textComponent.setTextColor(color);
      property.color = content.color;
    }
    if (content.fontWeight !== undefined) {
      textComponent.setFontWeight(content.fontWeight);
      property.fontWeight = content.fontWeight;
    }
    if (content.fontStyle !== undefined) {
      textComponent.setFontStyle(content.fontStyle);
      property.fontStyle = content.fontStyle;
    }
    if (content.textAlign !== undefined) {
      textComponent.setTextAlign(content.textAlign);
      property.textAlign = content.textAlign;
    }
    if (content.outlineColor !== undefined) {
      const outlineColor = getNormalizeColorByColor(content.outlineColor);

      textComponent.setOutlineColor(outlineColor);
      property.outlineColor = content.outlineColor;
    }
    if (content.outlineWidth !== undefined) {
      textComponent.setOutlineWidth(content.outlineWidth);
      property.outlineWidth = content.outlineWidth;
    }
    if (content.outlineEnabled !== undefined) {
      textComponent.setOutlineEnabled(content.outlineEnabled);
      property.outlineEnabled = content.outlineEnabled;
    }
    if (content.letterSpacing !== undefined) {
      textComponent.textLayout.letterSpace = content.letterSpacing;
      textComponent.isDirty = true;
      const textHeight = Math.ceil(textComponent.textLayout.lineHeight * textComponent.getLineCount(textComponent.text));

      textComponent.setTextHeight(textHeight);
      property.letterSpacing = content.letterSpacing;
      property.height = textHeight;
    }

    this.host.renderer.gotoEdit();
    this.host.recordItemMutationDiff(snapshots);

    return completion;
  }
  /** Revoke the pending request for the element's font.
   * @param id Item ID
   */
  cancelPendingRequests (id: string): void {
    this.fontRequestByItem.delete(id);
  }

}
