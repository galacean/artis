import { BaseState } from './base-state';
import { OfficialStateId } from './types';
import {
  HandGizmoTool,
  MaskGizmoTool,
  MoveGizmoTool,
  ImageCutGizmoTool,
  ItemCreateGizmoTool,
  ImageExpandGizmoTool,
  SpriteTextEditGizmoTool,
} from '../../shared';

/**
 * @internal
 * Indicates the default element's movement and selection state.
 */
export class MoveState extends BaseState {
  /** Create a default state using the Move Tool. */
  constructor () {
    super(OfficialStateId.MOVE, '选择', MoveGizmoTool);
  }
}

/**
 * @internal
 * Indicates the state of using a hand tool to move the viewport.
 */
export class HandState extends BaseState {
  /** Create a view that simulates a pinch-to-move gesture. */
  constructor () {
    super(OfficialStateId.HAND, '抓手', HandGizmoTool);
  }
}

/** The entry point for the shape tool; the drawing session is managed by `ShapeEditMode`. @internal */
export class ShapeState extends BaseState {
  constructor () {
    super(OfficialStateId.SHAPE, '造型', MoveGizmoTool);
  }
}

/** The entry point for the pen tool; shared functionality for creating, editing nodes, and using the lasso tool. @internal */
export class PenState extends BaseState {
  constructor () {
    super(OfficialStateId.PEN, '钢笔', MoveGizmoTool);
  }
}

/**
 * @internal
 * Indicates the state of editing the image cropping area.
 */
export class ImageCutState extends BaseState {
  /** Create a state for isolating other interactions. */
  constructor () {
    super(OfficialStateId.IMAGE_CUT, '图片裁切', ImageCutGizmoTool);
    this.isolated = true;
  }
}

/**
 * @internal
 * Indicates the state of the image editing border expansion area.
 */
export class ImageExpandState extends BaseState {
  /** Create a border around the image to isolate other interactions. */
  constructor () {
    super(OfficialStateId.IMAGE_EXPAND, '图片扩边', ImageExpandGizmoTool);
    this.isolated = true;
  }
}

/**
 * @internal
 * Indicates the state of editing the text content of an image.
 */
export class ImageTextEditState extends BaseState {
  /** Create a state for image and text editing that isolates other interactions. */
  constructor () {
    super(OfficialStateId.IMAGE_TEXT_EDIT, '精准改字', SpriteTextEditGizmoTool);
    this.isolated = true;
  }
}

/**
 * @internal
 * Indicates the status of editing an image mask.
 */
export class ImageMaskState extends BaseState {
  /** Create a visual mask to isolate other interactions. */
  constructor () {
    super(OfficialStateId.IMAGE_MASK, '图片蒙版', MaskGizmoTool);
    this.isolated = true;
  }
}

/**
 * @internal
 * The state of elements created through canvas interaction.
 */
export class ItemCreateState extends BaseState {
  /** Create an interactive state using an element to create a Tool. */
  constructor () {
    super(OfficialStateId.ITEM_CREATE, '创建元素', ItemCreateGizmoTool);
  }
}

/**
 * @internal
 * Represents the interaction state of a general text editing session.
 */
export class TextEditState extends BaseState {
  /** Create a generic text editing state. */
  constructor () {
    super(OfficialStateId.TEXT_EDIT, '文字编辑', MoveGizmoTool);
  }
}

const OFFICIAL_STATE_FACTORIES: Record<OfficialStateId, () => BaseState> = {
  /** Create a move selection state. */
  [OfficialStateId.MOVE]: () => new MoveState(),
  /** Create a grip state. */
  [OfficialStateId.HAND]: () => new HandState(),
  /** Create a morphing state. */
  [OfficialStateId.SHAPE]: () => new ShapeState(),
  /** Create a pen state. */
  [OfficialStateId.PEN]: () => new PenState(),
  /** Create a picture cropping state. */
  [OfficialStateId.IMAGE_CUT]: () => new ImageCutState(),
  /** Create an image border state. */
  [OfficialStateId.IMAGE_EXPAND]: () => new ImageExpandState(),
  /** Create an image text editing state. */
  [OfficialStateId.IMAGE_TEXT_EDIT]: () => new ImageTextEditState(),
  /** Create a mask state for the image. */
  [OfficialStateId.IMAGE_MASK]: () => new ImageMaskState(),
  /** Create element state. */
  [OfficialStateId.ITEM_CREATE]: () => new ItemCreateState(),
  /** Create a generic text editing state. */
  [OfficialStateId.TEXT_EDIT]: () => new TextEditState(),
};

/**
 *
 * Create corresponding instances of the state based on their official state IDs in the order specified by the official state IDs.
 * @param ids Create the list of official status IDs.
 * @returns Create an official state instance in the order of input.
 */
export function createStatesByIds (ids: readonly OfficialStateId[]): BaseState[] {
  return ids.map(id => OFFICIAL_STATE_FACTORIES[id]());
}

/**
 *
 * Create an official state collection for Artis, with the option to choose between base and scenario variants.
 * @returns All official state instances.
 */
export function createDefaultStates (): BaseState[] {
  return createStatesByIds(Object.values(OfficialStateId));
}
