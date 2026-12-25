import { useEffect, useRef, useState } from 'react';
import { useTheme } from '@galacean/docs-site';
import { Artis, gizmoConfig, isEffectsItem, loadingConfig } from '@galacean/artis';
import type { Artis as ArtisInstance } from '@galacean/artis';
import {
  createHomeItems,
  getEffectContentPositionOffset,
  getThemeBackground,
  getThemeEffects,
  getEffectContentFitScale,
} from './home-canvas-scene';
import type { HomeCanvasMessages } from './home-canvas-scene';
import type { HomeCanvasDialogueStatus } from './home-canvas-dialogue';
import { runHomeCanvasDialogue } from './home-canvas-dialogue-runner';
import type { HomeCanvasRuntime } from './home-canvas-dialogue-runner';

type CanvasStatus = 'loading' | 'ready' | 'error';
type DialogueStatus = 'idle' | HomeCanvasDialogueStatus;
export function useHomeCanvas(messages: HomeCanvasMessages) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<CanvasStatus>('loading');
  const [dialogueStatus, setDialogueStatus] = useState<DialogueStatus>('idle');
  const [visibleMessageCount, setVisibleMessageCount] = useState(0);
  const [typingVisible, setTypingVisible] = useState(false);
  const [dialogueStarted, setDialogueStarted] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const { resolved: theme } = useTheme();
  const [canvasSize, setCanvasSize] = useState<[number, number]>([0, 0]);
  const [canvasGeneration, setCanvasGeneration] = useState(0);
  const dialogueStartedRef = useRef(false);
  const preserveStageOnResetRef = useRef(false);
  const dialogueTimersRef = useRef<number[]>([]);
  const animationFrameRef = useRef<number | undefined>(undefined);
  const animationCancelRef = useRef<(() => void) | undefined>(undefined);
  const canvasRuntimeRef = useRef<HomeCanvasRuntime | undefined>(undefined);

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }
    const updateSize = (): void => {
      const nextSize: [number, number] = [Math.round(container.clientWidth), Math.round(container.clientHeight)];

      setCanvasSize(currentSize =>
        currentSize[0] === nextSize[0] && currentSize[1] === nextSize[1] ? currentSize : nextSize,
      );
    };
    const observer = new ResizeObserver(updateSize);

    observer.observe(container);
    updateSize();

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let disposed = false;
    let instance: ArtisInstance | undefined;
    let instanceReleased = false;
    const container = containerRef.current;

    if (!container) {
      return;
    }
    if (canvasSize[0] < 1 || canvasSize[1] < 1) {
      return;
    }
    const effects = getThemeEffects(theme);
    const activeEffect = effects[Math.floor(Math.random() * effects.length)];

    if (!preserveStageOnResetRef.current) {
      setStatus('loading');
    }
    void Promise.resolve()
      .then(async () => {
        if (disposed || !container.isConnected || container.clientWidth < 1 || container.clientHeight < 1) {
          return;
        }

        instance = new Artis(container, {
          background: getThemeBackground(theme),
          enableHistory: true,
          gizmoConfigs: [gizmoConfig(loadingConfig, { loadingFragment: false })],
        });

        await instance.run({ items: createHomeItems(theme, messages, activeEffect, canvasSize) });

        if (disposed) {
          instance.dispose();
          instanceReleased = true;

          return;
        }

        const activeInstance = instance;

        activeInstance.setBackground(getThemeBackground(theme));
        const effectItem = activeInstance.item.getArtisItem(activeEffect.id);

        if (!isEffectsItem(effectItem) || effectItem.subCompositionItemId === '') {
          throw new Error(`Unable to resolve the loaded effect item: ${activeEffect.id}`);
        }
        const effectRoot = activeInstance.item.findPlayerItemById(effectItem.subCompositionItemId);

        if (!effectRoot) {
          throw new Error(`Unable to resolve the effect composition: ${activeEffect.id}`);
        }
        const effectPlaceholder = activeInstance.item.findPlayerItemById(effectItem.vfxItemId);

        if (!effectPlaceholder) {
          throw new Error(`Unable to resolve the effect placeholder: ${activeEffect.id}`);
        }
        const contentScale = getEffectContentFitScale(activeEffect.previewSize, canvasSize);
        const [offsetX, offsetY] = getEffectContentPositionOffset(activeEffect.contentPosition, canvasSize);
        const effectRootScale = effectRoot.transform.scale;

        effectRoot.transform.setScale(
          effectRootScale.x * contentScale,
          effectRootScale.y * contentScale,
          effectRootScale.z * contentScale,
        );
        const effectRootPosition = effectRoot.transform.position;

        effectRoot.transform.setPosition(
          effectRootPosition.x + (offsetX * effectPlaceholder.transform.size.x) / canvasSize[0],
          effectRootPosition.y - (offsetY * effectPlaceholder.transform.size.y) / canvasSize[1],
          effectRootPosition.z,
        );
        const storeItemNames = new Set(
          activeInstance.operations
            .getItemSchemas()
            .map(schema => schema.name)
            .filter((name): name is string => typeof name === 'string' && name.length > 0),
        );
        const effectChildNames = activeInstance.operations
          .getEffectsChildren(activeEffect.id)
          .map(item => item.name)
          .filter(name => name.length > 0 && !storeItemNames.has(name));

        if (effectChildNames.length > 0) {
          activeInstance.addIgnoredInteractionNames(effectChildNames);
        }
        if (dialogueStartedRef.current) {
          dialogueStartedRef.current = false;
          setVisibleMessageCount(0);
          setTypingVisible(false);
          setDialogueStatus('understanding');
        }
        canvasRuntimeRef.current = {
          instance: activeInstance,
          effectId: activeEffect.id,
          effectPlaceholderId: effectItem.vfxItemId,
        };
        activeInstance.history.clear();
        activeInstance.operations.restartMediaItem(activeEffect.id);
        preserveStageOnResetRef.current = false;
        setCanvasGeneration(generation => generation + 1);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (instance && !instanceReleased) {
          instance.dispose();
          instanceReleased = true;
        }
        if (!disposed) {
          preserveStageOnResetRef.current = false;
          console.error('Unable to initialize the home canvas', error);
          setStatus('error');
        }
      });

    return () => {
      disposed = true;
      if (canvasRuntimeRef.current?.instance === instance) {
        canvasRuntimeRef.current = undefined;
        if (animationFrameRef.current !== undefined) {
          window.cancelAnimationFrame(animationFrameRef.current);
          animationFrameRef.current = undefined;
        }
        animationCancelRef.current?.();
        animationCancelRef.current = undefined;
      }
      if (instance && !instanceReleased) {
        instance.dispose();
        instanceReleased = true;
      }
    };
  }, [canvasSize, messages, resetKey, theme]);

  useEffect(() => {
    if (status !== 'ready' || !dialogueStarted || dialogueStartedRef.current) {
      return;
    }

    const startTimer = window.setTimeout(() => {
      const runtime = canvasRuntimeRef.current;

      if (!runtime || dialogueStartedRef.current) {
        return;
      }
      dialogueStartedRef.current = true;
      void runHomeCanvasDialogue(
        runtime,
        canvasRuntimeRef,
        canvasSize,
        messages,
        setDialogueStatus,
        setVisibleMessageCount,
        setTypingVisible,
        animationFrameRef,
        animationCancelRef,
      ).catch((error: unknown) => {
        if (canvasRuntimeRef.current?.instance === runtime.instance) {
          console.error('Unable to apply the home canvas edits', error);
          setDialogueStatus('suggesting');
        }
      });
    }, 0);

    return () => window.clearTimeout(startTimer);
  }, [canvasGeneration, canvasSize, dialogueStarted, messages, status]);

  useEffect(
    () => () => {
      dialogueTimersRef.current.forEach(timer => window.clearTimeout(timer));
      if (animationFrameRef.current !== undefined) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
      animationCancelRef.current?.();
    },
    [],
  );

  return {
    containerRef,
    status,
    dialogueStatus,
    visibleMessageCount,
    typingVisible,
    dialogueStarted,
    startDialogue: () => {
      if (status === 'ready' && !dialogueStarted) {
        setDialogueStatus('understanding');
        setDialogueStarted(true);
      }
    },
    reset: () => {
      dialogueTimersRef.current.forEach(timer => window.clearTimeout(timer));
      dialogueTimersRef.current = [];
      if (animationFrameRef.current !== undefined) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = undefined;
      }
      animationCancelRef.current?.();
      animationCancelRef.current = undefined;
      dialogueStartedRef.current = false;
      setDialogueStarted(false);
      setDialogueStatus('idle');
      setVisibleMessageCount(0);
      setTypingVisible(false);
      preserveStageOnResetRef.current = true;
      setResetKey(key => key + 1);
    },
  };
}
