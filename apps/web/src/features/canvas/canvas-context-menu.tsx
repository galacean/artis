/**
 * Context menu: show Paste on empty space and the full action menu for an item/selection.
 * Keep the menu within the canvas edges. Close on outside clicks, Escape, selection changes,
 * canvas resize, Agent lock, or after an action.
 */
import { useEffect, useRef, useState } from 'react';
import { ReorderType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import { useCanvasActions } from './canvas-actions';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { classifySelection, getGroupToolbarVisibility } from './canvas-selection-model';
import { hasClipboard } from './canvas-clipboard';
import { CanvasContextSubmenu } from './canvas-context-submenu';

type ContextMenuPosition = { x: number; y: number }

type CanvasContextMenuProps = {
  projectId?: string;
  locked: boolean;
  position: ContextMenuPosition | null;
  selectedIds: string[];
  selectedItemSchemas: ItemSchema[];
  onItemClick: (action: ContextMenuAction) => void;
  onDismiss: () => void;
}

export type ContextMenuAction =
  | { type: 'paste' }
  | { type: 'copy' }
  | { type: 'delete' }
  | { type: 'reorder'; reorderType: ReorderType }
  | { type: 'group' }
  | { type: 'ungroup' }
  | { type: 'export' }
  | { type: 'fitToSelection' }

const MenuItem = ({
  icon,
  label,
  onClick,
  disabled,
  trailing,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  trailing?: React.ReactNode;
}): React.JSX.Element => (
  <button type='button' role='menuitem' className='canvas-menu-item' disabled={disabled} onClick={onClick}>
    <span className='canvas-menu-item-icon'>{icon}</span>
    <span>{label}</span>
    {trailing && <span className='canvas-menu-item-trailing'>{trailing}</span>}
  </button>
);

const MenuSeparator = (): React.JSX.Element => <div className='canvas-menu-separator' />;

export function CanvasContextMenu (props: CanvasContextMenuProps): React.JSX.Element | null {
  useLocale();
  const { position, onDismiss, locked } = props;
  const menuRef = useRef<HTMLDivElement>(null);
  const [adjustedPos, setAdjustedPos] = useState<ContextMenuPosition>({ x: 0, y: 0 });

  useEffect(() => {
    if (!position) {
      return;
    }
    setAdjustedPos({ x: position.x, y: position.y });
  }, [position]);

  useEffect(() => {
    if (!position) {
      return;
    }
    const onMouseDown = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onDismiss();
      }
    };
    const onResize = (): void => {
      onDismiss();
    };

    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('resize', onResize);

    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('resize', onResize);
    };
  }, [position, onDismiss]);

  useEffect(() => {
    if (!locked) {
      return;
    }
    onDismiss();
  }, [locked, onDismiss]);

  useEffect(() => {
    if (!position || !menuRef.current) {
      return;
    }
    const menu = menuRef.current;

    requestAnimationFrame(() => {
      if (!menu) {
        return;
      }
      const maxX = window.innerWidth - menu.offsetWidth - 8;
      const maxY = window.innerHeight - menu.offsetHeight - 8;

      setAdjustedPos(prev => ({
        x: Math.min(prev.x, maxX),
        y: Math.min(prev.y, maxY),
      }));
    });
  }, [position]);

  const selected = position && props.selectedItemSchemas.length === 1 ? props.selectedItemSchemas[0] : undefined;
  const actions = useCanvasActions(props.projectId, selected, 'context-menu', props.onDismiss);

  if (!props.position) {
    return null;
  }

  const category = classifySelection(props.selectedItemSchemas);
  const visibility = getGroupToolbarVisibility(category, props.selectedItemSchemas);
  const hasSelection = props.selectedIds.length > 0;
  const showPasteEmpty = !hasSelection;
  const handleClick = (action: ContextMenuAction): void => {
    props.onItemClick(action);
    props.onDismiss();
  };

  return (
    <div
      ref={menuRef}
      className='canvas-context-menu'
      role='menu'
      style={{ left: adjustedPos.x, top: adjustedPos.y }}
      onPointerDown={e => {
        e.stopPropagation();
      }}
    >
      {showPasteEmpty && (
        <MenuItem icon={<Icon name='paste' />} label={t('canvas:canvasContextMenu.paste')} onClick={() => {
          handleClick({ type: 'paste' });
        }} />
      )}
      {hasSelection && (
        <>
          <MenuItem icon={<Icon name='copy' />} label={t('canvas:canvasContextMenu.copy')} onClick={() => {
            handleClick({ type: 'copy' });
          }} />
          {hasClipboard() && (
            <MenuItem icon={<Icon name='paste' />} label={t('canvas:canvasContextMenu.paste')} onClick={() => {
              handleClick({ type: 'paste' });
            }} />
          )}
          <MenuSeparator />
          <MenuItem icon={<Icon name='layer-up' />} label={t('canvas:canvasContextMenu.moveUpOneLayer')} onClick={() => {
            handleClick({ type: 'reorder', reorderType: ReorderType.MOVE_UP });
          }} />
          <MenuItem icon={<Icon name='layer-down' />} label={t('canvas:canvasContextMenu.moveDownOneLayer')} onClick={() => {
            handleClick({ type: 'reorder', reorderType: ReorderType.MOVE_DOWN });
          }} />
          <MenuItem icon={<Icon name='layer-front' />} label={t('canvas:canvasContextMenu.top')} onClick={() => {
            handleClick({ type: 'reorder', reorderType: ReorderType.BRING_TO_FRONT });
          }} />
          <MenuItem icon={<Icon name='layer-back' />} label={t('canvas:canvasContextMenu.bottom')} onClick={() => {
            handleClick({ type: 'reorder', reorderType: ReorderType.SEND_TO_BACK });
          }} />
          <MenuSeparator />
          <MenuItem
            icon={<Icon name={visibility.ungroup ? 'ungroup' : 'group'} />}
            label={visibility.ungroup ? t('canvas:canvasContextMenu.ungrouping') : t('canvas:canvasContextMenu.createGroup')}
            disabled={!visibility.ungroup && !visibility.group}
            onClick={() => {
              handleClick(visibility.ungroup ? { type: 'ungroup' } : { type: 'group' });
            }}
          />
          <MenuSeparator />
          <MenuItem icon={<Icon name='fit-selected' />} label={t('canvas:canvasContextMenu.zoomToSelectedContent')} onClick={() => {
            handleClick({ type: 'fitToSelection' });
          }} />
          <MenuSeparator />
          {actions.direct.map(action => <MenuItem key={action.id} icon={<Icon name={action.icon} />} label={action.label}
            disabled={!!actions.busy} onClick={() => { void actions.run(action); }} />)}
          {actions.exports.length > 0
            ? <CanvasContextSubmenu icon={<Icon name='download' />} label={t('canvas:canvasContextMenu.export')} panelLabel={t('canvas:canvasContextMenu.export')}>
              {actions.exports.map(action => <MenuItem key={action.id} icon={<Icon name={action.icon} />}
                label={action.label + (actions.busy === action.id ? '…' : '')} disabled={!!actions.busy} onClick={() => { void actions.run(action); }} />)}
            </CanvasContextSubmenu>
            : <MenuItem icon={<Icon name='download' />} label={t('canvas:canvasContextMenu.export')} disabled={!visibility.download} onClick={() => {
              handleClick({ type: 'export' });
            }} />}
          {actions.error && <div className='canvas-menu-error' role='alert'>{actions.error}</div>}
          <MenuSeparator />
          <MenuItem icon={<Icon name='trash' />} label={t('common:confirmDialog.delete')} onClick={() => {
            handleClick({ type: 'delete' });
          }} />
        </>
      )}
    </div>
  );
}
