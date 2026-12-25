import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { message } from '@/ui';
import type { Artis } from '@galacean/artis';
import type { DesignMdTheme } from '@galacean/design-system';
import { DesignSystemThemePalette } from '@galacean/design-system-ui';
import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';

import {
  getDesignSystemParsedAndTheme,
  isDesignSystemCardItem,
} from './card-types';
import {
  applyDesignSystemThemeToHtmlCards,
  saveDesignSystemThemeToCard,
} from './theme-application';
import {
  applyDesignSystemThemeToSourceState,
  createDesignSystemSourceExtension,
} from './design-system-source';
import { getUiAgentRequirementId } from './agent-protocol';
import { resolveFontStylesheetUrls } from '../../../../font-stylesheets';
import {
  createDesignSystemThemeDraftSession,
  markDesignSystemThemeDraftDirty,
  markDesignSystemThemeDraftSaved,
  restoreUnsavedDesignSystemThemeDraft,
} from './theme-draft-session';
import type { DesignSystemThemeDraftSession } from './theme-draft-session';

export type DesignSystemSidePanelProps = {
  artis: Artis | null;
  fallback: ReactNode;
  language: DesignSystemUiLanguage;
}

export function DesignSystemSidePanel ({
  artis,
  fallback,
  language,
}: DesignSystemSidePanelProps) {
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [, setRevision] = useState(0);
  const selectedIdRef = useRef<string | undefined>(undefined);
  const themeDraftSessionRef = useRef<DesignSystemThemeDraftSession | undefined>(undefined);

  const restoreCurrentUnsavedThemeDraft = useCallback(() => {
    if (!artis) {
      themeDraftSessionRef.current = undefined;

      return;
    }

    const session = themeDraftSessionRef.current;

    themeDraftSessionRef.current = undefined;
    restoreUnsavedDesignSystemThemeDraft(artis, session);
  }, [artis]);

  const syncSelection = useCallback(() => {
    const id = artis?.operations.getActiveItemIds()[0];

    if (selectedIdRef.current !== id) {
      restoreCurrentUnsavedThemeDraft();
    }
    selectedIdRef.current = id;
    setSelectedId(id);
    setRevision(revision => revision + 1);
  }, [artis, restoreCurrentUnsavedThemeDraft]);

  useEffect(() => {
    if (!artis) {
      restoreCurrentUnsavedThemeDraft();
      selectedIdRef.current = undefined;
      setSelectedId(undefined);

      return undefined;
    }

    syncSelection();
    artis.on('selection.change', syncSelection);
    artis.on('scene.datachange', syncSelection);

    return () => {
      restoreCurrentUnsavedThemeDraft();
      artis.off('selection.change', syncSelection);
      artis.off('scene.datachange', syncSelection);
    };
  }, [artis, restoreCurrentUnsavedThemeDraft, syncSelection]);

  const selectedItem = artis && selectedId ? artis.item.getArtisItem(selectedId) : undefined;
  const designSystemState = isDesignSystemCardItem(selectedItem)
    ? getDesignSystemParsedAndTheme(selectedItem)
    : undefined;

  const [draftTheme, setDraftTheme] = useState<DesignMdTheme>();

  useEffect(() => {
    if (!selectedId || !designSystemState) {
      restoreCurrentUnsavedThemeDraft();
      setDraftTheme(undefined);

      return;
    }

    if (themeDraftSessionRef.current?.cardId !== selectedId) {
      themeDraftSessionRef.current = createDesignSystemThemeDraftSession(
        selectedId,
        designSystemState.theme,
        designSystemState.source,
      );
      setDraftTheme(designSystemState.theme);

      return;
    }

    if (!themeDraftSessionRef.current.dirty) {
      themeDraftSessionRef.current = createDesignSystemThemeDraftSession(
        selectedId,
        designSystemState.theme,
        designSystemState.source,
      );
      setDraftTheme(designSystemState.theme);
    }
  }, [designSystemState, restoreCurrentUnsavedThemeDraft, selectedId]);

  useEffect(() => {
    return () => {
      restoreCurrentUnsavedThemeDraft();
    };
  }, [restoreCurrentUnsavedThemeDraft]);

  const commitTheme = useCallback((theme: DesignMdTheme) => {
    if (!artis || !selectedId) {
      return;
    }

    setDraftTheme(theme);
    if (themeDraftSessionRef.current?.cardId !== selectedId) {
      themeDraftSessionRef.current = createDesignSystemThemeDraftSession(
        selectedId,
        designSystemState?.theme ?? theme,
        designSystemState?.source,
      );
    }
    themeDraftSessionRef.current = markDesignSystemThemeDraftDirty(
      themeDraftSessionRef.current,
    );
    const nextSource = designSystemState?.source
      ? applyDesignSystemThemeToSourceState(designSystemState.source, theme)
      : undefined;

    if (!nextSource) {
      return;
    }
    artis.operations.setItemExtension(
      selectedId,
      createDesignSystemSourceExtension(nextSource),
    );
    artis.htmlCard.refresh(selectedId);
  }, [artis, designSystemState?.source, designSystemState?.theme, selectedId]);

  const resetTheme = useCallback(() => {
    if (!designSystemState) {
      return;
    }
    commitTheme(designSystemState.parsed.theme);
  }, [commitTheme, designSystemState]);

  const saveTheme = useCallback((theme: DesignMdTheme) => {
    if (!artis || !selectedId || !designSystemState) {
      return undefined;
    }

    const saved = saveDesignSystemThemeToCard({
      cardId: selectedId,
      artis,
      state: {
        frontMatter: designSystemState.parsed.lint.tokens,
        lint: designSystemState.parsed.lint,
        markdownBody: designSystemState.markdownBody,
        phase: 'final',
        theme,
      },
      theme,
    });

    setDraftTheme(saved.theme);
    themeDraftSessionRef.current = markDesignSystemThemeDraftSaved(
      themeDraftSessionRef.current ?? createDesignSystemThemeDraftSession(selectedId, saved.theme, saved.source),
      saved.theme,
      saved.source,
    );

    return saved;
  }, [artis, designSystemState, selectedId]);

  const handleSaveTheme = useCallback((theme: DesignMdTheme) => {
    const saved = saveTheme(theme);

    if (!saved) {
      message.warning('请先选中 DesignSystem 卡片');

      return;
    }

    message.success('设计系统主题已保存到 DESIGN.md');
  }, [saveTheme]);

  const handleSaveAndApplyTheme = useCallback((theme: DesignMdTheme) => {
    if (!artis) {
      message.warning('Artis 初始化中，请稍后再试');

      return;
    }

    const saved = saveTheme(theme);

    if (!saved) {
      message.warning('请先选中 DesignSystem 卡片');

      return;
    }

    const appliedCount = applyDesignSystemThemeToHtmlCards({
      requirementId: getUiAgentRequirementId(selectedItem),
      artis,
      source: saved.source,
    });

    if (appliedCount === 0) {
      message.info('主题已保存，画布中暂无 HTML Patch 卡片可应用');

      return;
    }

    message.success(`主题已应用到 ${appliedCount} 个 HTML Patch 卡片`);
  }, [artis, saveTheme, selectedItem]);

  if (!designSystemState || !draftTheme) {
    return <>{fallback}</>;
  }

  if (designSystemState.phase !== 'final') {
    return (
      <aside className="web-ds-side-panel">
        <header className="web-ds-side-panel-header">
          <strong>{designSystemState.parsed.title}</strong>
        </header>
        <div className="web-ds-side-loading">
          <span />
          <span />
          <span />
          <span />
        </div>
      </aside>
    );
  }

  return (
    <aside className={`web-ds-side-panel web-ds-side-panel-${draftTheme.mode}`}>
      <header className="web-ds-side-panel-header">
        <strong>{designSystemState.parsed.title}</strong>
      </header>
      <DesignSystemThemePalette
        className="web-ds-side-palette"
        language={language}
        theme={draftTheme}
        resolveFontStylesheetUrls={resolveFontStylesheetUrls}
        onReset={resetTheme}
        onThemeChange={commitTheme}
        onSave={handleSaveTheme}
        onSaveAndApply={handleSaveAndApplyTheme}
      />
    </aside>
  );
}
