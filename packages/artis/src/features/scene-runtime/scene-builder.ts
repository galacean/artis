import type { SceneEntry } from '../../core/store/scene-editor-store';
import { normalizeSceneJSON } from '../../core/scene-io/protocol/migrations';
import { getSceneComposition } from '../../core/scene-io/protocol/composition-bindings';
import { normalizeRulerData } from '../../core/types/page';
import { spec, generateGUID } from '../../shared';
import { deepClone } from '../../utils/common-utils';
import { SizeAdapt } from './adaptation/size-adapt';
import { SizeAdaptDirection } from '../../core';
import type { ArtisItem, AdaptConfig } from '../../core';
import type { SceneBuilderDeps, SceneSourceInput } from './types';

/**
 * @internal
 * Build the source and view configuration into a loadable scene entry.
 */
export class SceneBuilder {
  private deps: SceneBuilderDeps;

  /**
   * Create a scene builder.
   * @param deps Inject the parsing/desugaring dependencies
   */
  constructor (deps: SceneBuilderDeps) {
    this.deps = deps;
  }

  /**
   * Build all scenario entries.
   *
   * @param inputs List of product sources (each source may have multiple views).
   * @param sizeAdaptEnabled Enable adaptive size. Scenario B:
   *   - true: Each view is reorganized into independent scenes after SizeAdapt has rearranged the original JSON.
   *   - `false`: each view includes original JSON according to viewSize without rearrangement, for changing only main-viewport dimensions/safe areas
   * @returns The `SceneEntry` array, with the `origin` ID preceding the `origin` ID of the first entry.
   */
  async build (inputs: SceneSourceInput[], sizeAdaptEnabled = true): Promise<SceneEntry[]> {
    const entries: SceneEntry[] = [];
    const originIds = new Set<string>();

    for (const [inputIndex, input] of inputs.entries()) {
      const source = await this.deps.resolveScene(input.url);
      const origin = normalizeSceneJSON(source);
      const contentSize = this.extractContentSize(origin);
      // Scene normalization may reconstruct the synthetic ID; local IDs in different files need to be separately mapped.
      const originId = this.sourceSceneId(source) ?? this.genId();

      if (originIds.has(originId)) {
        throw new Error(`[SceneBuilder] Duplicate origin scene id '${originId}' at input index ${inputIndex}.`);
      }
      originIds.add(originId);

      // 1) origin scenario
      const originItems = await this.assemble(origin);

      entries.push({
        id: originId,
        scene: origin,
        originScene: deepClone(source),
        items: originItems,
        ruler: normalizeRulerData(input.ruler),
        source: 'origin',
        contentSize,
      });

      // 2) Each view → independent scene (re-layout based on sizeAdaptEnabled)
      for (const view of input.views ?? []) {
        const cfg: AdaptConfig = {
          viewSize: view.viewSize,
          safeArea: view.safeArea ?? [0, 0, 0, 0],
          direction: view.direction,
          tick: view.tick,
        };
        const viewScene = sizeAdaptEnabled
          ? await this.adapt(origin, cfg)
          : deepClone(origin);

        // The adapted variant maintains lazy loading; the list items are loaded during the activity, while the original scene remains available at the top of the screen.
        entries.push({
          id: `${originId}__adapted__${this.genId()}`,
          scene: viewScene,
          originScene: deepClone(source),
          items: [],
          ruler: normalizeRulerData(view.ruler),
          adapt: cfg,
          source: 'adapted',
          contentSize: cfg.viewSize,
        });
      }
    }

    return entries;
  }

  /**
   * Use SizeAdapt to adapt origin, returning a new JSONScene without polluting origin.
   * @param origin Original JSON scene, which is not modified
   * @param cfg Adaptive configuration (viewport size, safe area, direction, tick, etc.)
   * @returns "New JSONScene for adaptive post"
   */
  private async adapt (origin: spec.JSONScene, cfg: AdaptConfig): Promise<spec.JSONScene> {
    const sizeAdapt = new SizeAdapt();

    try {
      const originSize = this.extractContentSize(origin);
      const direction = cfg.direction === 'x' || cfg.direction === 'y'
        ? (cfg.direction === 'x' ? SizeAdaptDirection.X : SizeAdaptDirection.Y)
        : undefined;
      // SizeAdapt.adjustment mutates its input, so deep-copy first.
      const sceneCopy = deepClone(origin);
      const adapted = await sizeAdapt.adjustment(
        sceneCopy,
        cfg.tick ?? 0,
        originSize,
        cfg.viewSize,
        cfg.safeArea,
        direction,
      );

      return adapted;
    } finally {
      sizeAdapt.dispose();
    }
  }

  /**
   * Assemble ArtisItem[] using injected assemble first, then assembler, or an empty array otherwise.
   * @param scene JSON scenario
   * @param tick optional timestamp, passed to the assembly function to locate a specified moment
   * @returns Return an empty array if no ArtisItem is assembled.
   */
  private async assemble (scene: spec.JSONScene, tick?: number): Promise<ArtisItem[]> {
    if (this.deps.assemble) {
      return this.deps.assemble(scene, tick);
    }
    if (this.deps.assembler) {
      // assembler.assemble requires runtime composition; return an empty result here if Player is not ready.
      // Loading is optional, and falling back to an empty projection on failure.
      const result = this.deps.assembler.assemble(undefined);

      return result;
    }

    return [];
  }

  /**
   * Read the design dimensions from the current main synthesis.
   * @param scene scene
   */
  private extractContentSize (scene: spec.JSONScene): [number, number] {
    const previewSize = getSceneComposition(scene)?.previewSize;

    return previewSize ? [previewSize[0], previewSize[1]] : [1080, 1920];
  }

  /**
   * Read the input using the Scene ID specified by the CompositionComponent.
   * @param source Import the file.
   */
  private sourceSceneId (source: spec.JSONScene): string | undefined {
    const data: (spec.VFXItemData & { item?: spec.DataPath }) | undefined =
      source.items?.find(item => item.dataType === spec.DataType.CompositionComponent);

    return data?.item?.id ?? data?.id;
  }

  /**
   * Generate a globally unique ID.
   * @returns A GUID string.
   */
  private genId (): string {
    return generateGUID();
  }
}
