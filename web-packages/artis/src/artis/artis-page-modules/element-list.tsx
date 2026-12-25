import { EyeInvisibleOutlined, EyeOutlined } from '@ant-design/icons';
import type { CSSProperties, ReactNode } from 'react';
import { SidebarToggleIcon, ToolIcon } from '../artis-page-controls';

export type ElementListItem = {
  id: string;
  name: string;
  type: string;
  parentId?: string;
  /** 编辑元素的可见状态，仅运行时节点省略。 */
  visible?: boolean;
  /** 是否为仅存在于 Effects Player 的运行时节点。 */
  runtimeOnly?: boolean;
  /** 点击该行时实际选中的编辑元素 ID；缺省时该行只读。 */
  selectionId?: string;
}

export type ElementListProps = {
  open: boolean;
  items: readonly ElementListItem[];
  selectedIds: readonly string[];
  collapsedIds: ReadonlySet<string>;
  visibilityDisabled: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onHover: (id: string) => void;
  onHoverEnd: () => void;
  onToggleCollapse: (id: string) => void;
  onToggleVisibility: (id: string) => void;
}

const TYPE_ICONS: Record<string, ReactNode> = {
  sprite: 'I',
  text: 'T',
  video: 'V',
  group: 'G',
  generator: '*',
  effects: 'Fx',
  frame: '#',
  card: 'C',
  composition: '◇',
  null: 'N',
  particle: 'P',
  interact: '@',
  plugin: '+',
  camera: 'Ca',
  spine: 'S',
  mesh: 'M',
  tree: 'Tr',
  effect: 'E',
  shape: <ToolIcon kind='rect' />,
  pen: <ToolIcon kind='pen' />,
  postProcessVolume: 'PP',
  node: 'N',
  audio: 'A',
  richtext: <ToolIcon kind='richtext' />,
};

export function ElementList ({
  open,
  items,
  selectedIds,
  collapsedIds,
  visibilityDisabled,
  onClose,
  onSelect,
  onHover,
  onHoverEnd,
  onToggleCollapse,
  onToggleVisibility,
}: ElementListProps) {
  const renderNodes = (parentId: string | undefined, depth: number): ReactNode => {
    const children = items.filter(item => (item.parentId ?? undefined) === parentId);

    if (children.length === 0) {
      return null;
    }

    return children.map(item => {
      const hasChildren = items.some(child => child.parentId === item.id);
      const collapsed = collapsedIds.has(item.id);
      const selected = selectedIds.includes(item.id);
      const selectable = item.selectionId !== undefined;
      const hidden = item.visible === false;
      const VisibilityIcon = hidden ? EyeInvisibleOutlined : EyeOutlined;
      const visibilityLabel = `${hidden ? '显示' : '隐藏'} ${item.name || '元素'}`;
      const rowClassName = [
        'artis-page-layer-row',
        item.type === 'frame' && 'is-frame',
        item.runtimeOnly && 'is-runtime',
        !selectable && 'is-readonly',
        selected && 'is-selected',
        hidden && 'is-hidden',
      ].filter(Boolean).join(' ');

      return (
        <div key={item.id}>
          <div
            onMouseEnter={() => onHover(item.id)}
            onMouseLeave={onHoverEnd}
            onClick={() => {
              if (item.selectionId) {
                onSelect(item.selectionId);
              }
            }}
            className={rowClassName}
            style={{ '--layer-depth': depth } as CSSProperties}
            title={item.runtimeOnly ? `Runtime node · ${item.id}` : item.name}
          >
            <button
              type='button'
              aria-label={collapsed ? '展开图层' : '折叠图层'}
              className={'artis-page-layer-toggle' + (collapsed ? ' is-collapsed' : '')}
              onClick={event => {
                event.stopPropagation();
                if (hasChildren) {
                  onToggleCollapse(item.id);
                }
              }}
            >
              {hasChildren && (
                <svg className='artis-page-layer-chevron' viewBox='0 0 16 16' fill='none' aria-hidden='true'>
                  <path d='M5 6.75L8 9.75L11 6.75' stroke='currentColor' strokeWidth='1.2' strokeLinecap='round' strokeLinejoin='round' />
                </svg>
              )}
            </button>
            <span className='artis-page-layer-icon' aria-hidden='true'>{TYPE_ICONS[item.type] ?? 'L'}</span>
            <span className='artis-page-layer-name'>
              {item.name}
            </span>
            {item.runtimeOnly && <span className='artis-page-layer-runtime-badge'>runtime</span>}
            {item.visible !== undefined && (
              <button
                type='button'
                className='artis-page-layer-visibility'
                aria-label={visibilityLabel}
                title={visibilityLabel}
                disabled={visibilityDisabled}
                onClick={event => {
                  event.stopPropagation();
                  onToggleVisibility(item.id);
                }}
              >
                <VisibilityIcon aria-hidden='true' />
              </button>
            )}
          </div>
          {hasChildren && !collapsed && renderNodes(item.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <aside
      className={'artis-page-layer-sidebar' + (open ? '' : ' is-collapsed')}
      aria-label='元素列表'
      aria-hidden={!open}
    >
      <div className='artis-page-layers-section'>
        <div className='artis-page-layers-header'>
          <span>元素列表</span>
          <button
            type='button'
            className='artis-page-sidebar-collapse-button'
            aria-label='收起元素列表'
            title='收起元素列表'
            onClick={onClose}
          >
            <SidebarToggleIcon direction='left' />
          </button>
        </div>
        <div className='artis-page-layers-list'>
          {items.length === 0
            ? <div className='artis-page-empty-layers'>暂无元素</div>
            : renderNodes(undefined, 0)}
        </div>
      </div>
    </aside>
  );
}
