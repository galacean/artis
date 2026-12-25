import { isEffectsItem, isFrameItem } from '../../core';
import type { ScreenshotOptions } from '../../features';
import type { ArtisServicePorts } from '../types';
/** ExportOperations screenshot behavior, assembled by the Operations facade. @internal */
export class ExportOperations {
  /** Bind the required host capabilities.
   * @param artis Domain-specific operations rely on.
   */
  constructor (
    private readonly artis: Pick<ArtisServicePorts, 'screenshot' | 'item'>,
  ) {}

  /**
   * Assemble an independent scene using a specified element and generate a screenshot.
   * @param idInfo Single element ID or element ID list
   * @param options Scene dimensions, output dimensions, screenshot time, and output style
   */
  async createScreenShotSceneByIds (
    idInfo: string | string[],
    options: ScreenshotOptions = {},
  ): Promise<string | undefined> {
    return this.artis.screenshot.generateByItemIds(idInfo, options);
  }

  /**
   * Generate a screenshot of the specified element.
   * @param idInfo Single element ID or element ID list
   * @param options Scene dimensions, output dimensions, screenshot time, and output style
   */
  async generateScreenShot (
    idInfo: string | string[],
    options: ScreenshotOptions = {},
  ): Promise<string | undefined> {
    return this.createScreenShotSceneByIds(idInfo, options);
  }

  /**
   * Generate a screenshot composed of board elements; return undefined if no valid board or sub-elements are available.
   * @param id Canvas element ID
   */
  async createScreenShotByFrame (id: string): Promise<string | undefined> {
    const frameItem = this.artis.item.getArtisItem(id);

    if (!frameItem || !isFrameItem(frameItem)) {
      console.warn(`[Artis.operations] createScreenShotByFrame：元素 ${id} 不是画板元素。`);

      return undefined;
    }
    const childrenIds = (frameItem.property as { children?: string[] })?.children ?? [];

    if (childrenIds.length === 0) {
      console.warn(`[Artis.operations] createScreenShotByFrame：画板 ${id} 无子元素。`);

      return undefined;
    }

    return this.createScreenShotSceneByIds(id);
  }

  /**
   * Generate a screenshot of a single animation element; return undefined when the target type does not match.
   * @param id Effect Element ID
   */
  async createScreenShotByEffects (id: string): Promise<string | undefined> {
    const effectsItem = this.artis.item.getArtisItem(id);

    if (!effectsItem || !isEffectsItem(effectsItem)) {
      console.warn(`[Artis.operations] createScreenShotByEffects：元素 ${id} 不是动效元素。`);

      return undefined;
    }

    return this.createScreenShotSceneByIds(id);
  }
}
