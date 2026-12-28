/**
 * Left toolbar: selection/hand dropdown, smart artboard, add text, and "+" menu.
 *
 * Synchronize currentStateId / itemCreateType from Artis state.change events to drive active states.
 */
import { useEffect, useRef, useState } from 'react';
import { ItemCreateType } from '@galacean/artis';
import { OfficialStateId } from '@galacean/artis';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { useCanvasEscapeVersion } from './canvas-escape-manager';
import { ToolbarButton } from '../../components/ui';
import { useAnnotations } from '../annotations/session';

type ArtisCanvasLeftToolbarProps = {
  locked: boolean;
  disabled: boolean;
  currentStateId: string;
  itemCreateType: ItemCreateType | undefined;
  onSetMoveTool: () => void;
  onSetHandTool: () => void;
  onStartCreate: (type: ItemCreateType) => void;
  onUploadImage: () => void;
  onUploadVideo: () => void;
  onUploadEffect: () => void;
  onUploadFile?: () => void;
}

const TOOL_BUTTON_CLASS = 'canvas-left-toolbar-button';
const MOVE_STATE_ID: string = OfficialStateId.MOVE;
const HAND_STATE_ID: string = OfficialStateId.HAND;
const ITEM_CREATE_STATE_ID: string = OfficialStateId.ITEM_CREATE;

