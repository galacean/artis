/**
 * Galacean depends on Artis internal implementation forwarding exports.
 * This is not an API documentation entry for Artis.
 */
export {
  Ray, Box2, Euler, EulerOrder, Line2, Line3, Plane, Circle, Matrix4, Vector2,
  Vector3, RayCaster, Quaternion, GizmoManager, FrameLayoutMode, LoadingTextTipType,
  DEG2RAD, RAD2DEG, ItemCreateType, clamp, getAngleByVectors, ShapeEditMode, PenEditMode,
  getVector2Angle, getAbsMaxIndex, roundNumber, isEqual, getBoxByNormalizeBox,
  getNormalizeBoxByBoxes, iconConfig, maskConfig, loadingConfig, imageCutConfig, rulerConfig,
  itemCreateConfig, imageExpandConfig, selectionSnapConfig, spriteTextEditConfig, resizeSelectionConfig,
  selectionPreviewConfig, viewportNavigationConfig, viewportOverlayConfig, spec, generateGUID,
  assertExist, addItem, asserts,
  // Custom tools use the root package to re-use runtime foundation Gizmo and configuration contract.
  Gizmo, GizmoTool, MoveGizmoTool, defineConfig,
  Composition, VFXItem, DefaultVFXItems, SpriteComponent, ShapeComponent, RichTextDocument, RichTextEditMode, richTextParser,
} from '../shared';
export type { EditMode, GizmoOwner, MaskConfig } from '../shared';

// Effects objects and contracts that document hosts use alongside Artis.
export {
  AbstractPlugin, AnimatorComponent, Asset, BezierCurvePath, BinaryAsset, CameraController,
  Component, CompositionComponent, DataAsset, EffectComponent, EffectsPackage, Engine,
  EngineAssetManager, Fake3DAnimationMode, Geometry, GraphInstance, InputEventKey, InteractComponent,
  MouseButton, ParticleSystem, Player, PlayerCamera, PlayerVersion, PositionConstraint, RandomValue,
  SerializationHelper, ShaderFactory, ShaderType, StateMachineNode, TextComponent, Texture,
  TextureSourceType, TimelineInstance, Transform, TrimPath, TrimmedPathResult, combineImageTemplate,
  createValueGetter, getDefaultTextureFactory, getGeometryByShape, getGeometryTriangles,
  getNodeDataClass, getStandardJSON, glContext, isAndroid, loadBinary, loadVideo, math as EffectsMath,
  nodeDataClass, pluginLoaderMap, registerPlugin,
} from '../shared/galacean';
export type {
  BezierCurve, ColorCurve, EventEmitterListener, GeometryProps, MessageItem, PositionConstraintData,
  Region, Scene, SceneLoadOptions, SceneRenderLevel, Texture2DSourceOptions, Texture2DSourceOptionsImage,
  TextureCubeSourceOptions, TextureCubeSourceOptionsImageMipmaps, TextureFactorySource2DFrom,
  TextureFactorySourceFrom, TextureOptionsBase, TextureSourceOptions, ValueGetter, Vector3Curve,
} from '../shared/galacean';

export {
  FFDComponent, FFDVersion, ModelMeshComponent, ModelVersion, MultimediaVersion, RichTextComponent,
  RichTextVersion, SpineComponent, SpineVersion, VideoComponent, createSkeletonData, escapeRichText,
  generateProgram, getAnimationDuration, getAnimationList, getAtlasFromBuffer,
  getDefaultEffectsGLTFLoader, getSkeletonFromBuffer, getSkinList, getSpineFileVersion,
  getTextureOptions, isRichText, lexRichText, loadGalaceanStatsPlugin,
} from '../shared/galacean';
export type { ModelCameraComponentData, ModelLightComponentData, RichTextOptions, SpineDataCache, Stats } from '../shared/galacean';

export {
  CrystalLatticeGizmo, CurveGizmo, FFDWireframeGizmo, GizmoViewportUtils, GradientGizmo, HandGizmoTool,
  ItemCreateGizmoTool, PenGizmo, RulerGizmo, ShapeModelGizmo, TextEditMode, cloneGeometry,
  crystalLatticeConfig, curveConfig, ffdWireframeConfig, findMotionPaths, getGradientPaint,
  getPlayerItemById, getShapeRenderBounds, gradientConfig, ndcSizeToViewSize, penConfig,
  shapeConfig, transformHandlesConfig, version as EditorGizmoVersion,
} from '../shared/gizmo';
export type {
  GeometryGizmoHost, GizmoActionLifecycleEvent, GizmoItemCreateInfo, PenPathData, Point3,
  RulerActionEvent, RulerGuides, ShapeDrawingActionEvent, ShapePrimitive,
} from '../shared/gizmo';
