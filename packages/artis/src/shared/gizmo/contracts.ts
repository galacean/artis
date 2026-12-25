import type {
  LayoutInfo,
  FrameLayoutItem,
  AutoLayoutConfig,
  GizmoActionEvent,
  GizmoTextInputEvent,
  GizmoVideoPlayEvent,
  LoadingManagerChange,
  FrameAutoLayoutResult,
  FrameAutoLayoutOptions,
  GizmoPlacementChangeEvent,
  GizmoSelectionActionEvent,
  GizmoSpriteTextClickEvent,
  GizmoTransformActionEvent,
  GizmoItemCreateActionEvent,
  GizmoFrameRefreshChildrenEvent,
} from '@galacean/effects-plugin-editor-gizmo';

/**
 * The Artis depends on the Gizmo operation event fields.
 * This file uses `Pick` to check upstream fields, and emits a warning during compilation when the Gizmo version is outdated.
 * @internal
 */
export type ArtisGizmoActionContract = Pick<GizmoActionEvent, 'source'>
/** @internal The minimum field contract between the Artis and Gizmo transformation events. */
export type ArtisGizmoTransformActionContract = Pick<
  GizmoTransformActionEvent,
  'source' | 'transformType' | 'itemIds' | 'autoLayoutChange'
>
/** @internal The minimum field contract between the Artis selection event and the Gizmo selection event. */
export type ArtisGizmoSelectionActionContract = Pick<
  GizmoSelectionActionEvent,
  'source' | 'selectedIds' | 'oldSelectedIds'
>
/** @internal Minimum field contract between the Artis and Gizmo elements. */
export type ArtisGizmoItemCreateActionContract = Pick<
  GizmoItemCreateActionEvent,
  'source' | 'createInfo' | 'canceled'
>
/** @internal The minimum field contract between the Artis and Gizmo Frame event for the refresh event. */
export type ArtisGizmoFrameRefreshChildrenContract = Pick<
  GizmoFrameRefreshChildrenEvent,
  'source' | 'frameId'
>
/** @internal The minimum field contract between the Artis text input event and the Gizmo text input event. */
export type ArtisGizmoTextInputContract = Pick<
  GizmoTextInputEvent,
  'source' | 'itemId' | 'text' | 'fontFamily'
>
/** @internal Minimum field contract between the video playback events of Artis and Gizmo. */
export type ArtisGizmoVideoPlayContract = Pick<
  GizmoVideoPlayEvent,
  'source' | 'id' | 'time'
>
/** @internal Minimum field contract between the click events of Artis and Gizmo SpriteText. */
export type ArtisGizmoSpriteTextClickContract = Pick<
  GizmoSpriteTextClickEvent,
  'source' | 'info'
>
/** @internal The minimum field contract between the Artis and Gizmo elements during the event of moving into the Frame. */
export type ArtisGizmoMoveInContract = Pick<
  Extract<GizmoPlacementChangeEvent, { type: 'moveIn' }>,
  'source' | 'type' | 'itemIds' | 'targetFrameId'
>
/** @internal The minimum field contract between the Artis and Gizmo elements during the transition from one Frame to another. */
export type ArtisGizmoMoveOutContract = Pick<
  Extract<GizmoPlacementChangeEvent, { type: 'moveOut' }>,
  'source' | 'type' | 'itemIds' | 'originalFrameId'
>
/** @internal The minimum field contract between Artis and Gizmo Group elements. */
export type ArtisGizmoDetachGroupChildrenContract = Pick<
  Extract<GizmoPlacementChangeEvent, { type: 'detachGroupChildren' }>,
  'source' | 'type' | 'groupId' | 'itemIds' | 'originalFrameId'
>
/** @internal The minimum field contract between the loading events of Artis and Gizmo. */
export type ArtisLoadingManagerChangeContract = Pick<
  LoadingManagerChange,
  'ids' | 'addedIds' | 'removedIds'
>
/** @internal The minimum field contract between Artis and Gizmo Frame components. */
export type ArtisFrameLayoutItemContract = Pick<
  FrameLayoutItem,
  'id' | 'box' | 'row' | 'column'
>
/** @internal The minimum field contract between Artis and Gizmo Frame Auto Layout options. */
export type ArtisFrameAutoLayoutOptionsContract = Pick<
  FrameAutoLayoutOptions,
  'padding' | 'gap' | 'config'
>
/** @internal The minimum field contract between Artis and Gizmo Frame's auto-layout results. */
export type ArtisFrameAutoLayoutResultContract = Pick<
  FrameAutoLayoutResult,
  'items' | 'size'
>
/** @internal The minimum field contract between Artis and Gizmo auto-layout configurations. */
export type ArtisAutoLayoutConfigContract = Pick<
  AutoLayoutConfig,
  'maxRowWidth' | 'maxRowCount'
>
/** @internal The minimum field contract between Artis and Gizmo layouts. */
export type ArtisLayoutInfoContract = Pick<
  LayoutInfo,
  'row' | 'column' | 'position'
>
