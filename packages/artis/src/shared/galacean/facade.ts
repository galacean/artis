/**
 * Artis allows Galacean runtime exports.
 */
import '@galacean/effects';
import type { spec } from '@galacean/effects';

export {
  spec,
  VFXItem,
  Player,
  math,
  Composition,
  EventEmitter,
  Engine,
  addItem,
  assertExist,
  asserts,
  SpriteComponent,
  ShapeComponent,
  TextComponent,
  FrameComponent,
  Texture,
  Transform,
  glContext,
  generateGUID,
  getStandardJSON,
  version as PlayerVersion,
  CompositionComponent,
  InputEventKey,
  AssetManager as EngineAssetManager,
  Animator as AnimatorComponent,
  Asset,
  BezierCurvePath,
  BinaryAsset,
  Camera as PlayerCamera,
  CameraController,
  Component,
  DataAsset,
  EffectComponent,
  EffectsPackage,
  Fake3DAnimationMode,
  Geometry,
  GraphInstance,
  InteractComponent,
  MouseButton,
  ParticleSystem,
  Plugin as AbstractPlugin,
  PositionConstraint,
  RandomValue,
  SerializationHelper,
  ShaderFactory,
  ShaderType,
  StateMachineNode,
  TextureSourceType,
  TimelineInstance,
  TrimPath,
  TrimmedPathResult,
  combineImageTemplate,
  createValueGetter,
  getDefaultTextureFactory,
  getGeometryByShape,
  getGeometryTriangles,
  getNodeDataClass,
  isAndroid,
  loadBinary,
  loadVideo,
  nodeDataClass,
  pluginLoaderMap,
  registerPlugin,
} from '@galacean/effects';
export type {
  BezierCurve, ColorCurve, EventEmitterListener, GeometryProps, MessageItem, Region,
  Scene, SceneLoadOptions, SceneRenderLevel, Texture2DSourceOptions, Texture2DSourceOptionsImage,
  TextureCubeSourceOptions, TextureCubeSourceOptionsImageMipmaps, TextureFactorySource2DFrom,
  TextureFactorySourceFrom, TextureOptionsBase, TextureSourceOptions, ValueGetter, Vector3Curve,
} from '@galacean/effects';
/** @hidden */
export type PositionConstraintData = spec.PositionConstraintData;
/** @hidden */
export type ModelCameraComponentData = spec.ModelCameraComponentData;

import '@galacean/effects-plugin-gui';

export { Control, UIControl } from '@galacean/effects-plugin-gui';
export type { ControlEvent } from '@galacean/effects-plugin-gui';

import '@galacean/effects-plugin-rich-text';

export {
  escape as escapeRichText,
  generateProgram,
  isRichText,
  lexer as lexRichText,
  RichTextComponent,
  richTextParser,
  version as RichTextVersion,
} from '@galacean/effects-plugin-rich-text';
export type { RichTextOptions } from '@galacean/effects-plugin-rich-text';

export {
  ModelMeshComponent,
  getDefaultEffectsGLTFLoader,
  version as ModelVersion,
} from '@galacean/effects-plugin-model';
export type { ModelLightComponentData } from '@galacean/effects-plugin-model';

import '@galacean/effects-plugin-multimedia';

export {
  VideoComponent,
  version as MultimediaVersion,
} from '@galacean/effects-plugin-multimedia';

export {
  SpineComponent,
  createSkeletonData,
  getAnimationDuration,
  getAnimationList,
  getAtlasFromBuffer,
  getSkeletonFromBuffer,
  getSkinList,
  getSpineVersion as getSpineFileVersion,
  getTextureOptions,
  version as SpineVersion,
} from '@galacean/effects-plugin-spine';
export type { SpineDataCache } from '@galacean/effects-plugin-spine';

export { FFDComponent, version as FFDVersion } from '@galacean/effects-plugin-ffd';
export type { Stats } from '@galacean/effects-plugin-stats';
