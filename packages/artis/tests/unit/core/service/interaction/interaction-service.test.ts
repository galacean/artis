import { it, vi, expect, describe } from 'vitest';
import type { CameraProvider, ViewInteractionParam } from '../../../../../src/core/service/interaction/types';
import { ViewService, InteractionService } from '../../../../../src/core/service';
import { Box2, Matrix4, Vector2, Vector3, Quaternion, viewSizeToNDC } from '../../../../../src/shared/gizmo';
import { spec } from '../../../../../src/shared';

/** The camera matrix information returned by the CameraProvider. */
type CameraInfo = NonNullable<ReturnType<CameraProvider['getCameraInfo']>>;

/** Configure the InteractionService with a unit matrix and a standard viewport. */
function createMockConfig () {
  return {
    viewportProvider: {
      getViewport: vi.fn((): ViewInteractionParam => ({
        width: 800,
        height: 600,
        scale: 1,
        translation: new Vector2(),
        contentRatio: 1,
        resizeTranslation: new Vector2(),
      })),
    },
    cameraProvider: {
      getCameraInfo: vi.fn((): CameraInfo | undefined => ({
        viewProjectionMatrix: new Matrix4(),
        inverseViewProjectionMatrix: new Matrix4().invert(),
        viewMatrix: new Matrix4(),
        viewportMatrix: new Matrix4(),
      })),
    },
    itemTransformProvider: {
      getWorldMatrix: vi.fn(() => new Matrix4()),
    },
  };
}

/**
 * Construct an InteractionService using the specified provider.
 *
 * @param config - Viewport, camera, and transform providers.
 */
function createInteractionService (config = createMockConfig()) {
  return new InteractionService(config);
}

describe('InteractionService - 构造函数', () => {
  it('应正确初始化', () => {
    const service = createInteractionService();

    expect(service).toBeDefined();
    expect(service.viewportParam).toBeDefined();
    expect(service.cameraParam).toBeDefined();
  });
});

describe('InteractionService - refreshViewport', () => {
  it('应从 Provider 刷新视口参数，并持有 translation 快照', () => {
    const config = createMockConfig();
    const translation = new Vector2(20, -10);
    const resizeTranslation = new Vector2(100, 50);

    config.viewportProvider.getViewport.mockReturnValue({
      width: 1000,
      height: 700,
      scale: 1.5,
      contentRatio: 0.8,
      translation,
      resizeTranslation,
    });
    const service = createInteractionService(config);

    service.refreshViewport();

    translation.add(new Vector2(1, 1));
    resizeTranslation.add(new Vector2(1, 1));

    expect(service.viewportParam.width).toBe(1000);
    expect(service.viewportParam.height).toBe(700);
    expect(service.viewportParam.scale).toBe(1.5);
    expect(service.viewportParam.contentRatio).toBe(0.8);
    expect(service.viewportParam.translation.toArray()).toEqual([20, -10]);
    expect(service.viewportParam.resizeTranslation.toArray()).toEqual([100, 50]);
  });
});

describe('InteractionService - refreshCamera', () => {
  it('应从 Provider 刷新相机参数', () => {
    const config = createMockConfig();
    const service = createInteractionService(config);

    service.refreshCamera();

    expect(config.cameraProvider.getCameraInfo).toHaveBeenCalled();
    expect(service.cameraParam.viewProjectionMatrix).toBeDefined();
  });

  it('Provider 返回 undefined 时不应报错', () => {
    const config = createMockConfig();

    config.cameraProvider.getCameraInfo.mockImplementation(() => undefined);
    const service = createInteractionService(config);

    expect(() => service.refreshCamera()).not.toThrow();
  });
});

