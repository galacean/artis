// The PlayState holds the business state; the playback of interactive projections are covered by State/Gizmo integration tests.
// @vitest-environment jsdom
import { it, expect, describe } from 'vitest';
import { PlayState } from '../../../src/artis/scene-artis';

describe('PlayState', () => {
  it('只保留业务状态语义，不持有 Gizmo 创建职责', () => {
    const state = new PlayState();

    expect(state.id).toBe('play');
    expect('createGizmos' in state).toBe(false);
    expect('owner' in state).toBe(false);
  });
});
