import type { spec } from '../../shared';
import type { ArtisItem, SceneDataAssembler } from '../../core';
import type { RulerSceneData } from '../../core/types/page';

/** Remote URL, string, or JSONScene object. */
export type SceneSource = spec.JSONScene | string

/** A single scenario view with its safety zone, adaptability direction, and sampling frame. */
export type SceneView = {
  /** View dimensions [width, height]. */
  viewSize: [number, number];
  /** Safety zone for bleeding [top, bottom, left, right]. */
  safeArea?: [number, number, number, number];
  /** Adapt to direction. */
  direction?: 'x' | 'y';
  /** Sample frame frozen by gotoAndStop. */
  tick?: number;
  /** This view's editing ruler; defaults to an empty line, inheriting the reference line from the original scene. */
  ruler?: Partial<RulerSceneData>;
}

/** A single Galacean/effects product source, optionally with a list of view options. */
export type SceneSourceInput = {
  /** The Galacean/effects product JSON object or URL. */
  url: SceneSource;
  /** The editing ruler for the original scene, separate from the JSONScene for playback. */
  ruler?: Partial<RulerSceneData>;
  /** By default, this source yields only one original scene. */
  views?: SceneView[];
}

/**
 * @internal
 * Scenarios and runtime element assembly dependencies.
 */
export type SceneBuilderDeps = {
  /**
   * Convert an object or a remote address to JSONScene.
   * @param source JSON object or remote address
   */
  resolveScene: (source: SceneSource) => Promise<spec.JSONScene>;
  /**
   * Assemble an ArtisItem list on JSONScene.
   * @param scene Assembled JSON scenario
   * @param tick The optional time points before assembly are frozen.
   */
  assemble?: (scene: spec.JSONScene, tick?: number) => ArtisItem[] | Promise<ArtisItem[]>;
  /** No SceneDataAssembler is provided for assembly. */
  assembler?: SceneDataAssembler;
}