describe('InteractionService - getViewPositionByPixelPoint', () => {
  it('组合用户平移与 resize 补偿，且不修改输入点', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 2,
      translation: new Vector2(-70, 20),
      rulerWidth: 0,
      contentRatio: 0.8,
      resizeTranslation: new Vector2(100, -50),
    };
    const point = new Vector2(100, 100);

    const result = service.getViewPositionByPixelPoint(point);

    expect(result.toArray()).toEqual([-70, -180]);
    expect(point.toArray()).toEqual([100, 100]);
  });
});

describe('InteractionService - getPixelPositionByViewPoint', () => {
  it('应正确转换视口坐标到像素坐标', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 1,
      translation: new Vector2(0, 0),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(),
    };

    const result = service.getPixelPositionByViewPoint(new Vector2(100, 100));

    expect(result).toBeDefined();
    expect(result.x).toBeDefined();
    expect(result.y).toBeDefined();
  });
});

describe('InteractionService - getViewBoxByPixelBox', () => {
  it('应正确转换包围盒', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 1,
      translation: new Vector2(0, 0),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(),
    };

    const box = new Box2(new Vector2(0, 0), new Vector2(100, 100));
    const result = service.getViewBoxByPixelBox(box);

    expect(result).toBeDefined();
    expect(result.isEmpty()).toBe(false);
  });
});

describe('InteractionService - getPixelBoxByViewBox', () => {
  it('应移除当前缩放和平移并恢复基准像素包围盒', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 2,
      translation: new Vector2(120, -80),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(75, -45),
    };

    const pixelBox = new Box2(new Vector2(100, 150), new Vector2(300, 350));
    const viewBox = service.getViewBoxByPixelBox(pixelBox);
    const result = service.getPixelBoxByViewBox(viewBox);

    expect(result.min.x).toBeCloseTo(pixelBox.min.x);
    expect(result.min.y).toBeCloseTo(pixelBox.min.y);
    expect(result.max.x).toBeCloseTo(pixelBox.max.x);
    expect(result.max.y).toBeCloseTo(pixelBox.max.y);
  });

  it('应还原旋转元素四角形成的轴对齐视图包围盒', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 2,
      translation: new Vector2(120, -80),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(),
    };
    const itemCenter = new Vector2(250, 200);
    const angle = Math.PI / 6;
    const rotatedCorners = [
      new Vector2(150, 150),
      new Vector2(350, 150),
      new Vector2(350, 250),
      new Vector2(150, 250),
    ].map(point => point.rotateAround(itemCenter, angle));
    const viewportCenter = new Vector2(400, 300);
    const viewBox = new Box2().setFromPoints(rotatedCorners.map(point => (
      point.clone()
        .subtract(viewportCenter)
        .multiply(service.viewportParam.scale)
        .add(viewportCenter)
        .add(service.viewportParam.translation)
    )));
    const inputSnapshot = viewBox.clone();

    const result = service.getPixelBoxByViewBox(viewBox);

    const expectedHalfWidth = 100 * Math.cos(angle) + 50 * Math.sin(angle);
    const expectedHalfHeight = 100 * Math.sin(angle) + 50 * Math.cos(angle);

    expect(result.min.x).toBeCloseTo(itemCenter.x - expectedHalfWidth);
    expect(result.min.y).toBeCloseTo(itemCenter.y - expectedHalfHeight);
    expect(result.max.x).toBeCloseTo(itemCenter.x + expectedHalfWidth);
    expect(result.max.y).toBeCloseTo(itemCenter.y + expectedHalfHeight);
    expect(viewBox.equals(inputSnapshot)).toBe(true);
  });
});

describe('InteractionService - getViewSizeByPixelSize', () => {
  it('应正确转换像素尺寸到视口尺寸', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 2,
      translation: new Vector2(0, 0),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(),
    };

    const result = service.getViewSizeByPixelSize(new Vector2(100, 100));

    expect(result.x).toBe(200);
    expect(result.y).toBe(200);
  });
});

