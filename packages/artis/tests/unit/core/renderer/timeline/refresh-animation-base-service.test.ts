/**
 * "RefreshAnimationBaseService unit test"
 *
 * Verify the core logic refreshing GE animation baselines after editing; stubs simulate GE 2.10 @internal node trees:
 * - For TransformPlayable bound to the item and animated, reset originalTransform to the current transform.
 * - Skip to the playable part without matching, without animation, and not starting.
 * - Preserve originalTransform.path keyframe curves unchanged.
 * - The node tree is missing or abnormal → no-op, no exception is thrown
 *
 * Stubs cover artis traversal/reset boundaries; Player runtime still guarantees real TransformPlayable curve behavior.
 */
import { it, vi, expect, describe } from 'vitest';
import { RefreshAnimationBaseService } from '../../../../../src/core/renderer/timeline';
import type {
  TrackInstanceLike,
  TransformPlayableLike,
  TransformLike,
} from '../../../../../src/core/renderer/timeline/types';
import type { Player, VFXItem } from '../../../../../src/shared';

/**
 * Build a Player stub exposing GE internal timeline roots.
 *
 * @param roots - The root `TrackInstance` node of the timeline.
 */
function makePlayer (roots: TrackInstanceLike[]): Player {
  return {
    getCompositions: () => [
      {
        getComponent: () => ({ _timelineInstance: { masterTrackInstances: roots } }),
      },
    ],
  } as unknown as Player;
}

/**
 * Construct a time-line node that is recursive for traversal.
 *
 * @param playables - The current node mixer holds a `Playable`.
 * @param children - Child TrackInstance node.
 */
function makeNode (playables: TransformPlayableLike[], children: TrackInstanceLike[] = []): TrackInstanceLike {
  return { mixer: { clipPlayables: playables }, children };
}

/**
 * Construct a TransformPlayable object, animation channel, and start state.
 *
 * @param opts - The bound object and animation, as well as baseline state, for Playable.
 */
function makePlayable (opts: {
  boundObject: unknown;
  hasAnimation?: boolean;
  withOriginalTransform?: boolean;
}): TransformPlayableLike {
  const positionOverLifetime = opts.hasAnimation ? { linearX: 1 } : undefined;
  const sizeOverLifetime = undefined;
  const rotationOverLifetime = undefined;
  const originalTransform = opts.withOriginalTransform === false
    ? undefined
    : {
      position: { copyFrom: vi.fn() },
      rotation: { copyFrom: vi.fn() },
      scale: { set: vi.fn() },
      path: 'preserved-curve', // Keyframe curves; rebase must not touch them.
    };

  return { boundObject: opts.boundObject, positionOverLifetime, sizeOverLifetime, rotationOverLifetime, originalTransform };
}

/** Construct an element transform for validating baseline resets in animations. */
function makeItemTransform (): TransformLike {
  return {
    position: { x: 100, y: 200, z: 0 },
    getRotation: () => ({ x: 0, y: 0, z: 0.5 }),
    scale: { x: 2, y: 3, z: 4 },
  } as unknown as TransformLike;
}

/** Construct a binding between a fixed ID and the target element. */
function makeItem (): VFXItem {
  return { transform: makeItemTransform(), id: 'TARGET' } as unknown as VFXItem;
}

