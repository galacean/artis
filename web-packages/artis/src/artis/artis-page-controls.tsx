import { PenEditMode } from '@galacean/artis';
import type { BaseArtis, EditMode, ShapeDefinition } from '@galacean/artis';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { PHASE_COLORS, SHAPE_TOOLS } from './artis-page-controls/constants';
import type { CommandStackState, CreateMenuIconKind, GizmoRounds, ToolbarIconProps } from './artis-page-controls/types';

export const ToolbarMoveIcon = ({ className }: ToolbarIconProps) => (
  <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
    <path d='M5.25 3.25L15.5 10.15L11.05 10.95L13.7 15.6L11.55 16.8L8.95 12.25L5.95 15.35L5.25 3.25Z' stroke='currentColor' strokeWidth='0.75' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
);

export const ToolbarHandIcon = ({ className }: ToolbarIconProps) => (
  <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
    <path d='M6.8 9.6V5.55a1.15 1.15 0 0 1 2.3 0V9' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' />
    <path d='M9.1 8.25V4.6a1.12 1.12 0 0 1 2.25 0V8.7' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' />
    <path d='M11.35 8.55V5.35a1.08 1.08 0 0 1 2.15 0V9' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' />
    <path d='M13.5 9.2V7.1a1.05 1.05 0 0 1 2.1 0v4.15c0 3.2-1.95 5.35-5.15 5.35H9.4c-2.25 0-3.25-.95-4.55-2.8L3.75 12.2a1.18 1.18 0 0 1 1.95-1.33L7 12.25' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
);

export const ToolbarScaleIcon = ({ className }: ToolbarIconProps) => (
  <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
    <path d='M5 7.1V5h2.1' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
    <path d='M13 5h2v2.1' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
    <path d='M15 12.9V15h-2.1' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
    <path d='M7.1 15H5v-2.1' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
    <path d='M7 13L13 7' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' />
    <path d='M10.8 7H13v2.2' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
);

export const ToolbarCropIcon = ({ className }: ToolbarIconProps) => (
  <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
    <path d='M4.5 3.5V16.5M10 3.5V16.5M15.5 3.5V16.5M3.5 4.5H16.5M3.5 10H16.5M3.5 15.5H16.5' stroke='currentColor' strokeWidth='0.75' strokeLinecap='round' />
  </svg>
);

export const ToolbarTextIcon = ({ className }: ToolbarIconProps) => (
  <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
    <path d='M4.5 5H15.5M10 5V15.5M7.2 15.5H12.8' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
);

// 文字字体图标（用于「修改文字字体」页面）
export const ToolbarFontIcon = ({ className }: ToolbarIconProps) => (
  <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
    <path d='M3.5 5.5H16.5M10 5.5V15.5' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
    <path d='M7 15.5H13' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' />
    <text x='10' y='13' textAnchor='middle' fontSize='4.5' fill='currentColor' stroke='none' style={{ font: 'bold 4.5px sans-serif' }}>A</text>
  </svg>
);

export const ToolbarMaskIcon = ({ className }: ToolbarIconProps) => (
  <ToolIcon kind='mask' className={className} />
);

export const SidebarToggleIcon = ({ direction }: { direction: 'left' | 'right' }) => (
  <svg className='artis-page-sidebar-toggle-icon' viewBox='0 0 16 16' fill='none' aria-hidden='true'>
    <path
      d={direction === 'left' ? 'M10 4L6 8L10 12' : 'M6 4L10 8L6 12'}
      stroke='currentColor'
      strokeWidth='1.25'
      strokeLinecap='round'
      strokeLinejoin='round'
    />
  </svg>
);

export const PhaseBoxes = ({ id, rounds, small }: { id: string; rounds: GizmoRounds; small?: boolean }) => {
  const round = rounds[id];
  const color = round ? PHASE_COLORS[round.colorIdx % PHASE_COLORS.length] : undefined;
  const items: { key: 'down' | 'move' | 'drag' | 'up'; label: string; on: boolean }[] = [
    { key: 'down', label: 'D', on: round?.down ?? false },
    { key: 'move', label: 'M', on: round?.move ?? false },
    { key: 'drag', label: 'Dg', on: round?.drag ?? false },
    { key: 'up', label: 'U', on: round?.up ?? false },
  ];

  return (
    <span className={'artis-page-gizmo-phaseboxes' + (small ? ' is-small' : '')} aria-hidden='true'>
      {items.map(it => (
        <span
          key={it.key}
          className={'artis-page-gizmo-phasebox' + (it.on ? ' is-on' : '')}
          style={it.on && color ? { background: color, borderColor: color, color: '#fff' } : undefined}
          title={it.key}
        >{it.label}</span>
      ))}
    </span>
  );
};