describe('InteractionService - getPixelSizeByViewSize', () => {
  it('应正确转换视口尺寸到像素尺寸', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 2,
      translation: new Vector2(0, 0),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(),
    };

    const result = service.getPixelSizeByViewSize(new Vector2(200, 200));

    expect(result.x).toBe(100);
    expect(result.y).toBe(100);
  });
});

describe('InteractionService - getNDCPositionByViewPosition', () => {
  it('应正确转换视口坐标到 NDC', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 1,
      translation: new Vector2(0, 0),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(),
    };

    const result = service.getNDCPositionByViewPosition(new Vector2(400, 300));

    expect(result).toBeDefined();
    expect(result.x).toBeDefined();
    expect(result.y).toBeDefined();
  });
});

describe('InteractionService - refreshCameraByRawConfig', () => {
  it('应通过原始相机配置刷新相机参数', () => {
    const service = createInteractionService();

    service.refreshCameraByRawConfig({
      near: 0.1,
      far: 1000,
      fov: 60,
      aspect: 1.33,
      position: [0, 0, 8],
      clipMode: 1,
    });

    expect(service.cameraParam.position).toBeDefined();
    expect(service.cameraParam.viewProjectionMatrix).toBeDefined();
    expect(service.cameraParam.inverseViewProjectionMatrix).toBeDefined();
  });
});

describe('InteractionService - initInteractionPlane', () => {
  it('应初始化交互平面', () => {
    const service = createInteractionService();

    service.cameraParam.focusPosition = new Vector3(0, 0, 0);
    service.cameraParam.rotation = new Vector3(0, 0, 0);

    service.initInteractionPlane();

    expect(service.plane).toBeDefined();
  });
});

describe('InteractionService - projectPoint', () => {
  it('应将世界坐标投影到视口坐标', () => {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale: 1,
      translation: new Vector2(0, 0),
      rulerWidth: 0,
      contentRatio: 1,
      resizeTranslation: new Vector2(),
    };
    service.cameraParam.viewProjectionMatrix = new Matrix4();

    const result = service.projectPoint(new Vector3(0, 0, 0));

    expect(result).toBeDefined();
    expect(result.x).toBeDefined();
    expect(result.y).toBeDefined();
  });
});

describe('InteractionService - 尺寸换算边界', () => {
  function createServiceWithFactors (scale: number, contentRatio: number) {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800,
      height: 600,
      scale,
      contentRatio,
      translation: new Vector2(),
      resizeTranslation: new Vector2(),
      rulerWidth: 0,
    };

    return service;
  }

  it('像素尺寸进入反投影前只应用用户 zoom，contentRatio 由相机矩阵处理', () => {
    const service = createServiceWithFactors(2, 1.5);

    const result = service.getViewSizeByPixelSize(new Vector2(100, 80));

    expect(result.toArray()).toEqual([200, 160]);
  });

  it.each([0.5, 1, 1.5])('contentRatio=%s 时视口尺寸只移除用户 zoom', contentRatio => {
    const service = createServiceWithFactors(2, contentRatio);
    const viewSize = new Vector2(300, 240);

    const result = service.getPixelSizeByViewSize(viewSize);

    expect(result.x).toBeCloseTo(150);
    expect(result.y).toBeCloseTo(120);
    expect(viewSize.toArray()).toEqual([300, 240]);
  });

  it.each([0.4, 1, 2.5])('zoom=%s 时世界尺寸回写保持原逻辑尺寸', zoom => {
    const size = new Vector2(800, 600);
    const viewService = new ViewService(size.clone(), { initialZoom: zoom });
    const service = createMatrixBackedService(viewService, size, spec.CameraClipMode.portrait);
    const logicalSize = new Vector2(1200, 800);

    const worldSize = service.getWorldSizeByPixelSize(logicalSize);
    const syncedSize = service.getPixelSizeByWorldSize(worldSize);

    expect(syncedSize.x).toBeCloseTo(logicalSize.x, 5);
    expect(syncedSize.y).toBeCloseTo(logicalSize.y, 5);
  });

  it('不同 zoom 下相同逻辑尺寸得到相同世界尺寸', () => {
    const size = new Vector2(800, 600);
    const logicalSize = new Vector2(1200, 800);
    const worldSizes = [0.5, 1, 2].map(zoom => {
      const viewService = new ViewService(size.clone(), { initialZoom: zoom });

      return createMatrixBackedService(viewService, size, spec.CameraClipMode.portrait)
        .getWorldSizeByPixelSize(logicalSize);
    });

    expect(worldSizes[0].x).toBeCloseTo(worldSizes[1].x, 5);
    expect(worldSizes[0].y).toBeCloseTo(worldSizes[1].y, 5);
    expect(worldSizes[2].x).toBeCloseTo(worldSizes[1].x, 5);
    expect(worldSizes[2].y).toBeCloseTo(worldSizes[1].y, 5);
  });
});

