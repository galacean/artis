import type { spec } from '../../shared';
import { Operations } from './operations';
import type { SceneArtis, SceneArtisReproduceInput } from '../scene-artis';

/** Provide an interface for SceneArtis to export JSON containing scene information. */
export class SceneOperations extends Operations {
  /** @param sceneArtis Host scene */
  constructor (private readonly sceneArtis: SceneArtis) {
    super(sceneArtis);
  }

  /** Export the current active scene's JSON (shallow clone, without the ruler). Return undefined if no active scene is present. */
  exportScene (): spec.JSONScene | undefined {
    return this.sceneArtis.store.exportEntry();
  }

  /**
   * Export JSON with specified scenario by ID; return undefined if the target does not exist.
   * @param id ID of the scenario to be exported
   */
  exportSceneById (id: string): spec.JSONScene | undefined {
    return this.sceneArtis.store.exportEntry(id);
  }

  /**
   * Sort and extract the specified scenario JSON in order; return undefined on overflow.
   * @param index The scenario is in the SceneEditorStore with a zero-based index.
   */
  exportSceneByIndex (index: number): spec.JSONScene | undefined {
    const entry = this.sceneArtis.store.getMutableEntries()[index];

    return entry != null ? this.sceneArtis.store.exportEntry(entry.id) : undefined;
  }

  /** Export all scenarios in JSON format (ordered by store). */
  exportAllScenes (): spec.JSONScene[] {
    return this.sceneArtis.store.exportAll();
  }

  /** Export a snapshot that can be recovered to reproduce, preserving scene rulers and session states. */
  exportSnapshot (): SceneArtisReproduceInput {
    return this.sceneArtis.exportSnapshot();
  }
}