export const CommandStackPanel = ({
  commandStack,
  onJump,
}: {
  commandStack: CommandStackState;
  onJump: (index: number) => void;
}) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section className={'artis-page-command-panel' + (collapsed ? ' is-collapsed' : '')} aria-label='当前 command 历史栈'>
      <button
        type='button'
        className='artis-page-command-strip-header'
        aria-controls='artis-page-command-list'
        aria-expanded={!collapsed}
        title={collapsed ? '展开 Command Stack' : '折叠 Command Stack'}
        onClick={() => setCollapsed(value => !value)}
      >
        <span className='artis-page-command-strip-title'>
          Command Stack
          {commandStack.inSession && <span className='artis-page-command-session'>SESSION</span>}
        </span>
        <span className='artis-page-panel-header-meta'>
          <span
            className='artis-page-command-strip-count'
            title={`${commandStack.currentIndex + 1} 条已应用 / ${commandStack.entries.length} 条记录`}
          >
            {commandStack.currentIndex + 1}/{commandStack.entries.length}
          </span>
          <span className='artis-page-panel-chevron' aria-hidden='true' />
        </span>
      </button>
      <div id='artis-page-command-list' className='artis-page-command-list' hidden={collapsed}>
        {commandStack.entries.length === 0
          ? <span className='artis-page-command-empty'>— 空历史栈 —</span>
          : commandStack.entries.map(entry => {
            const isCurrent = entry.index === commandStack.currentIndex;
            const isRedo = entry.index > commandStack.currentIndex;

            return (
              <button
                key={`${entry.index}:${entry.commandId}`}
                type='button'
                className={'artis-page-command-row' + (isCurrent ? ' is-current' : '') + (isRedo ? ' is-redo' : '')}
                title={`${entry.index}. ${entry.commandId}${isCurrent ? ' (HEAD)' : isRedo ? ' (redo)' : ''} — 点击回跳`}
                onClick={() => onJump(entry.index)}
              >
                <span className='artis-page-command-index'>{entry.index}</span>
                <span className='artis-page-command-name'>{entry.commandId}</span>
                {(isCurrent || isRedo) && (
                  <span className='artis-page-command-state'>{isCurrent ? 'HEAD' : 'REDO'}</span>
                )}
              </button>
            );
          })}
      </div>
    </section>
  );
};

export const DiagnosticsPanel = ({ logs }: { logs: readonly string[] }) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section className={'artis-page-diagnostics-panel' + (collapsed ? ' is-collapsed' : '')} aria-label='诊断日志列表'>
      <button
        type='button'
        className='artis-page-command-strip-header'
        aria-controls='artis-page-diagnostics-list'
        aria-expanded={!collapsed}
        title={collapsed ? '展开 Diagnostics' : '折叠 Diagnostics'}
        onClick={() => setCollapsed(value => !value)}
      >
        <span className='artis-page-command-strip-title'>Diagnostics</span>
        <span className='artis-page-panel-header-meta'>
          <span className='artis-page-command-strip-count'>{logs.length}</span>
          <span className='artis-page-panel-chevron' aria-hidden='true' />
        </span>
      </button>
      <div id='artis-page-diagnostics-list' className='artis-page-diagnostics-list' hidden={collapsed}>
        {logs.length === 0
          ? <span className='artis-page-diagnostics-empty'>Waiting for events...</span>
          : [...logs].reverse().map((log, index) => (
            <div
              key={`${logs.length - index}:${log}`}
              className='artis-page-diagnostics-row'
            >
              {log}
            </div>
          ))}
      </div>
    </section>
  );
};

export const ToolbarTooltip = ({ label }: { label: string }) => (
  <span className='artis-page-toolbar-tooltip' aria-hidden='true'>
    {label}
  </span>
);

export const MenuCheckIcon = ({ checked }: { checked: boolean }) => (
  <svg className={'artis-page-menu-check' + (checked ? ' is-visible' : '')} viewBox='0 0 16 16' fill='none' aria-hidden='true'>
    <path fill='currentColor' d='M11.584 3.723a.5.5 0 0 1 .832.554l-5 7.5a.502.502 0 0 1-.77.077l-3-3a.5.5 0 0 1 .708-.708l2.568 2.569z' />
  </svg>
);

