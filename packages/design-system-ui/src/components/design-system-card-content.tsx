import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  applyDesignSystemPatchToSourceState,
  getDefaultDesignSystemMarkdown,
  parseDesignMd,
  resolveDesignSystemSourceState,
} from '@galacean/design-system';
import type { DesignSystemSourceInput, DesignSystemSourceState } from '@galacean/design-system';

import { DesignSystemPreview } from './design-system-preview';
import type { DesignSystemPreviewProps, DesignSystemUiLanguage } from '../types';
import { DESIGN_SYSTEM_CARD_PREVIEW_UPDATE, loadDesignSystemMarkdown } from './design-system-card-shared';
import type { DesignSystemCardPreviewUpdate } from './design-system-card-shared';

/** Control properties for previewing and interacting with card content. */
export type DesignSystemCardPreviewProps = {
  cardId?: string;
  language?: DesignSystemUiLanguage;
  loadMarkdown?: (url: string) => Promise<string>;
  markdown?: string;
  markdownUrl?: string;
  onPatchHandlerChange?: (handler: ((patch: unknown) => boolean) | undefined) => void;
  onSave?: (markdown: string) => void;
  onSourceChange?: (source: DesignSystemSourceState) => void;
  resolveFontStylesheetUrls?: DesignSystemPreviewProps['resolveFontStylesheetUrls'];
  source?: DesignSystemSourceInput;
}

const getPreviewSource = (markdown?: string) =>
  markdown?.trim() ? markdown : getDefaultDesignSystemMarkdown();

const createSourceStateFromMarkdown = (
  markdown?: string,
  input?: DesignSystemSourceInput,
) => resolveDesignSystemSourceState({
  ...input,
  phase: input?.phase ?? 'final',
  designMd: getPreviewSource(markdown),
});

const createSourceStateFromPreviewInput = (
  markdown?: string,
  source?: DesignSystemSourceInput,
) => {
  if (markdown?.trim()) {
    return createSourceStateFromMarkdown(markdown, source);
  }

  return source
    ? resolveDesignSystemSourceState(source)
    : createSourceStateFromMarkdown(markdown);
};

function isPreviewUpdate (value: unknown): value is Partial<DesignSystemCardPreviewUpdate> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function useDesignSystemPreviewUpdates ({
  cardId,
  setSourceState,
}: {
  cardId?: string;
  setSourceState: Dispatch<SetStateAction<DesignSystemSourceState>>;
}) {
  useEffect(() => {
    if (!cardId || typeof window === 'undefined') {
      return undefined;
    }

    const handleUpdate = (event: Event) => {
      const detail = (event as CustomEvent<DesignSystemCardPreviewUpdate>).detail;

      if (detail?.cardId !== cardId) {
        return;
      }

      setSourceState(current => {
        if (typeof detail.markdown !== 'string' && !detail.theme) {
          return current;
        }

        if (typeof detail.markdown === 'string') {
          return createSourceStateFromMarkdown(
            detail.markdown,
            {
              phase: current.phase,
              theme: detail.theme ?? current.theme,
            },
          );
        }

        return resolveDesignSystemSourceState({
          ...current,
          theme: detail.theme ?? current.theme,
        });
      });
    };

    window.addEventListener(DESIGN_SYSTEM_CARD_PREVIEW_UPDATE, handleUpdate);

    return () => {
      window.removeEventListener(DESIGN_SYSTEM_CARD_PREVIEW_UPDATE, handleUpdate);
    };
  }, [cardId, setSourceState]);
}

/** Display design documents and their theme effects within the canvas card. */
export function DesignSystemCardPreview ({
  cardId,
  language,
  loadMarkdown = loadDesignSystemMarkdown,
  markdown,
  markdownUrl,
  onPatchHandlerChange,
  onSourceChange,
  resolveFontStylesheetUrls,
  source,
}: DesignSystemCardPreviewProps) {
  const [remoteMarkdown, setRemoteMarkdown] = useState<string>();
  const previewMarkdown = markdown ?? remoteMarkdown;
  const [sourceState, setSourceState] = useState<DesignSystemSourceState>(() =>
    createSourceStateFromPreviewInput(previewMarkdown, source),
  );
  const parsed = useMemo(() => parseDesignMd(sourceState.lint), [sourceState]);

  useEffect(() => {
    setSourceState(
      createSourceStateFromPreviewInput(previewMarkdown, source),
    );
  }, [previewMarkdown, source]);

  useEffect(() => {
    if (markdown || !markdownUrl) {
      setRemoteMarkdown(undefined);

      return undefined;
    }

    let canceled = false;

    void loadMarkdown(markdownUrl).then(nextMarkdown => {
      if (!canceled && nextMarkdown) {
        setRemoteMarkdown(nextMarkdown);
      }
    });

    return () => {
      canceled = true;
    };
  }, [loadMarkdown, markdown, markdownUrl]);

  useDesignSystemPreviewUpdates({ cardId, setSourceState });

  const applyPatch = useCallback((patch: unknown) => {
    let handled = false;

    setSourceState(current => {
      const nextSource = applyDesignSystemPatchToSourceState(current, patch);

      if (nextSource) {
        handled = true;
        onSourceChange?.(nextSource);

        return nextSource;
      }

      if (!isPreviewUpdate(patch)) {
        return current;
      }

      if (typeof patch.markdown === 'string') {
        handled = true;
        const nextSource = createSourceStateFromMarkdown(
          patch.markdown,
          {
            phase: current.phase,
            theme: patch.theme ?? current.theme,
          },
        );

        onSourceChange?.(nextSource);

        return nextSource;
      }

      if (patch.theme) {
        handled = true;
        const nextSource = resolveDesignSystemSourceState({
          ...current,
          theme: patch.theme,
        });

        onSourceChange?.(nextSource);

        return nextSource;
      }

      return current;
    });

    return handled;
  }, [onSourceChange]);

  useEffect(() => {
    onPatchHandlerChange?.(applyPatch);

    return () => {
      onPatchHandlerChange?.(undefined);
    };
  }, [applyPatch, onPatchHandlerChange]);

  if (sourceState.phase !== 'final') {
    return (
      <section className="artis-ds-ui-preview artis-ds-ui-preview-loading" aria-busy="true">
        <div className="artis-ds-ui-preview-loading-frame">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </section>
    );
  }

  return (
    <DesignSystemPreview
      className="artis-ds-ui-preview-final"
      language={language}
      parsed={parsed}
      resolveFontStylesheetUrls={resolveFontStylesheetUrls}
      theme={sourceState.theme}
    />
  );
}
