import {
  ItemCreateType,
  FrameLayoutMode,
  Vector2,
  Vector3,
  ShapeEditMode,
  PenEditMode,
  toColor,
} from '../../../shared';
import type {
  EditMode,
  ShapeCreationProperties,
  ShapeDrawingActionEvent,
  ShapeGeometry,
  GizmoItemCreateInfo,
  GizmoItemCreateActionEvent,
} from '../../../shared';
import type { ItemCreateCommand } from '../../command';
import { ArtisItemType, buildItemSchemaByCreateType, scalePenPath } from '../../item';
import type { GeometryStyle, ItemSchema, PenItemSchema, ShapeDefinition, ShapeItemSchema } from '../../types';
import type { CommandBindingContext, CommandBindingFactory } from '../gizmo-command-binder';

/**
 * Create a Data Assembly for Gizmo using the Item Schema and complete the ID translation within the Frame children boundary.
 * @param context provide translation capability from instanceId to elementId.
 * @param createInfo Gizmo generates the discriminant joint data.
 * @returns Schema accepted by item.create; undefined for NONE type
 */
function buildGizmoItemCreateSchema (
  context: CommandBindingContext,
  createInfo: GizmoItemCreateInfo,
): ItemSchema | undefined {
  switch (createInfo.type) {
    case ItemCreateType.FRAME:
      return {
        type: ArtisItemType.FRAME,
        id: createInfo.id,
        name: '画板',
        property: {
          position: [...createInfo.info.position],
          width: createInfo.info.size[0],
          height: createInfo.info.size[1],
          layoutMode: FrameLayoutMode.FREE,
          children: createInfo.info.children.map(id => context.itemService.toElementId(id)),
        },
      };
    case ItemCreateType.RICH_TEXT:
    case ItemCreateType.TEXT:
      return buildItemSchemaByCreateType(
        createInfo.type,
        createInfo.info?.position ?? createInfo.position,
        createInfo.id,
        createInfo.info?.width,
      );
    case ItemCreateType.IMAGE_GENERATOR:
    case ItemCreateType.VIDEO_GENERATOR:
      return buildItemSchemaByCreateType(createInfo.type, createInfo.position, createInfo.id);
    case ItemCreateType.NONE:
      return undefined;
  }
}

/**
 * Select the item actually created by the command, translating elementId back to Selection's instanceId.
 * @param context Provides Selection and ID translation services
 * @param command The command to create a real ID has been executed and synchronized to capture the ID.
 */
function selectCreatedItem (context: CommandBindingContext, command: ItemCreateCommand): void {
  const createdId = command.createdIds[0];

  if (createdId) {
    context.editor2D.getSelection().setSelectedItems([context.itemService.toVfxItemId(createdId)]);
  }
}

/**
 * Notify the upper layer of the result of Gizmo creation, taking the final width and position into account.
 * @param context Provide an export for the completion notification creation.
 * @param createInfo Gizmo's final creation information.
 */
function notifyItemCreated (context: CommandBindingContext, createInfo: GizmoItemCreateInfo): void {
  const textInfo = createInfo.type === ItemCreateType.TEXT || createInfo.type === ItemCreateType.RICH_TEXT ? createInfo.info : undefined;

  context.notifyItemCreated({
    type: createInfo.type,
    position: textInfo?.position ?? createInfo.position,
    id: createInfo.id,
    width: textInfo?.width,
  });
}

/**
 * @internal
 * For fixed-width Text, the first valid drag immediately calls beginInteraction to create the real item and enter editing mode,
 * Subsequent frames update the same command. `mouseup` only pushes the final `schema` to History. Frame and pure click create a new commit once.
 * @param context The Artis service context is required for the command binding.
 * @returns Manages event handlers for lifecycle events during interactive command creation.
 */
