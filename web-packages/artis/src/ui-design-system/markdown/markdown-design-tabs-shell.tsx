import React from 'react';
import { Segmented, Tabs } from 'antd';
import type { MarkdownDesignState } from './markdown-design-shell';
import { DesignTokenPreviewPage } from './design-token-preview';

type MarkdownMode = 'edit' | 'preview'
const DEFAULT_ACTIVE_TAB = 'tokens';

function PortalMount ({ target }: { target: HTMLElement }) {
  const hostRef = React.useCallback((node: HTMLDivElement | null) => {
    if (!node || target.parentElement === node) {
      return;
    }
    node.appendChild(target);
  }, [target]);

  return <div ref={hostRef} style={{ display: 'contents' }} />;
}

export function MarkdownDesignTabsShell ({
  state,
  contentContainer,
}: {
  state: MarkdownDesignState;
  contentContainer: HTMLElement;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [value, setValue] = React.useState(state.value);
  const [activeTab, setActiveTab] = React.useState(DEFAULT_ACTIVE_TAB);
  const [markdownMode, setMarkdownMode] = React.useState<MarkdownMode>(() => state.value.trim() ? 'preview' : 'edit');
  const preset = state.preset;

  const updateValue = React.useCallback((nextValue: string) => {
    state.value = nextValue;
    setValue(nextValue);
    state.listeners.forEach(listener => {
      listener();
    });
  }, [state]);

  return (
    <div ref={containerRef} style={{
      boxSizing: 'border-box',
      width: '100%',
      minHeight: 500,
      display: 'flex',
      flexDirection: 'column',
      background: '#ffffff',
      border: '1px solid #d9dee7',
      borderRadius: 12,
      overflow: 'hidden',
      fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
      boxShadow: '0 1px 2px rgba(15, 23, 42, .04)',
    }}>
      <Tabs
        defaultActiveKey={DEFAULT_ACTIVE_TAB}
        activeKey={activeTab}
        onChange={setActiveTab}
        size="small"
        style={{ minHeight: 0 }}
        tabBarStyle={{ margin: 0, padding: '0 12px', background: '#f6f8fb', borderBottom: '1px solid #e6eaf0', userSelect: 'none' }}
        tabBarExtraContent={activeTab === 'raw' ? (
          <div data-artis-html-shell-interactive="true" style={{ display: 'flex', alignItems: 'center', height: '100%', userSelect: 'none' }}>
            <Segmented<MarkdownMode>
              size="small"
              value={markdownMode}
              onChange={setMarkdownMode}
              options={[
                { label: 'Preview', value: 'preview' },
                { label: 'Edit', value: 'edit' },
              ]}
            />
          </div>
        ) : undefined}
        renderTabBar={(tabBarProps, DefaultTabBar) => (
          <div data-artis-html-shell-interactive="true">
            <DefaultTabBar {...tabBarProps} />
          </div>
        )}
        items={[
          {
            key: 'tokens',
            label: 'Design Token',
            children: <DesignTokenPreviewPage preset={preset} />,
          },
          {
            key: 'raw',
            label: 'DESIGN.md',
            children: markdownMode === 'edit' ? (
              <textarea
                data-artis-html-shell-interactive="true"
                value={value}
                onChange={event => {
                  updateValue(event.target.value);
                }}
                spellCheck={false}
                style={{
                  boxSizing: 'border-box',
                  width: '100%',
                  minHeight: 500,
                  margin: 0,
                  padding: 16,
                  border: 0,
                  outline: 'none',
                  resize: 'none',
                  overflow: 'auto',
                  background: '#181715',
                  color: '#faf9f5',
                  font: '12px/1.55 "JetBrains Mono", ui-monospace, monospace',
                  whiteSpace: 'pre',
                }}
              />
            ) : (
              <PortalMount target={contentContainer} />
            ),
          },
        ]}
      />
    </div>
  );
}