export const ContextMenuItem = ({ icon, children, onClick, disabled = false }: { icon: ReactNode; children: ReactNode; onClick: () => void | Promise<void>; disabled?: boolean }) => (
  <button type='button' role='menuitem' className='artis-page-context-menu-item' disabled={disabled} onClick={() => { void onClick(); }}>
    <span className='artis-page-context-menu-icon' aria-hidden='true'>{icon}</span>
    <span className='artis-page-context-menu-label'>{children}</span>
  </button>
);

export const CreateMenuIcon = ({ kind, className }: ToolbarIconProps & { kind: CreateMenuIconKind }) => {
  if (kind === 'richtext') {
    return <ToolIcon kind={kind} className={className} />;
  }

  if (kind === 'text') {
    return (
      <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
        <path d='M4.5 5H15.5M10 5V15.5M7.1 15.5H12.9' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
      </svg>
    );
  }

  if (kind === 'image') {
    return (
      <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
        <rect x='4.25' y='4.25' width='11.5' height='11.5' rx='1.5' stroke='currentColor' strokeWidth='0.8' />
        <path d='M6.25 13.6L8.35 11.45L10 13.05L11.85 10.8L14 13.6' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
        <circle cx='12.35' cy='7.65' r='1' fill='currentColor' />
      </svg>
    );
  }

  if (kind === 'video') {
    return (
      <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
        <rect x='3.75' y='5.25' width='9.8' height='9.5' rx='1.5' stroke='currentColor' strokeWidth='0.8' />
        <path d='M13.55 8.1L16.15 6.8V13.2L13.55 11.9' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
      </svg>
    );
  }

  return (
    <svg className={className} viewBox='0 0 20 20' fill='none' aria-hidden='true'>
      <rect x='4.5' y='4.5' width='11' height='11' rx='1.25' stroke='currentColor' strokeWidth='0.8' />
    </svg>
  );
};

export const ToolbarFrameIcon = ({ className }: ToolbarIconProps) => (
  <CreateMenuIcon kind='frame' className={className} />
);

type ToolIconKind = 'richtext' | 'mask' | 'pen' | 'pen-edit' | 'lasso' | 'rect' | 'ellipse' | 'polygon' | 'star';

// 富文本、节点编辑和造型图标沿用 effects-runtime 的 web-packages/demo/html/gizmo-2d.html。
const TOOL_ICONS: Record<ToolIconKind, ReactNode> = {
  richtext: <path d='M3 7h14M10 7v13M6 20h8M3 7v3M17 7v3M20 1.5v6M17 4.5h6' />,
  mask: <>
    <path d='M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4' strokeDasharray='2 2.5' />
    <path d='m13.5 11.8 5.7-6.8a1.7 1.7 0 0 1 2.4 2.4l-6.8 5.7z' />
    <path d='M13.5 11.8c-2.8-.6-4 .9-4 2.7 0 1-.4 1.6-1.1 2.2 3.1.5 6.7.1 6.4-3.6' />
  </>,
  pen: <>
    <path d='M3.3 4.6Q3 3 4.6 3.3l9 1.95q3.8.85 5.05 4.4l2 5.75-5.25 5.25-5.75-2q-3.55-1.25-4.4-5.05zM3.5 3.5l6.7 6.7' />
    <circle cx='11.9' cy='11.9' r='2.4' />
  </>,
  'pen-edit': <><path d='M5 17L12 6l7 11' /><rect x='3' y='15' width='4' height='4' /><rect x='10' y='4' width='4' height='4' /><rect x='17' y='15' width='4' height='4' /></>,
  lasso: <><path d='M6 18C2 15 2 8 6 5s12-2 14 3-2 11-8 11H8' strokeDasharray='2 3' /><path d='M8 17c-3-2-5 1-3 3 2 2 5-1 3-3ZM5 20l-2 2' /></>,
  rect: <rect x='4' y='5' width='16' height='14' rx='1' />,
  ellipse: <ellipse cx='12' cy='12' rx='8' ry='6' />,
  polygon: <path d='M12 4l7.6 5.5-2.9 8.9H7.3l-2.9-8.9z' />,
  star: <path d='M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z' />,
};