const CAMERA = {
  near: 0.1,
  far: 40,
  fov: 60,
  position: [0, 0, 8] as [number, number, number],
};

/** Construct an InteractionService with a real perspective projection in the order of the Renderer.applyViewportToPlayer matrix. */
function createMatrixBackedService (
  viewService: ViewService,
  size: Vector2,
  clipMode: spec.CameraClipMode,
): InteractionService {
  const projectionMatrix = new Matrix4().perspective(
    CAMERA.fov * Math.PI / 180,
    size.x / size.y,
    CAMERA.near,
    CAMERA.far,
    clipMode === spec.CameraClipMode.portrait,
  );
  const viewMatrix = new Matrix4()
    .compose(new Vector3(...CAMERA.position), new Quaternion(), new Vector3(1, 1, 1))
    .invert();
  const pureVP = new Matrix4().multiplyMatrices(projectionMatrix, viewMatrix);
  const ndcTranslation = viewSizeToNDC(viewService.translation, size);
  const effectiveScale = viewService.zoom * viewService.contentRatio;
  const viewportMatrix = new Matrix4().compose(
    new Vector3(ndcTranslation.x, ndcTranslation.y, 0),
    new Quaternion(),
    new Vector3(effectiveScale, effectiveScale, 1),
  );
  const viewProjectionMatrix = viewportMatrix.clone().multiply(pureVP);
  const service = new InteractionService({
    viewportProvider: {
      getViewport: () => ({
        width: size.x,
        height: size.y,
        scale: viewService.zoom,
        contentRatio: viewService.contentRatio,
        translation: viewService.translation,
        resizeTranslation: viewService.resizeTranslation,
      }),
    },
    cameraProvider: {
      getCameraInfo: () => ({
        viewProjectionMatrix: viewProjectionMatrix.clone(),
        inverseViewProjectionMatrix: viewProjectionMatrix.clone().invert(),
        viewMatrix: viewMatrix.clone(),
        viewportMatrix: viewportMatrix.clone(),
      }),
    },
    itemTransformProvider: { getWorldMatrix: () => new Matrix4() },
  });

  service.refreshViewport();
  service.refreshCamera();
  service.initInteractionPlane();

  return service;
}

/** Exposes the private `resize` entry point of the `ViewService` with the smallest testable surface. */
type ResizableViewService = {
  container: { offsetWidth: number; offsetHeight: number } | HTMLElement | null;
  handleResize: () => void;
};

/** Trigger the resize of the container in the test environment. */
function resizeViewService (viewService: ViewService, size: Vector2): void {
  const resizable = viewService as unknown as ResizableViewService;

  resizable.container = {
    offsetWidth: size.x,
    offsetHeight: size.y,
  };
  resizable.handleResize();
}