export function CanvasLeftToolbar (props: ArtisCanvasLeftToolbarProps): React.JSX.Element {
  useLocale();
  const [menuOpen, setToolMenuOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const escapeVersion = useCanvasEscapeVersion();
  const toolCloseTimerRef = useRef<number | undefined>(undefined);
  const addCloseTimerRef = useRef<number | undefined>(undefined);

  const clearTimer = (ref: { current: number | undefined }): void => {
    if (ref.current !== undefined) {
      window.clearTimeout(ref.current);
      ref.current = undefined;
    }
  };

  // Delay closing so the pointer can cross the 6px gap between trigger and submenu without accidentally dismissing it.
  const scheduleCloseTool = (): void => {
    clearTimer(toolCloseTimerRef);
    toolCloseTimerRef.current = window.setTimeout(() => {
      setToolMenuOpen(false);
    }, 160);
  };
  const scheduleCloseAdd = (): void => {
    clearTimer(addCloseTimerRef);
    addCloseTimerRef.current = window.setTimeout(() => {
      setAddMenuOpen(false);
    }, 160);
  };

  const openToolMenu = (): void => {
    clearTimer(toolCloseTimerRef); clearTimer(addCloseTimerRef); setAddMenuOpen(false); setToolMenuOpen(true);
  };
  const openAddMenu = (): void => {
    clearTimer(addCloseTimerRef); clearTimer(toolCloseTimerRef); setToolMenuOpen(false); setAddMenuOpen(true);
  };

  useEffect(() => () => {
    clearTimer(toolCloseTimerRef); clearTimer(addCloseTimerRef);
  }, []);
  useEffect(() => {
    if (props.locked) {
      setToolMenuOpen(false);
      setAddMenuOpen(false);
    }
  }, [props.locked]);

  useEffect(() => {
    setToolMenuOpen(false);
    setAddMenuOpen(false);
  }, [escapeVersion]);

  const isMove = props.currentStateId === MOVE_STATE_ID;
  const isHand = props.currentStateId === HAND_STATE_ID;
  const marks = useAnnotations();
  const isCreate = props.currentStateId === ITEM_CREATE_STATE_ID;
  const activeCreateType = isCreate ? (props.itemCreateType ?? ItemCreateType.NONE) : undefined;

  const selectTool = (tool: 'move' | 'hand'): void => {
    marks?.leave();
    if (tool === 'move') {
      props.onSetMoveTool();
    } else {
      props.onSetHandTool();
    }
    setToolMenuOpen(false);
  };

  const activeLabel = isMove ? t('canvas:canvasLeftToolbar.select') : isHand ? t('canvas:canvasLeftToolbar.grasp') : isCreate ? t('canvas:canvasLeftToolbar.creation') : t('canvas:canvasLeftToolbar.select');
  const activeToolName: 'move' | 'hand' = isHand ? 'hand' : 'move';

  return (
    <div className='canvas-left-toolbar' aria-label={t('canvas:canvasLeftToolbar.toolbar')} inert={props.locked} onPointerDown={e => {
      e.stopPropagation();
    }}>
      <div
        className='canvas-left-toolbar-tool-group'
        onMouseEnter={() => {
          if (!props.disabled) {
            openToolMenu();
          }
        }}
        onMouseLeave={scheduleCloseTool}
      >
        <button
          type='button'
          className={TOOL_BUTTON_CLASS + ' has-more' + (menuOpen ? ' is-active' : '')}
          data-tooltip={activeLabel}
          data-tooltip-pos={menuOpen ? 'top' : 'right'}
          aria-label={activeLabel}
          aria-haspopup='menu'
          aria-expanded={menuOpen}
          disabled={props.disabled}
          onClick={() => {
            openToolMenu();
          }}
        >
          <Icon name={activeToolName} />
          <span className='ui-toolbar-button-more' aria-hidden='true' />
        </button>
        {menuOpen && (
          <div className='canvas-left-toolbar-menu' role='menu'>
            <button
              type='button'
              role='menuitem'
              className={isMove ? 'is-selected' : ''}
              onClick={() => {
                selectTool('move');
              }}
            >
              <Icon name='move' /><span>{t('canvas:canvasLeftToolbar.selectV')}</span>
            </button>
            <button
              type='button'
              role='menuitem'
              className={isHand ? 'is-selected' : ''}
              onClick={() => {
                selectTool('hand');
              }}
            >
              <Icon name='hand' /><span>{t('canvas:canvasLeftToolbar.gripperH')}</span>
            </button>
          </div>
        )}
      </div>

      <button
        type='button'
        className={TOOL_BUTTON_CLASS + (isCreate && activeCreateType === ItemCreateType.FRAME ? ' is-active' : '')}
        data-tooltip={t('canvas:canvasLeftToolbar.intelligentDrawingBoard')}
        data-tooltip-pos='right'
        aria-label={t('canvas:canvasLeftToolbar.intelligentDrawingBoard')}
        disabled={props.disabled}
        onClick={() => {
          marks?.leave();
          props.onStartCreate(ItemCreateType.FRAME);
        }}
      >
        <Icon name='frame' />
      </button>

      <button
        type='button'
        className={TOOL_BUTTON_CLASS + (activeCreateType === ItemCreateType.RICH_TEXT ? ' is-active' : '')}
        data-tooltip={t('canvas:canvasLeftToolbar.addText')}
        data-tooltip-pos='right'
        aria-label={t('canvas:canvasLeftToolbar.addText')}
        disabled={props.disabled}
        onClick={() => {
          setToolMenuOpen(false);
          setAddMenuOpen(false);
          marks?.leave();
          props.onStartCreate(ItemCreateType.RICH_TEXT);
        }}
      >
        <Icon name='text' />
      </button>

      {marks && <ToolbarButton className={TOOL_BUTTON_CLASS} active={marks.active}
        tooltipPosition='right' label={t('chat:mark.tool')}
        aria-pressed={marks.active} disabled={props.disabled || marks.sending || (marks.active && !!marks.editor)}
        onClick={() => {
          setToolMenuOpen(false);
          setAddMenuOpen(false);
          if (marks.active) { marks.leave(); } else { marks.enter(); }
        }}>
        <Icon name='comment' />
      </ToolbarButton>}
      <span className='canvas-left-toolbar-separator' />

      <div
        className='canvas-left-toolbar-add-group'
        onMouseEnter={() => {
          if (!props.disabled) {
            openAddMenu();
          }
        }}
        onMouseLeave={scheduleCloseAdd}
      >
        <button
          type='button'
          className={TOOL_BUTTON_CLASS + ' has-more' + (addMenuOpen ? ' is-active' : '')}
          data-tooltip={t('canvas:canvasLeftToolbar.add')}
          data-tooltip-pos={addMenuOpen ? 'top' : 'right'}
          aria-label={t('canvas:canvasLeftToolbar.addElement')}
          aria-haspopup='menu'
          aria-expanded={addMenuOpen}
          disabled={props.disabled}
          onClick={() => {
            openAddMenu();
          }}
        >
          <Icon name='plus' />
          <span className='ui-toolbar-button-more' aria-hidden='true' />
        </button>
        {addMenuOpen && (
          <div className='canvas-left-toolbar-menu' role='menu'>
            {props.onUploadFile && <button type='button' role='menuitem' onClick={() => {
              props.onUploadFile?.(); setAddMenuOpen(false);
            }}><Icon name='attach' /><span>{t('app:files.upload')}</span></button>}
            <button type='button' role='menuitem' onClick={() => {
              props.onUploadImage(); setAddMenuOpen(false);
            }}>
              <Icon name='image-generate' /><span>{t('canvas:canvasLeftToolbar.uploadPictures')}</span>
            </button>
            <button type='button' role='menuitem' onClick={() => {
              props.onUploadVideo(); setAddMenuOpen(false);
            }}>
              <Icon name='video-generate' /><span>{t('canvas:canvasLeftToolbar.uploadVideo')}</span>
            </button>
            <button type='button' role='menuitem' onClick={() => {
              props.onUploadEffect(); setAddMenuOpen(false);
            }}>
              <Icon name='effect-generate' /><span>{t('canvas:canvasLeftToolbar.uploadingEffect')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