export const createItemCreateCommandBinding: CommandBindingFactory = context => {
  let interactiveCommand: ItemCreateCommand | undefined;

  return {
    /**
     * Start an interactive command for fixed-width text and select a new instance.
     * @param event The actionstart event with the first valid create geometry action.
     */
    actionstart: event => {
      const createInfo = (event as GizmoItemCreateActionEvent).createInfo;

      if (createInfo.type !== ItemCreateType.TEXT && createInfo.type !== ItemCreateType.RICH_TEXT) {
        return;
      }
      const schema = buildGizmoItemCreateSchema(context, createInfo);

      if (!schema) {
        return;
      }
      interactiveCommand = context.commandService.beginInteraction('item.create', { schemas: schema });
      selectCreatedItem(context, interactiveCommand);
    },
    /**
     * Use the latest drag-and-drop geometry to update the same text.
     * @param event carry the `actionupdate` event for the current created geometry
     */
    actionupdate: event => {
      if (!interactiveCommand) {
        return;
      }
      const createInfo = (event as GizmoItemCreateActionEvent).createInfo;
      const schema = buildGizmoItemCreateSchema(context, createInfo);

      if (schema) {
        interactiveCommand.updateInteractive(schema);
      }
    },
    /**
     * End or cancel the creation of the interaction, reduce the final Schema to a history record, and notify the upper layer.
     * @param event carry cancellation status and final creation information with the actioncommit event
     */
    actioncommit: event => {
      const createEvent = event as GizmoItemCreateActionEvent;

      // 1. Rollback the creation of elements when interaction is canceled, and end any possible open text editing session.
      if (createEvent.canceled === true) {
        if (interactiveCommand) {
          context.commandService.cancelInteraction();
          interactiveCommand = undefined;
        }

        return;
      }

      // 2. Converge the final Gizmo geometry to a Schema; no history is recorded for types that are not creatable.
      const { createInfo } = createEvent;
      const schema = buildGizmoItemCreateSchema(context, createInfo);

      if (!schema) {
        return;
      }

      // 3. Interact with the text submission command. For other types, execute a new create command. Ensure that the real instance is selected uniformly.
      if (interactiveCommand) {
        interactiveCommand.updateInteractive(schema);
        context.commandService.endInteraction();
        selectCreatedItem(context, interactiveCommand);
        interactiveCommand = undefined;
      } else {
        const command = context.commandService.execute('item.create', { schemas: schema });

        selectCreatedItem(context, command);
      }
      // 4. Switch to the next tool state and publish a completion notification. Ensure that the observer sees the final Schema.
      if (createInfo.type === ItemCreateType.FRAME) {
        context.enterMoveState();
      } else if (createInfo.type === ItemCreateType.TEXT || createInfo.type === ItemCreateType.RICH_TEXT) {
        context.enterMoveState();
        context.beginCreatedTextEditing();
      }
      notifyItemCreated(context, createInfo);
    },
    /** Cancel uncommitted text-creation interactions during disposal to avoid orphan items and lingering editing state. */
    dispose: () => {
      if (interactiveCommand) {
        context.commandService.cancelInteraction();
        interactiveCommand = undefined;
      }
    },
  };
};

/** Gizmo has parsed the coverage and pen closure states of the shapes, and integrates the overall opacity into the colors of each shape when persisting. */
function geometryCreationStyle (properties: ShapeCreationProperties | undefined, unit: number): Partial<GeometryStyle> {
  // Support legacy Gizmo events that do not carry a style by using the element's default value.
  if (!properties) { return {}; }
  const { fillEnabled, fillColor, strokeEnabled, strokeColor, strokeWidth, opacity, ...strokeOptions } = properties;
  const color = (rgba: number): GeometryStyle['fill'] => {
    const { r, g, b, a } = toColor(rgba);

    return [r * 255, g * 255, b * 255, a * opacity];
  };

  return {
    fill: fillEnabled ? color(fillColor) : null,
    stroke: strokeEnabled ? color(strokeColor) : null,
    strokeWidth: strokeWidth / unit,
    ...strokeOptions,
  };
}

/** The rounded rectangle represents the length, while the roundness of polygons and stars is the ratio. */
function shapeDefinition (geometry: ShapeGeometry, unit: number): ShapeDefinition {
  const { shapeType: type, roundness, pointCount, innerRadius, outerRadius, innerRoundness, outerRoundness } = geometry;

  switch (type) {
    case 'rect': return { type, roundness: (roundness ?? 0) / unit };
    case 'ellipse': return { type };
    case 'polygon': return { type, pointCount: pointCount ?? 6, roundness };
    case 'star': return {
      type, pointCount: pointCount ?? 5, innerRoundness, outerRoundness,
      innerRadiusRatio: innerRadius !== undefined && outerRadius !== undefined && outerRadius > 0 ? innerRadius / outerRadius : 0.5,
    };
  }
}

