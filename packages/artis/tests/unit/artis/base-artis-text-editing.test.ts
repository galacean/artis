// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DefaultSelectionMode, EventEmitter, TextEditMode, TextComponent, spec } from '../../../src/shared';
import type { EditMode, Editor2D, VFXItem } from '../../../src/shared';
import { StateManager, createStatesByIds, OfficialStateId } from '../../../src/core/state';
import { StateGizmoController } from '../../../src/core/gizmo/state-gizmo-controller';
import { GizmoRegistry } from '../../../src/core/gizmo/gizmo-registry';
import { StateTextEditCommand } from '../../../src/core/command/commands/state/state-text-edit-command';

const cleanups: (() => void)[] = [];

afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup());
  document.body.replaceChildren();
});

/** Create runtime text target for entry validation. */
function createText (id = 'text-1', hasComponent = true): VFXItem {
  return {
    type: spec.ItemType.text,
    getInstanceId: () => id,
    getComponent: (component: unknown) => component === TextComponent && hasComponent ? {} : undefined,
  } as unknown as VFXItem;
}

/** Use a real State and Mode to validate the text session without starting the rendering engine. */
function createHarness (items: VFXItem[]) {
  let selectedItems = items;
  let mode: EditMode;
  const events = new EventEmitter<{ editmodechange: [EditMode] }>();
  const selection = {
    getSelectedPlayerItems: () => selectedItems,
    commitSelectedItems: vi.fn((ids: string[]) => {
      selectedItems = items.filter(item => ids.includes(item.getInstanceId()));

      return true;
    }),
  };
  const setActiveEditMode = vi.fn((next: EditMode) => {
    mode.onExit?.();
    mode = next;
    mode.onEnter?.();
    events.emit('editmodechange', mode);
  });
  const selectAllText = vi.fn();
  const owner = {
    ignoreInteraction: false,
    getSelection: () => selection,
    getEngine: () => ({ canvas: { parentElement: document.body } }),
    getActiveEditMode: () => mode,
    setActiveEditMode,
    resetEditMode: () => setActiveEditMode(new DefaultSelectionMode(owner)),
    setActiveTool: vi.fn(),
    getGizmoManager: () => ({ get: () => ({ selectAllText }) }),
    on: events.on.bind(events),
  } as unknown as Editor2D;
  const resolveTextItem = vi.fn((id: string) => items.find(item => item.getInstanceId() === id));
  const runtime = new StateGizmoController(owner, new GizmoRegistry(), undefined, resolveTextItem);
  const states = new StateManager({ runtime });

  mode = new DefaultSelectionMode(owner);
  createStatesByIds([OfficialStateId.MOVE, OfficialStateId.HAND, OfficialStateId.TEXT_EDIT]).forEach(state => states.register(state));
  const off = runtime.bindEditMode(states);

  cleanups.push(() => { off(); mode.onExit?.(); states.dispose(); });

  return { states, owner, setActiveEditMode, selectAllText, resolveTextItem, setSelection: (items: VFXItem[]) => { selectedItems = items; } };
}

describe('文字编辑状态入口', () => {
  it.each(['empty', 'multiple', 'non-text', 'missing-component'] as const)(
    '无有效单选文本时保留原状态和模式，不创建输入框：%s',
    kind => {
      const text = createText('text-1', kind !== 'missing-component');
      const selected = kind === 'empty' ? []
        : kind === 'multiple' ? [text, createText('text-2')]
          : kind === 'non-text' ? [Object.assign(createText(), { type: spec.ItemType.sprite })]
            : [text];
      const { states, owner, setActiveEditMode } = createHarness(selected);
      const previous = owner.getActiveEditMode();

      states.activate('textEdit');
      expect(states.activeState.id).toBe('move');
      expect(owner.getActiveEditMode()).toBe(previous);
      expect(setActiveEditMode).not.toHaveBeenCalled();
      expect(document.querySelector('textarea')).toBeNull();
    },
  );

  it('状态命令按 ID 选中目标并进入会话，重复激活复用会话且可全选', () => {
    const target = createText();
    const { states, owner, setActiveEditMode, selectAllText, setSelection } = createHarness([target]);

    setSelection([]);
    new StateTextEditCommand({ states, itemId: 'text-1', selectAll: true }).execute();
    const mode = owner.getActiveEditMode() as TextEditMode;
    const textarea = document.querySelector('textarea')!;

    expect(states.activeState.id).toBe('textEdit');
    expect(states.activeState.isolated).toBe(false);
    expect(mode).toBeInstanceOf(TextEditMode);
    expect(mode.editingItem).toBe(target);
    expect(owner.getSelection().getSelectedPlayerItems()).toEqual([target]);
    states.activate('textEdit', { itemId: 'text-1', selectAll: true });
    expect(owner.getActiveEditMode()).toBe(mode);
    expect(setActiveEditMode).toHaveBeenCalledOnce();
    expect(selectAllText).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('textarea')).toHaveLength(1);

    states.activate('move');
    expect(owner.getActiveEditMode()).toBeInstanceOf(DefaultSelectionMode);
    expect(mode.editingItem).toBeUndefined();
    expect(textarea.isConnected).toBe(false);
  });

  it('同一状态切换文本目标时释放原输入框并编辑新目标', () => {
    const first = createText();
    const second = createText('text-2');
    const { states, owner } = createHarness([first, second]);

    states.activate('textEdit', { itemId: 'text-1' });
    const firstMode = owner.getActiveEditMode() as TextEditMode;
    const firstTextarea = document.querySelector('textarea')!;

    states.activate('textEdit', { itemId: 'text-2' });
    const secondMode = owner.getActiveEditMode() as TextEditMode;

    expect(secondMode.editingItem).toBe(second);
    expect(firstMode.editingItem).toBeUndefined();
    expect(firstTextarea.isConnected).toBe(false);
    expect(owner.getSelection().getSelectedPlayerItems()).toEqual([second]);
    expect(document.querySelectorAll('textarea')).toHaveLength(1);
  });

  it('旧模式退出改变选区时，仍编辑入口确定的目标并恢复目标选区', () => {
    const target = createText();
    const { states, owner, setSelection } = createHarness([target]);

    owner.setActiveEditMode({
      id: 'custom-edit', canRemainActiveForTool: () => true, createGizmos: () => [],
      onExit: () => setSelection([]),
    });
    states.activate('textEdit');
    expect((owner.getActiveEditMode() as TextEditMode).editingItem).toBe(target);
    expect(owner.getSelection().getSelectedPlayerItems()).toEqual([target]);
  });

  it('原生文本会话同步状态，临时抓手保留会话，原生退出恢复 move', async () => {
    const target = createText();
    const { states, owner } = createHarness([target]);
    const mode = new TextEditMode(owner, target);

    owner.setActiveEditMode(mode);
    await Promise.resolve();
    expect(states.activeState.id).toBe('textEdit');
    states.push('hand');
    states.reapply();
    await Promise.resolve();
    expect(states.activeState.id).toBe('hand');
    expect(owner.getActiveEditMode()).toBe(mode);
    states.pop();
    expect(states.activeState.id).toBe('textEdit');
    owner.resetEditMode();
    await Promise.resolve();
    expect(states.activeState.id).toBe('move');
  });
});
