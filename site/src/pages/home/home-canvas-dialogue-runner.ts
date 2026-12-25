import type { MutableRefObject } from 'react';
import { spec } from '@galacean/artis';
import type { Artis as ArtisInstance } from '@galacean/artis';
import type { HomeCanvasMessages } from './home-canvas-scene';
import { homeCanvasDialogueActions, homeCanvasDialogueSteps } from './home-canvas-dialogue';
import type { HomeCanvasDialogueAction } from './home-canvas-dialogue';

export type HomeCanvasRuntime = {
  instance: ArtisInstance;
  effectId: string;
  effectPlaceholderId: string;
};

type DialogueStatus = 'idle' | 'understanding' | 'suggesting' | 'applying' | 'applied';

export async function runHomeCanvasDialogue(
  runtime: HomeCanvasRuntime,
  currentRuntime: MutableRefObject<HomeCanvasRuntime | undefined>,
  canvasSize: [number, number],
  messages: HomeCanvasMessages,
  setDialogueStatus: (status: DialogueStatus) => void,
  setVisibleMessageCount: (count: number) => void,
  setTypingVisible: (visible: boolean) => void,
  animationFrame: MutableRefObject<number | undefined>,
  animationCancel: MutableRefObject<(() => void) | undefined>,
): Promise<void> {
  for (const [index, step] of homeCanvasDialogueSteps.entries()) {
    if (currentRuntime.current?.instance !== runtime.instance) {
      return;
    }
    setDialogueStatus(step.status);
    setVisibleMessageCount(index + 1);
    setTypingVisible(step.typing);
    if (step.waitAfterMs > 0) {
      await waitForCanvasStep(step.waitAfterMs);
    }
    const action = step.action ? homeCanvasDialogueActions[step.action] : undefined;

    if (
      action &&
      !(await applyHomeCanvasRound(
        runtime,
        currentRuntime,
        canvasSize,
        messages,
        action,
        animationFrame,
        animationCancel,
      ))
    ) {
      return;
    }
  }

  if (currentRuntime.current?.instance === runtime.instance) {
    runtime.instance.operations.playEffectsItem(runtime.effectId);
  }
}

async function applyHomeCanvasRound(
  runtime: HomeCanvasRuntime,
  currentRuntime: MutableRefObject<HomeCanvasRuntime | undefined>,
  canvasSize: [number, number],
  messages: HomeCanvasMessages,
  action: HomeCanvasDialogueAction,
  animationFrame: MutableRefObject<number | undefined>,
  animationCancel: MutableRefObject<(() => void) | undefined>,
): Promise<boolean> {
  if (canvasSize[0] < 1 || currentRuntime.current?.instance !== runtime.instance) {
    return false;
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (action.type === 'text') {
    const compact = canvasSize[0] < 560;
    const target = action.position[compact ? 'compact' : 'desktop'];
    const textStyle = {
      color: action.color,
      textAlign: spec.TextAlignment.right,
      width: canvasSize[0] * action.width[compact ? 'compact' : 'desktop'],
    };

    if (reducedMotion) {
      await runtime.instance.item.updateTextContent(action.itemId, {
        text: messages[action.textKey],
        ...textStyle,
      });
      if (currentRuntime.current?.instance !== runtime.instance) {
        return false;
      }
      runtime.instance.item.updateItemTransform(action.itemId, {
        position: [target[0] * canvasSize[0], target[1] * canvasSize[1]],
      });

      return true;
    }

    await runtime.instance.item.updateTextContent(action.itemId, { text: messages[action.textKey] });
    if (currentRuntime.current?.instance !== runtime.instance) {
      return false;
    }
    await waitForCanvasStep(action.revealDelayMs);
    await runtime.instance.item.updateTextContent(action.itemId, textStyle);
    if (currentRuntime.current?.instance !== runtime.instance) {
      return false;
    }

    return animateHomeCanvasItem(
      runtime,
      currentRuntime,
      action.itemId,
      [target[0] * canvasSize[0], target[1] * canvasSize[1]],
      canvasSize,
      animationFrame,
      animationCancel,
      action.durationMs,
      0,
      undefined,
    );
  }

  if (action.type === 'replace-image') {
    return runtime.instance.item
      .updateSpriteImage(action.itemId, action.url)
      .then(() => currentRuntime.current?.instance === runtime.instance);
  }

  if (reducedMotion) {
    runtime.instance.item.updateItemTransform(action.itemId, {
      position: [canvasSize[0] * action.position[0], canvasSize[1] * action.position[1]],
      rotation: action.rotationDegrees,
    });

    return currentRuntime.current?.instance === runtime.instance;
  }

  const image = runtime.instance.item.findPlayerItemById(action.itemId);
  const effectPlaceholder = runtime.instance.item.findPlayerItemById(runtime.effectPlaceholderId);

  if (!image || !effectPlaceholder || image.transform.size.x <= 0 || image.transform.size.y <= 0) {
    return false;
  }
  const imageScale = Math.min(
    (effectPlaceholder.transform.size.x * action.fitScale[0]) / image.transform.size.x,
    (effectPlaceholder.transform.size.y * action.fitScale[1]) / image.transform.size.y,
  );
  const imagePosition: [number, number] = [canvasSize[0] * action.position[0], canvasSize[1] * action.position[1]];

  if (
    !(await animateHomeCanvasItem(
      runtime,
      currentRuntime,
      action.itemId,
      imagePosition,
      canvasSize,
      animationFrame,
      animationCancel,
      action.durationMs,
      0,
      [imageScale, imageScale],
    ))
  ) {
    return false;
  }
  await waitForCanvasStep(action.rotationDelayMs);
  if (currentRuntime.current?.instance !== runtime.instance) {
    return false;
  }

  return animateHomeCanvasItem(
    runtime,
    currentRuntime,
    action.itemId,
    imagePosition,
    canvasSize,
    animationFrame,
    animationCancel,
    action.durationMs,
    action.rotationDegrees,
  );
}

function waitForCanvasStep(duration: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, duration));
}