/** Convert Gizmo's runtime coordinates to persistent design pixels. */
function geometryCreationSchema (
  interaction: CommandBindingContext['interactionService'],
  event: ShapeDrawingActionEvent,
): ShapeItemSchema | PenItemSchema | undefined {
  const { create } = event;

  if (!create) { return; }
  const unit = interaction.getWorldSizeByPixelSize(new Vector2(1, 1)).x;
  const style = geometryCreationStyle(create.properties, unit);
  const center = create.kind === 'shape' ? create.geometry.center : create.path.points[0] ?? { x: 0, y: 0 };
  const position = interaction.getPixelPositionByViewPoint(interaction.projectPoint(new Vector3(center.x, center.y, 0))).toArray();

  if (create.kind === 'shape') {
    const { geometry } = create;
    const radius = geometry.radius ?? geometry.outerRadius;
    const diameter = radius === undefined ? undefined : radius * 2;

    return {
      type: ArtisItemType.SHAPE,
      property: {
        ...style, position, shape: shapeDefinition(geometry, unit),
        width: Math.max(1, (diameter ?? geometry.width) / unit),
        height: Math.max(1, (diameter ?? geometry.height) / unit),
      },
    };
  }
  const path = scalePenPath({ ...create.path, points: create.path.points.map(point => ({ x: point.x - center.x, y: point.y - center.y })) }, 1 / unit);
  const xs = path.points.map(point => point.x);
  const ys = path.points.map(point => point.y);

  return { type: ArtisItemType.PEN, property: { ...style, position, path,
    width: Math.max(1, Math.max(0, ...xs) - Math.min(0, ...xs)), height: Math.max(1, Math.max(0, ...ys) - Math.min(0, ...ys)) } };
}

/** @internal Shape creation and pen editing share session validation, commit, and cancellation; node editing writes history only on commit. */
export const createGeometryCommandBinding: CommandBindingFactory = context => {
  let active: { mode: EditMode; id: number; command?: ItemCreateCommand } | undefined;
  const matches = (event: ShapeDrawingActionEvent) => active?.mode === context.editor2D.getActiveEditMode() && active.id === event.sessionId;
  const cancel = () => {
    const command = active?.command;

    active = undefined;
    if (command) { context.commandService.cancelInteraction(); }
  };
  const finish = (event: ShapeDrawingActionEvent) => {
    const mode = context.editor2D.getActiveEditMode();

    if (mode instanceof ShapeEditMode) {
      if (event.finish !== false) { context.editor2D.resetEditMode(); }
    } else if (mode instanceof PenEditMode) {
      if (event.finish === true) { context.editor2D.resetEditMode(); } else if (event.canceled !== true && event.phase !== 'cancel') {
        if (event.continueCreate === true) { mode.restartCreate(); } else if (event.create) { mode.enterEdit(); }
      }
    }
  };

  return {
    actionstart: raw => {
      const event = raw as ShapeDrawingActionEvent;
      const schema = event.edit ? undefined : geometryCreationSchema(context.interactionService, event);

      if ((!schema && !event.edit) || matches(event)) { return; }
      cancel();
      active = { mode: context.editor2D.getActiveEditMode(), id: event.sessionId,
        command: schema ? context.commandService.beginInteraction('item.create', { schemas: schema }) : undefined };
    },
    actionupdate: raw => {
      const event = raw as ShapeDrawingActionEvent;

      if (!matches(event) || !active?.command) { return; }
      const schema = geometryCreationSchema(context.interactionService, event);

      if (schema) { active.command.updateInteractive(schema); }
    },
    actioncommit: raw => {
      const event = raw as ShapeDrawingActionEvent;

      // When idle, the right-click/Enter action exits the node editing mode without creating a path transaction.
      if (event.edit && event.sessionId === 0 && event.canceled === true && event.finish === true
        && context.editor2D.getGizmoManager().get('pen') === event.source) {
        finish(event);

        return;
      }
      if (!matches(event)) { return; }
      if (event.canceled === true || event.phase === 'cancel') {
        cancel();
        finish(event);

        return;
      }
      if (event.edit) {
        active = undefined;
        const itemId = context.itemService.toElementId(event.edit.itemId);
        const unit = context.interactionService.getWorldSizeByPixelSize(new Vector2(1, 1)).x;

        context.commandService.execute('item.updateProperty', { itemId, property: { path: scalePenPath(event.edit.path, 1 / unit) } });
        context.itemService.syncItemTransform(itemId);
        finish(event);

        return;
      }
      const schema = geometryCreationSchema(context.interactionService, event);
      const command = active?.command;

      if (!schema || !command) { return; }
      command.updateInteractive(schema);
      active = undefined;
      context.commandService.endInteraction();
      const ids = command.createdIds;

      context.editor2D.getSelection().setSelectedItems(ids.map(id => context.itemService.toVfxItemId(id)));
      finish(event);
      context.emit('item.geometryCreate', {
        type: schema.type,
        id: ids[0],
        position: schema.property.position,
        width: schema.property.width,
      });
    },
    dispose: cancel,
  };
};