describe('InteractionService - resizeTranslation 新建元素回归', () => {
  const cases = [
    {
      name: 'portrait',
      clipMode: spec.CameraClipMode.portrait,
      initialSize: new Vector2(800, 600),
      resizedSize: new Vector2(1200, 500),
    },
    {
      name: 'landscape',
      clipMode: spec.CameraClipMode.landscape,
      initialSize: new Vector2(600, 800),
      resizedSize: new Vector2(900, 1200),
    },
  ];

  for (const testCase of cases) {
    it.each([0.5, 1, 2])(`${testCase.name} resize 后在 zoom=%s 时相同逻辑位置仍创建到同一世界坐标`, zoom => {
      const { clipMode, initialSize, resizedSize } = testCase;
      const viewService = new ViewService(initialSize.clone(), { initialZoom: zoom });

      viewService.setClipMode(clipMode);
      viewService.setTranslation(new Vector2(40, -25));
      const beforeResize = createMatrixBackedService(viewService, initialSize, clipMode);
      const pixelPosition = new Vector2(240, 180);
      const beforeViewPosition = beforeResize.getViewPositionByPixelPoint(pixelPosition);
      const beforeWorldPosition = beforeResize.getWorldPositionByViewPosition(beforeViewPosition);

      resizeViewService(viewService, resizedSize);
      const afterResize = createMatrixBackedService(viewService, resizedSize, clipMode);
      const afterViewPosition = afterResize.getViewPositionByPixelPoint(pixelPosition);
      const afterWorldPosition = afterResize.getWorldPositionByViewPosition(afterViewPosition);

      expect(beforeWorldPosition).toBeDefined();
      expect(afterWorldPosition).toBeDefined();
      expect(afterViewPosition.x).toBeCloseTo(beforeViewPosition.x);
      expect(afterViewPosition.y).toBeCloseTo(beforeViewPosition.y);
      expect(afterWorldPosition!.x).toBeCloseTo(beforeWorldPosition!.x, 5);
      expect(afterWorldPosition!.y).toBeCloseTo(beforeWorldPosition!.y, 5);
      expect(afterWorldPosition!.z).toBeCloseTo(beforeWorldPosition!.z, 5);

      const projectedPosition = afterResize.projectPoint(beforeWorldPosition!);
      const syncedPixelPosition = afterResize.getPixelPositionByViewPoint(projectedPosition);

      expect(projectedPosition.x).toBeCloseTo(afterViewPosition.x, 5);
      expect(projectedPosition.y).toBeCloseTo(afterViewPosition.y, 5);
      expect(syncedPixelPosition.x).toBeCloseTo(pixelPosition.x, 5);
      expect(syncedPixelPosition.y).toBeCloseTo(pixelPosition.y, 5);
    });
  }

  it.each(cases)('$name resize 后相同像素尺寸仍得到同一世界尺寸', ({ clipMode, initialSize, resizedSize }) => {
    const viewService = new ViewService(initialSize.clone(), { initialZoom: 1.25 });

    viewService.setClipMode(clipMode);
    const beforeResize = createMatrixBackedService(viewService, initialSize, clipMode);
    const pixelSize = new Vector2(456, 358);
    const beforeWorldSize = beforeResize.getWorldSizeByPixelSize(pixelSize);

    resizeViewService(viewService, resizedSize);
    const afterResize = createMatrixBackedService(viewService, resizedSize, clipMode);
    const afterWorldSize = afterResize.getWorldSizeByPixelSize(pixelSize);

    expect(afterWorldSize.x).toBeCloseTo(beforeWorldSize.x, 5);
    expect(afterWorldSize.y).toBeCloseTo(beforeWorldSize.y, 5);
    expect(afterWorldSize.z).toBeCloseTo(beforeWorldSize.z, 10);
  });

  it('resize 后逻辑平移等于渲染平移与 resize 补偿之和', () => {
    const initialSize = new Vector2(800, 600);
    const resizedSize = new Vector2(1000, 700);
    const viewService = new ViewService(initialSize.clone());

    viewService.setTranslation(new Vector2(40, -25));

    resizeViewService(viewService, resizedSize);
    const service = createMatrixBackedService(viewService, resizedSize, spec.CameraClipMode.portrait);
    const result = service.getViewPositionByPixelPoint(new Vector2(240, 180));

    expect(viewService.translation.toArray()).toEqual([-60, -75]);
    expect(viewService.resizeTranslation.toArray()).toEqual([100, 50]);
    expect(result.toArray()).toEqual([280, 155]);
  });
});