describe('RefreshAnimationBaseService', () => {
  it('命中绑定目标 item 且带动画的 playable：originalTransform 重设为当前 transform', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const playable = makePlayable({ boundObject: item, hasAnimation: true });

    service.refreshByItem(makePlayer([makeNode([playable])]), item);

    const orig = playable.originalTransform!;

    expect(orig.position!.copyFrom).toHaveBeenCalledWith(item.transform.position);
    expect(orig.rotation!.copyFrom).toHaveBeenCalledWith(item.transform.getRotation());
    // The `scale.set` method is equivalent to `TransformPlayable.start()` with the parameters `(sx, sy, sx)`.
    expect(orig.scale!.set).toHaveBeenCalledWith(2, 3, 2);
  });

  it('originalTransform.path（关键帧曲线）保留不动', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const playable = makePlayable({ boundObject: item, hasAnimation: true });

    service.refreshByItem(makePlayer([makeNode([playable])]), item);

    expect(playable.originalTransform!.path).toBe('preserved-curve');
  });

  it('boundObject 不是目标 item 的 playable 跳过（originalTransform 不被改写）', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const otherPlayable = makePlayable({ boundObject: {}, hasAnimation: true });
    const matching = makePlayable({ boundObject: item, hasAnimation: true });

    service.refreshByItem(makePlayer([makeNode([otherPlayable, matching])]), item);

    expect(otherPlayable.originalTransform!.position!.copyFrom).not.toHaveBeenCalled();
    expect(matching.originalTransform!.position!.copyFrom).toHaveBeenCalled();
  });

  it('无动画（positionOverLifetime/sizeOverLifetime/rotationOverLifetime 均空）的 playable 跳过', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const noAnim = makePlayable({ boundObject: item, hasAnimation: false });

    service.refreshByItem(makePlayer([makeNode([noAnim])]), item);

    expect(noAnim.originalTransform!.position!.copyFrom).not.toHaveBeenCalled();
  });

  it('尚未 start（无 originalTransform）的 playable 跳过，不抛错', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const notStarted = makePlayable({ boundObject: item, hasAnimation: true, withOriginalTransform: false });

    expect(() => service.refreshByItem(makePlayer([makeNode([notStarted])]), item)).not.toThrow();
  });

  it('沿 children 递归：嵌套层级的匹配 playable 同样被 rebase', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const deepPlayable = makePlayable({ boundObject: item, hasAnimation: true });
    const root = makeNode([makePlayable({ boundObject: {}, hasAnimation: true })], [
      makeNode([deepPlayable]),
    ]);

    service.refreshByItem(makePlayer([root]), item);

    expect(deepPlayable.originalTransform!.position!.copyFrom).toHaveBeenCalled();
  });

  it('多个根节点（masterTrackInstances 多项）都被遍历', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const p1 = makePlayable({ boundObject: item, hasAnimation: true });
    const p2 = makePlayable({ boundObject: item, hasAnimation: true });

    service.refreshByItem(makePlayer([makeNode([p1]), makeNode([p2])]), item);

    expect(p1.originalTransform!.position!.copyFrom).toHaveBeenCalled();
    expect(p2.originalTransform!.position!.copyFrom).toHaveBeenCalled();
  });

  it('节点树缺失（无 _timelineInstance / masterTrackInstances）→ no-op 不抛错', () => {
    const service = new RefreshAnimationBaseService();
    const playerNoTimeline = {
      getCompositions: () => [{ getComponent: () => ({ /* No _timelineInstance */ }) }],
    };
    const playerEmpty = {
      getCompositions: () => [{ getComponent: () => ({ _timelineInstance: { masterTrackInstances: [] } }) }],
    };
    const playerNoComp = { getCompositions: () => [] };

    expect(() => service.refreshByItem(playerNoTimeline as unknown as Player, makeItem())).not.toThrow();
    expect(() => service.refreshByItem(playerEmpty as unknown as Player, makeItem())).not.toThrow();
    expect(() => service.refreshByItem(playerNoComp as unknown as Player, makeItem())).not.toThrow();
  });

  it('遍历中节点结构异常 → 降级 console.warn，不阻断整体流程', () => {
    const service = new RefreshAnimationBaseService();
    const item = makeItem();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const badNode = {
      /** Return the test mixer and simulate a read failure. */
      get mixer () {
        throw new Error('boom');
      },
      children: [],
    };
    const goodPlayable = makePlayable({ boundObject: item, hasAnimation: true });
    const goodNode = makeNode([goodPlayable]);

    expect(() => service.refreshByItem(makePlayer([badNode as unknown as TrackInstanceLike, goodNode]), item)).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });
});
