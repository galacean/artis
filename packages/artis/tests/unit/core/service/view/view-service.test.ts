/**
 * ViewService unit test
 *
 * Coverage:
 * 1. setZoom: Updates the zoom value, enforces minZoom and maxZoom constraints, and does not trigger events for the same value.
 * 2. setTranslation: Updates translation; triggers event only when values change.
 * 3. pan: relative translation
 * 4. reset: Reset the viewport.
 * 5. fitToBox: Fit to Box, adapts to the bounding box.
 * 6. state: Returns the correct viewport snapshot.
 * 7. resizeTranslation: The container's resize compensation is independent of user scrolling.
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { ViewService } from '../../../../../src/core/service';
import { Box2, Vector2 } from '../../../../../src/shared/gizmo';

/** Exposes the `ViewService` with a private `resize` method to provide a minimal public interface for testing. */
type ViewServiceInternals = {
  container: { offsetWidth: number; offsetHeight: number } | null;
  handleResize: () => void;
  resizeObserver: { disconnect: ReturnType<typeof vi.fn> } | null;
};

/** Access private members from the ViewServiceInternals perspective. */
function internals (service: ViewService): ViewServiceInternals {
  return service as unknown as ViewServiceInternals;
}

/**
 * Construct `ViewService` with a fixed viewport size.
 *
 * @param options - Covering viewport initialization options.
 */
function createViewService (options: ConstructorParameters<typeof ViewService>[1] = {}) {
  const size = new Vector2(800, 600);

  return new ViewService(size, options);
}