export function ToolIcon ({ kind, className }: ToolbarIconProps & { kind: ToolIconKind }) {
  return (
    <svg
      className={className}
      width='16'
      height='16'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.5'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
      focusable='false'
    >
      {TOOL_ICONS[kind]}
    </svg>
  );
}

type GeometryToolbarProps = {
  currentState: string;
  selectedShape: ShapeDefinition['type'];
  menuOpen: boolean;
  onSelectTool: (tool: 'shape' | 'pen', primitive?: ShapeDefinition['type']) => void;
  onToggleShapeMenu: () => void;
};

/** 主按钮启用上次选择的造型，箭头单独打开造型菜单。 */
export function GeometryToolbar ({ currentState, selectedShape, menuOpen, onSelectTool, onToggleShapeMenu }: GeometryToolbarProps) {
  const shapeActive = currentState === 'shape';
  const penActive = currentState === 'pen';
  const shapeLabel = SHAPE_TOOLS.find(tool => tool.type === selectedShape)?.label;

  return <>
    <div className='artis-page-state-create-tool artis-page-shape-tool' role='group' aria-label='造型工具' data-shape-tool>
      <button type='button' className={'artis-page-state-tool artis-page-state-create-main' + (shapeActive ? ' is-active' : '')}
        aria-label={`造型工具 · ${shapeLabel}`} aria-pressed={shapeActive}
        onClick={() => onSelectTool('shape', selectedShape)}>
        <ToolIcon kind={selectedShape} className='artis-page-state-tool-icon' />
        <ToolbarTooltip label={`${shapeLabel}（S）`} />
      </button>
      <button type='button' className={'artis-page-state-create-trigger' + (menuOpen ? ' is-open' : '')}
        aria-label='选择造型' aria-haspopup='menu' aria-expanded={menuOpen}
        aria-controls={menuOpen ? 'artis-page-shape-menu' : undefined}
        onClick={onToggleShapeMenu}>
        <svg className='artis-page-state-tool-chevron' viewBox='0 0 8 8' fill='none' aria-hidden='true'>
          <path d='M2 3L4 5L6 3' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
        </svg>
      </button>
    </div>
    <button type='button' className={'artis-page-state-tool' + (penActive ? ' is-active' : '')}
      aria-label='钢笔工具' aria-keyshortcuts='P' aria-pressed={penActive}
      onClick={() => onSelectTool('pen')}>
      <ToolIcon kind='pen' className='artis-page-state-tool-icon' />
      <ToolbarTooltip label='钢笔工具（P）' />
    </button>
  </>;
}

export function ShapeToolMenu ({ selected, onSelect }: {
  selected: ShapeDefinition['type'];
  onSelect: (shape: ShapeDefinition['type']) => void;
}) {
  return (
    <div id='artis-page-shape-menu' className='artis-page-create-menu artis-page-shape-menu' role='menu' aria-label='造型类型' data-shape-tool>
      {SHAPE_TOOLS.map(tool => (
        <button key={tool.type} type='button' role='menuitemradio' aria-checked={selected === tool.type}
          className={'artis-page-create-menu-item' + (selected === tool.type ? ' is-active' : '')}
          onClick={() => onSelect(tool.type)}>
          <MenuCheckIcon checked={selected === tool.type} />
          <ToolIcon kind={tool.type} className='artis-page-create-menu-icon' />
          <span className='artis-page-create-menu-label'>{tool.label}</span>
        </button>
      ))}
    </div>
  );
}

export function PenModeToolbar ({ artis, mode, currentState }: {
  artis: BaseArtis;
  mode: EditMode | undefined;
  currentState: string;
}) {
  if (currentState !== 'pen' || !(mode instanceof PenEditMode)) { return null; }
  const setPenMode = (stage: 'edit' | 'lasso') => {
    artis.states.activate('pen', { mode: stage });
    artis.editor2D.focus();
  };

  return <div className='artis-page-pen-modes' role='group' aria-label='钢笔模式'>
    <button type='button' aria-label='套索选择' aria-pressed={mode.lassoMode}
      onClick={() => setPenMode('lasso')}>
      <ToolIcon kind='lasso' /><span>套索</span><kbd>Q</kbd>
    </button>
    <button type='button' aria-pressed={mode.state === 'edit' && !mode.lassoMode} onClick={() => setPenMode('edit')}>
      <ToolIcon kind='pen-edit' /><span>编辑节点</span>
    </button>
  </div>;
}