function animateHomeCanvasItem(
  runtime: HomeCanvasRuntime,
  currentRuntime: MutableRefObject<HomeCanvasRuntime | undefined>,
  itemId: string,
  targetPosition: [number, number],
  canvasSize: [number, number],
  animationFrame: MutableRefObject<number | undefined>,
  animationCancel: MutableRefObject<(() => void) | undefined>,
  duration: number,
  targetRotationDegrees = 0,
  targetScale?: [number, number],
): Promise<boolean> {
  const item = runtime.instance.item.findPlayerItemById(itemId);
  const itemData = runtime.instance.item.getArtisItem(itemId);
  const effectPlaceholder = runtime.instance.item.findPlayerItemById(runtime.effectPlaceholderId);

  if (!item || !itemData || !effectPlaceholder) {
    return Promise.resolve(false);
  }

  const unitsPerPixel = effectPlaceholder.transform.size.x / canvasSize[0];
  const startPosition = item.transform.position;
  const startRotation = item.transform.rotation.clone();
  const startScale = item.transform.scale.clone();
  const startTime = performance.now();
  const startX = startPosition.x;
  const startY = startPosition.y;
  const startZ = startPosition.z;
  const positionDeltaX = (targetPosition[0] - itemData.property.position[0]) * unitsPerPixel;
  const positionDeltaY = -(targetPosition[1] - itemData.property.position[1]) * unitsPerPixel;
  const targetRotation = (targetRotationDegrees * Math.PI) / 180;

  return new Promise(resolve => {
    let settled = false;
    let fallbackTimer: number | undefined;
    const finish = (completed: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      animationCancel.current = undefined;
      if (fallbackTimer !== undefined) {
        window.clearTimeout(fallbackTimer);
      }
      if (animationFrame.current !== undefined) {
        window.cancelAnimationFrame(animationFrame.current);
        animationFrame.current = undefined;
      }
      if (completed) {
        // Commit through the public API after restoring the preview's starting transform.
        item.transform.setPosition(startX, startY, startZ);
        item.transform.setRotation(startRotation.x, startRotation.y, startRotation.z);
        item.transform.setScale(startScale.x, startScale.y, startScale.z);
        runtime.instance.item.updateItemTransform(itemId, {
          position: targetPosition,
          ...(targetRotationDegrees === 0 ? {} : { rotation: targetRotationDegrees }),
          ...(targetScale === undefined ? {} : {
            scale: [
              itemData.property.scale[0] * targetScale[0] / startScale.x,
              itemData.property.scale[1] * targetScale[1] / startScale.y,
            ] as [number, number],
          }),
        });
      }
      resolve(completed);
    };
    const step = (now: number): void => {
      if (currentRuntime.current?.instance !== runtime.instance) {
        finish(false);

        return;
      }

      const progress = Math.min(1, (now - startTime) / duration);
      const easedProgress = 1 - (1 - progress) ** 3;

      item.transform.setPosition(
        startX + positionDeltaX * easedProgress,
        startY + positionDeltaY * easedProgress,
        startZ,
      );
      if (targetRotationDegrees !== 0) {
        item.transform.setRotation(
          startRotation.x,
          startRotation.y,
          startRotation.z + (targetRotation - startRotation.z) * easedProgress,
        );
      }
      if (targetScale) {
        item.transform.setScale(
          startScale.x + (targetScale[0] - startScale.x) * easedProgress,
          startScale.y + (targetScale[1] - startScale.y) * easedProgress,
          startScale.z,
        );
      }
      if (progress < 1) {
        animationFrame.current = window.requestAnimationFrame(step);
      } else {
        finish(true);
      }
    };

    animationCancel.current = () => finish(false);
    animationFrame.current = window.requestAnimationFrame(step);
    fallbackTimer = window.setTimeout(() => step(performance.now()), duration + 100);
  });
}