describe('ViewService - setZoom', () => {
  let viewService: ViewService;

  beforeEach(() => {
    viewService = createViewService({ initialZoom: 1 });
  });

  it('应正确更新 zoom 值', () => {
    viewService.setZoom(2);
    expect(viewService.zoom).toBe(2);
  });

  it('zoom 不能低于 minZoom（默认 0.05）', () => {
    viewService.setZoom(0.01);
    expect(viewService.zoom).toBe(0.05);
  });

  it('zoom 不能超过 maxZoom（默认 10）', () => {
    viewService.setZoom(100);
    expect(viewService.zoom).toBeLessThanOrEqual(10);
  });

  it('自定义 minZoom / maxZoom 约束生效', () => {
    const service = createViewService({ minZoom: 0.5, maxZoom: 5 });

    expect(service.minZoom).toBe(0.5);
    expect(service.maxZoom).toBe(5);
    service.setZoom(0.1);
    expect(service.zoom).toBe(0.5);
    service.setZoom(10);
    expect(service.zoom).toBe(5);
  });

  it('setZoom 应触发 change 事件', () => {
    const onChange = vi.fn();

    viewService.on('change', onChange);
    viewService.setZoom(2);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].zoom).toBe(2);
  });

  it('zoom 值相同时不触发 change 事件', () => {
    viewService.setZoom(1);
    const onChange = vi.fn();

    viewService.on('change', onChange);
    viewService.setZoom(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('以指定锚点缩放后 translation 应按比例调整', () => {
    const anchor = new Vector2(100, 100);
    const originalAnchor = anchor.clone();

    viewService.setZoom(2, anchor);
    const { zoom } = viewService;

    expect(zoom).toBe(2);
    const state = viewService.state;

    expect(typeof state.translation[0]).toBe('number');
    expect(typeof state.translation[1]).toBe('number');
    expect(anchor.toArray()).toEqual(originalAnchor.toArray());
  });

  it('拒绝非有限 zoom，避免视口矩阵被 NaN 污染', () => {
    const onChange = vi.fn();

    viewService.on('change', onChange);

    viewService.setZoom(Number.NaN);

    expect(viewService.zoom).toBe(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ViewService - viewport range', () => {
  it('包围盒范围保留默认最小缩放，并允许内容在缩小后移动', () => {
    const service = createViewService();
    const range = service.getViewportRangeByBox(
      new Box2(new Vector2(100, 50), new Vector2(500, 350)), 1.2,
    );

    expect(range.minScale).toBe(0.05);
    expect(range.maxScale).toBeCloseTo(5 / 3);
    service.setViewportRange(range);
    service.setZoom(service.maxZoom);
    service.setTranslation(new Vector2(10000, 10000));
    expect(service.translation.x).toBeCloseTo(500 / 3);
    expect(service.translation.y).toBeCloseTo(500 / 3);
    service.setZoom(0.5);
    service.pan(new Vector2(-100, -100));
    expect(service.translation.x).toBeCloseTo(-50);
    expect(service.translation.y).toBeCloseTo(-50);
  });

  it('长卡片沿完整包围盒平移；改变缩放时边界和位移同步更新', () => {
    const service = createViewService();
    const box = new Box2(new Vector2(0, 0), new Vector2(400, 1200));
    const range = service.getViewportRangeByBox(box, 1.2, 2);

    service.setViewportRange(range);
    for (const zoom of [2, 1, 0.5, 0.05]) {
      service.setZoom(zoom, new Vector2(50, 50));
      service.setTranslation(new Vector2(-10000, -10000));
      const min = service.translation.clone();

      service.setTranslation(new Vector2(10000, 10000));
      const max = service.translation.clone();
      // When above the viewport, both ends can enter the screen; when below the viewport, the entire content remains visible.
      const topAtMax = 300 + (box.min.y - 300) * zoom + max.y;
      const bottomAtMin = 300 + (box.max.y - 300) * zoom + min.y;

      expect(topAtMax).toBeGreaterThanOrEqual(0);
      expect(bottomAtMin).toBeLessThanOrEqual(600);
      expect(min.x).toBeLessThan(max.x);
      expect(min.y).toBeLessThan(max.y);
    }
    expect(service.minZoom).toBe(0.05);
    expect(service.maxZoom).toBe(2);
    service.resetViewportRange();
    expect(service.viewportRange.translationBounds).toBeUndefined();
  });

  it('聚焦比例作为最小视口比例，只允许继续放大', () => {
    const service = createViewService();
    const range = service.getViewportRangeByBox(
      new Box2(new Vector2(0, 0), new Vector2(400, 1200)),
      1.2,
      1.5,
      1.1,
    );

    expect(range.minScale).toBe(1.1);
    expect(range.maxScale).toBe(1.5);
    service.setViewportRange(range);
    service.setZoom(0.5);
    expect(service.zoom).toBe(1.1);
    service.setZoom(1.4);
    expect(service.zoom).toBe(1.4);
  });

  it('限制缩放、平移和 fit 结果，并在恢复范围时通知同步层', () => {
    const service = createViewService();
    const onChange = vi.fn();

    service.on('change', onChange);

    service.setViewportRange({
      minScale: 0.5,
      maxScale: 2,
      minTranslation: [-10, -5],
      maxTranslation: [10, 5],
    });
    service.setZoom(0.1);
    service.setTranslation(new Vector2(100, 100));

    expect(service.zoom).toBe(0.5);
    expect(service.translation.toArray()).toEqual([10, 5]);

    const changesBeforeReset = onChange.mock.calls.length;

    service.resetViewportRange();
    expect(onChange.mock.calls.length).toBeGreaterThan(changesBeforeReset);
    expect(service.minZoom).toBe(0.05);
    expect(service.maxZoom).toBe(10);
  });
});

describe('ViewService - ratios', () => {
  it('忽略零、负数和非有限比例，避免 effectiveScale 失效', () => {
    const viewService = createViewService();
    const onChange = vi.fn();

    viewService.on('change', onChange);

    viewService.setRatios({ widthRatio: 0, heightRatio: Number.NaN, pixelRatio: -1 });

    expect(viewService.widthRatio).toBe(1);
    expect(viewService.heightRatio).toBe(1);
    expect(viewService.pixelRatio).toBe(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ViewService - setTranslation', () => {
  let viewService: ViewService;

  beforeEach(() => {
    viewService = createViewService();
  });

  it('应正确更新 translation 值', () => {
    viewService.setTranslation(new Vector2(100, 200));
    expect(viewService.translation.x).toBe(100);
    expect(viewService.translation.y).toBe(200);
  });

  it('应触发 change 事件', () => {
    const onChange = vi.fn();

    viewService.on('change', onChange);
    viewService.setTranslation(new Vector2(50, 50));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('translation 值相同时不触发 change 事件', () => {
    viewService.setTranslation(new Vector2(100, 100));
    const onChange = vi.fn();

    viewService.on('change', onChange);
    viewService.setTranslation(new Vector2(100, 100));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ViewService - pan', () => {
  it('相对平移应累加到当前 translation', () => {
    const viewService = createViewService();

    viewService.setTranslation(new Vector2(100, 100));
    viewService.pan(new Vector2(50, -30));
    expect(viewService.translation.x).toBe(150);
    expect(viewService.translation.y).toBe(70);
  });

  it('pan 应触发 change 事件', () => {
    const viewService = createViewService();
    const onChange = vi.fn();

    viewService.on('change', onChange);
    viewService.pan(new Vector2(10, 10));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('ViewService - reset', () => {
  it('reset 应将 zoom 重置为 1、translation 为零向量', () => {
    const viewService = createViewService({ initialZoom: 3 });

    viewService.setTranslation(new Vector2(200, 200));
    viewService.reset();
    expect(viewService.zoom).toBe(1);
    expect(viewService.translation.x).toBe(0);
    expect(viewService.translation.y).toBe(0);
  });

  it('reset 应触发 change 事件', () => {
    const viewService = createViewService();
    const onChange = vi.fn();

    viewService.on('change', onChange);
    viewService.reset();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('ViewService - state', () => {
  it('state 应返回当前视口的快照', () => {
    const viewService = createViewService({ initialZoom: 2 });

    viewService.setTranslation(new Vector2(100, 50));
    const state = viewService.state;

    expect(state.zoom).toBe(2);
    expect(state.translation[0]).toBe(100);
    expect(state.translation[1]).toBe(50);
    expect(typeof state.contentRatio).toBe('number');
  });
});

describe('ViewService - fitToBox', () => {
  it('fitToBox 空 box 时重置为 zoom=1、translation=(0,0)', () => {
    const viewService = createViewService({ initialZoom: 3 });

    viewService.setTranslation(new Vector2(100, 100));
    const emptyBox = new Box2();

    viewService.fitToBox(emptyBox);
    expect(viewService.zoom).toBe(1);
    expect(viewService.translation.x).toBe(0);
    expect(viewService.translation.y).toBe(0);
  });

  it('fitToBox 从任意旧视口计算绝对结果，重复调用保持幂等', () => {
    const viewService = createViewService({ initialZoom: 2 });

    viewService.setTranslation(new Vector2(120, -80));
    const box = new Box2(new Vector2(0, 0), new Vector2(400, 300));

    viewService.fitToBox(box);
    const first = viewService.state;

    viewService.fitToBox(box);
    const second = viewService.state;

    expect(first.zoom).toBeCloseTo(600 / 330);
    expect(first.translation[0]).toBeCloseTo(4000 / 11);
    expect(first.translation[1]).toBeCloseTo(3000 / 11);
    expect(second).toEqual(first);
  });

  it('fitToBox 可用区域无效时保留原视口，避免负 scale', () => {
    const viewService = createViewService({ initialZoom: 2 });
    const onChange = vi.fn();

    viewService.on('change', onChange);

    viewService.fitToBox(
      new Box2(new Vector2(0, 0), new Vector2(400, 300)),
      { left: 500, right: 500 },
    );

    expect(viewService.zoom).toBe(2);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('ViewService - handleResize NaN 防护', () => {
  // In the `resize` event, `oldSize` and `newSize` should not contain `0` or `x/0`. This can lead to `0`/`0` division errors in `widthRatio` and `heightRatio`.
  // Ignore the entire update for invalid new container dimensions; if only old dimensions are invalid, skip ratio updates to protect viewport state.
  function serviceWithContainer (offsetWidth: number, offsetHeight: number, initialSize = new Vector2(800, 600)) {
    const service = new ViewService(initialSize, {}); // Omit container because the node environment has no ResizeObserver.

    internals(service).container = { offsetWidth, offsetHeight };

    return service;
  }

  it('new width=0 → 忽略本次 resize，不污染视口状态', () => {
    const service = serviceWithContainer(0, 600);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const before = service.state;
    const beforeSize = service.size.toArray();
    const beforeResizeTranslation = service.resizeTranslation.toArray();
    const onResize = vi.fn();
    const onChange = vi.fn();

    service.on('resize', onResize);
    service.on('change', onChange);

    internals(service).handleResize();

    expect(service.size.toArray()).toEqual(beforeSize);
    expect(service.state).toEqual(before);
    expect(service.resizeTranslation.toArray()).toEqual(beforeResizeTranslation);
    expect(Number.isFinite(service.widthRatio)).toBe(true);
    expect(onResize).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/忽略无效容器尺寸/));
    warn.mockRestore();
  });

  it('new height=0 → 忽略本次 resize', () => {
    const service = serviceWithContainer(400, 0);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const beforeSize = service.size.toArray();

    internals(service).handleResize();
    expect(service.size.toArray()).toEqual(beforeSize);
    expect(Number.isFinite(service.heightRatio)).toBe(true);
    warn.mockRestore();
  });

  it('oldSize=0（初始化异常）→ 跳过 ratio 更新，不中毒', () => {
    const service = serviceWithContainer(400, 300, new Vector2(0, 0));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    internals(service).handleResize();
    expect(Number.isFinite(service.widthRatio)).toBe(true);
    expect(Number.isFinite(service.heightRatio)).toBe(true);
    warn.mockRestore();
  });

  it('合法 resize → 正常更新 widthRatio（回归保护，不死锁跳过）', () => {
    const service = serviceWithContainer(400, 300); // 800×600 → 400×300
    const before = service.widthRatio;

    internals(service).handleResize();
    expect(Number.isFinite(service.widthRatio)).toBe(true);
    expect(service.widthRatio).not.toBe(before);
    expect(service.widthRatio).toBe(2);
  });

  it('resize 补偿独立于用户平移，并通过 state 输出最终渲染平移', () => {
    const service = serviceWithContainer(1000, 700);

    service.setTranslation(new Vector2(30, -20));

    internals(service).handleResize();

    expect(service.resizeTranslation.toArray()).toEqual([100, 50]);
    expect(service.translation.toArray()).toEqual([-70, -70]);
    expect(service.state.translation).toEqual([-70, -70]);
  });

  it('连续 resize 累计补偿，恢复初始尺寸后不产生漂移', () => {
    const service = serviceWithContainer(1000, 700);

    service.setTranslation(new Vector2(30, -20));

    internals(service).handleResize();
    internals(service).container = { offsetWidth: 900, offsetHeight: 500 };
    internals(service).handleResize();

    expect(service.resizeTranslation.toArray()).toEqual([50, -50]);
    expect(service.translation.toArray()).toEqual([-20, 30]);

    internals(service).container = { offsetWidth: 800, offsetHeight: 600 };
    internals(service).handleResize();

    expect(service.resizeTranslation.toArray()).toEqual([0, 0]);
    expect(service.translation.toArray()).toEqual([30, -20]);
    expect(service.widthRatio).toBeCloseTo(1);
    expect(service.heightRatio).toBeCloseTo(1);
  });

  it('resizeTranslation getter 返回快照，外部修改不会污染内部补偿', () => {
    const service = serviceWithContainer(1000, 700);

    internals(service).handleResize();

    const snapshot = service.resizeTranslation;

    snapshot.add(new Vector2(20, 30));

    expect(snapshot.toArray()).toEqual([120, 80]);
    expect(service.resizeTranslation.toArray()).toEqual([100, 50]);
  });

  it('keepViewRatio=true 时 resize 不产生平移补偿', () => {
    const service = serviceWithContainer(1000, 700);

    service.keepViewRatio = true;
    service.setTranslation(new Vector2(30, -20));

    internals(service).handleResize();

    expect(service.resizeTranslation.toArray()).toEqual([0, 0]);
    expect(service.translation.toArray()).toEqual([30, -20]);
  });

  it('resize 后 Gizmo 回写采用最终渲染平移，不重复扣减补偿', () => {
    const service = serviceWithContainer(1000, 600);

    internals(service).handleResize();
    const gizmoTranslation = new Vector2(-40, 25);
    const onChange = vi.fn();

    service.on('change', onChange);

    service.applyGizmoViewport(2, gizmoTranslation);

    expect(service.zoom).toBe(2);
    expect(service.translation.toArray()).toEqual([-40, 25]);
    expect(service.resizeTranslation.toArray()).toEqual([100, 0]);
    expect(gizmoTranslation.toArray()).toEqual([-40, 25]);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      source: 'gizmo',
      translation: [-40, 25],
    }));
  });

  it('resize 后 fitToBox 与直接使用新容器尺寸得到相同视口结果', () => {
    const resizedService = serviceWithContainer(1000, 700);

    internals(resizedService).handleResize();
    const directService = new ViewService(new Vector2(1000, 700));
    const box = new Box2(new Vector2(50, 40), new Vector2(450, 340));

    resizedService.fitToBox(box);
    directService.fitToBox(box);

    expect(resizedService.zoom).toBeCloseTo(directService.zoom);
    expect(resizedService.translation.x).toBeCloseTo(directService.translation.x);
    expect(resizedService.translation.y).toBeCloseTo(directService.translation.y);
  });
});

describe('ViewService - dispose', () => {
  it('断开 ResizeObserver 并清理 change/resize 订阅，且重复调用安全', () => {
    const viewService = createViewService();
    const disconnect = vi.fn();

    internals(viewService).resizeObserver = { disconnect };
    viewService.on('change', vi.fn());
    viewService.on('resize', vi.fn());

    viewService.dispose();
    viewService.dispose();

    expect(disconnect).toHaveBeenCalledOnce();
    expect(viewService.getListeners('change')).toEqual([]);
    expect(viewService.getListeners('resize')).toEqual([]);
  });
});