describe('InteractionService - 真实矩阵交互稳定性', () => {
  function createService (): InteractionService {
    const size = new Vector2(800, 600);
    const viewService = new ViewService(size.clone());

    return createMatrixBackedService(viewService, size, spec.CameraClipMode.portrait);
  }

  it('快速 undo/redo 反复同步交互平面时，尺寸换算不累积 z 漂移', () => {
    const service = createService();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let itemZ = 1e-12;

    try {
      for (let i = 0; i < 60; i++) {
        // After each historical command is simulated, `syncItemTransform` updates the shared plane to the element's current position.
        service.initInteractionPlane(new Vector3(0, 0, itemZ));
        const worldDelta = service.getWorldSizeByViewSize(new Vector2(158.07, 147.01));

        expect(worldDelta.z).toBeCloseTo(0, 12);
        itemZ += worldDelta.z;
      }

      expect(itemZ).toBeCloseTo(1e-12, 12);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('绝对画布位置固定使用相机焦点平面，不受上一次选中元素平面影响', () => {
    const service = createService();
    const viewPosition = new Vector2(400, 300);

    service.initInteractionPlane(new Vector3(0, 0, 9));

    const worldPosition = service.getWorldPositionByViewPosition(viewPosition);

    expect(worldPosition).toBeDefined();
    expect(worldPosition!.z).toBeCloseTo(0, 12);
  });
});

describe('InteractionService - 视口非法显式抛错（防 NaN 静默中毒）', () => {
  // viewport width/height=0 (container not laid out / hidden) results in NaN for downstream.
  // assertViewportValid explicitly throws Error at the entry point so callers can catch and emit('error').
  function serviceWithViewport (vp: Record<string, unknown>) {
    const service = createInteractionService();

    service.viewportParam = {
      width: 800, height: 600, scale: 1, translation: new Vector2(),
      rulerWidth: 0, contentRatio: 1, resizeTranslation: new Vector2(),
      ...vp,
    };
    service.cameraParam.viewProjectionMatrix = new Matrix4();

    return service;
  }

  it('width=0 → projectPoint 抛错（message 含 method 名）', () => {
    const service = serviceWithViewport({ width: 0 });

    expect(() => service.projectPoint(new Vector3(0, 0, 0))).toThrow(/projectPoint/);
    expect(() => service.projectPoint(new Vector3(0, 0, 0))).toThrow(/width=0/);
  });

  it('height=0 → getNDCPositionByViewPosition 抛错', () => {
    const service = serviceWithViewport({ height: 0 });

    expect(() => service.getNDCPositionByViewPosition(new Vector2(400, 300))).toThrow(/getNDCPositionByViewPosition/);
  });

  it('getWorldSizeByPixelSize 经内部 getWorldSizeByViewSize/getViewSizeByPixelSize 间接抛错', () => {
    const service = serviceWithViewport({ width: 0 });

    expect(() => service.getWorldSizeByPixelSize(new Vector2(100, 100))).toThrow(/viewport width\/height invalid/);
  });

  it('合法视口不抛错（回归保护）', () => {
    const service = serviceWithViewport({});

    expect(() => service.projectPoint(new Vector3(0, 0, 0))).not.toThrow();
    expect(() => service.getViewSizeByPixelSize(new Vector2(100, 100))).not.toThrow();
    expect(() => service.getWorldSizeByViewSize(new Vector2(1, 1))).not.toThrow();
  });
});
