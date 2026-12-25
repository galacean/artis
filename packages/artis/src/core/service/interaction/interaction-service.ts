import {
  Ray,
  Euler,
  Plane,
  DEG2RAD,
  Matrix4,
  RAD2DEG,
  Vector2,
  Vector3,
  scaleBox,
  RayCaster,
  EulerOrder,
  Quaternion,
  viewPositionToNDC,
} from '../../../shared';
import type { Box2 } from '../../../shared';
import type { InteractionConfig, ViewInteractionParam, CameraInteractionParam } from './types';

/** Create a fixed XYZ order rotation axis angle. */
function createEuler (): Euler {
  return new Euler(0, 0, 0, EulerOrder.XYZ);
}

/** Convert a degree vector to Euler angles. @param degree Degree vector */
function eulerFromDegreeVector3 (degree: Vector3): Euler {
  return createEuler().setFromVector3(degree.clone().multiply(DEG2RAD));
}

/** Convert Euler angles to a degree vector. @param euler Euler angles */
function eulerToDegreeVector3 (euler: Euler): Vector3 {
  return euler.toVector3(new Vector3()).multiply(RAD2DEG);
}

// Coordinate transformation implementation

/**
 * Provide interaction calculations between viewport, pixels, and world coordinates.
 */
export class InteractionService {
  /** Intersecting Plane (for ray intersection) */
  plane: Plane = new Plane();
  /** Interact with rays. */
  ray: Ray = new Ray();

  /** Viewport parameter cache */
  viewportParam: ViewInteractionParam = {
    width: 0,
    height: 0,
    scale: 1,
    contentRatio: 1,
    translation: new Vector2(),
    resizeTranslation: new Vector2(),
    rulerWidth: 0,
  };

  /** Camera parameter cache */
  cameraParam: CameraInteractionParam = {
    position: new Vector3(),
    rotation: new Vector3(),
    focusPosition: new Vector3(),
    focusRotation: new Vector3(),
    viewProjectionMatrix: new Matrix4(),
    inverseViewProjectionMatrix: new Matrix4(),
    baselineViewProjectionMatrix: new Matrix4(),
    inverseBaselineViewProjectionMatrix: new Matrix4(),
  };

  private config: InteractionConfig;

  /**
   * Inject viewport, camera, and transform data provider.
   * @param config Data provider configuration
   */
  constructor (config: InteractionConfig) {
    this.config = config;
  }

  // Refresh the cache from the Provider.

  /**
   * Refresh viewport parameters (zoom / contentRatio) from ViewportProvider (including three factors: zoom, contentRatio)
   */
  refreshViewport (): void {
    const { width, height, scale, translation, contentRatio, resizeTranslation } = this.config.viewportProvider.getViewport();

    this.viewportParam.scale = scale;
    this.viewportParam.width = width;
    this.viewportParam.height = height;
    this.viewportParam.rulerWidth = 0;
    this.viewportParam.contentRatio = contentRatio;
    this.viewportParam.translation = translation.clone();
    this.viewportParam.resizeTranslation = resizeTranslation.clone();
  }

  /**
   * Refresh camera parameters from CameraProvider.
   */
  refreshCamera (): void {
    const cameraInfo = this.config.cameraProvider.getCameraInfo();

    if (!cameraInfo) {
      return;
    }

    const vpMatrix = cameraInfo.viewProjectionMatrix;
    const baselineVPMatrix = cameraInfo.viewportMatrix.clone().invert().multiply(vpMatrix);
    const viewMatrix = cameraInfo.viewMatrix.clone().invert();
    const quaternion = new Quaternion();

    viewMatrix.decompose(this.cameraParam.position, quaternion, new Vector3());
    this.cameraParam.rotation = eulerToDegreeVector3(createEuler().setFromQuaternion(quaternion));

    // The camera always faces towards the point [0, 0, -1]. When the camera's position is below the plane defined by its z-axis distance from the origin, the interaction plane is centered on this distance.
    this.cameraParam.focusPosition = new Vector3(
      ...this.cameraParam.position.toVector2().toArray(),
      this.cameraParam.position.z > 0 ? 0 : this.cameraParam.position.z * 2,
    );
    this.cameraParam.focusPosition.applyEuler(
      eulerFromDegreeVector3(this.cameraParam.rotation),
    );
    this.cameraParam.focusRotation = eulerToDegreeVector3(createEuler().setFromQuaternion(quaternion.invert()));

    this.cameraParam.viewProjectionMatrix = vpMatrix;
    this.cameraParam.inverseViewProjectionMatrix = vpMatrix.clone().invert();
    this.cameraParam.baselineViewProjectionMatrix = baselineVPMatrix;
    this.cameraParam.inverseBaselineViewProjectionMatrix = baselineVPMatrix.clone().invert();
  }

  /**
   * Refresh using the original camera configuration parameters (for static initialization in scenarios where the scene is not ready).
   * @param camera Camera original configuration
   */
  refreshCameraByRawConfig (camera: {
    near: number;
    far: number;
    fov: number;
    aspect: number;
    position: [number, number, number];
    clipMode: number;
  }): void {
    const { near, far, fov, aspect, position, clipMode } = camera;

    const projectMatrix = new Matrix4().perspective(fov * Math.PI / 180, aspect, near, far, clipMode === 1);
    const viewMatrix = new Matrix4().compose(new Vector3(...position), new Quaternion(), new Vector3(1, 1, 1)).invert();
    const vpMatrix = new Matrix4().multiplyMatrices(projectMatrix, viewMatrix);
    const inverseVpMatrix = vpMatrix.clone().invert();

    this.cameraParam.position = new Vector3(...position);
    this.cameraParam.rotation = eulerToDegreeVector3(createEuler());
    this.cameraParam.focusPosition = new Vector3(
      position[0], position[1],
      this.cameraParam.position.z > 0 ? 0 : this.cameraParam.position.z * 2,
    );
    this.cameraParam.focusPosition.applyEuler(
      eulerFromDegreeVector3(this.cameraParam.rotation),
    );
    this.cameraParam.focusRotation = eulerToDegreeVector3(createEuler());

    this.cameraParam.viewProjectionMatrix = vpMatrix;
    this.cameraParam.inverseViewProjectionMatrix = inverseVpMatrix;
    this.cameraParam.baselineViewProjectionMatrix = vpMatrix.clone();
    this.cameraParam.inverseBaselineViewProjectionMatrix = inverseVpMatrix.clone();
  }

  /**
   * Initialize the interaction plane.
   * @param position The reference point is the camera focus by default.
   * @param rotation The normal vector of the plane faces the camera, or the camera's rotation is used as the default.
   */
  initInteractionPlane (position?: Vector3, rotation?: Euler): void {
    position ??= this.cameraParam.focusPosition;
    rotation ??= eulerFromDegreeVector3(this.cameraParam.rotation);

    this.plane.copyFrom(this.createInteractionPlane(position, rotation));
  }

  // Convert coordinates.
  /**
   * Project world coordinates to viewport coordinates.
   * @param point World coordinates
   * @returns Viewport coordinates
   */
  projectPoint (point: Vector3): Vector2 {
    const { width, height } = this.viewportParam;
    const { viewProjectionMatrix } = this.cameraParam;

    this.assertViewportValid('projectPoint');

    return new Vector2()
      .copyFrom(point.applyProjectionMatrix(viewProjectionMatrix).toVector2())
      .add(new Vector2(1, -1))
      .multiply(new Vector2(width / 2, -height / 2));
  }

  /**
   * Get world coordinates from viewport coordinates (ray intersection with camera focus plane)
   * @param point Viewport coordinates
   * @returns World coordinates; return undefined when the ray does not intersect the plane.
   */
  getWorldPositionByViewPosition (point: Vector2): Vector3 | undefined {
    const { position, inverseViewProjectionMatrix } = this.cameraParam;
    const coords = this.getNDCPositionByViewPosition(point);
    const rayCaster = new RayCaster().setFromCamera(coords, {
      position,
      inverseViewProjectMatrix: inverseViewProjectionMatrix,
    });
    const interactionPlane = this.createInteractionPlane(
      this.cameraParam.focusPosition,
      eulerFromDegreeVector3(this.cameraParam.rotation),
    );
    const result = rayCaster.rayCastPlane(interactionPlane);

    return result?.point;
  }

  /**
   * Convert screen coordinates to normalized device coordinates (NDC).
   * @param point Viewport coordinates
   * @returns NDC coordinates
   */
  getNDCPositionByViewPosition (point: Vector2): Vector2 {
    const { width, height } = this.viewportParam;

    this.assertViewportValid('getNDCPositionByViewPosition');

    return viewPositionToNDC(point, new Vector2(width, height));
  }

  /**
   * Convert pixel coordinates to viewport coordinates (apply zoom and translation).
   * @param point Pixel coordinates
   * @returns Viewport coordinates
   */
  getViewPositionByPixelPoint (point: Vector2): Vector2 {
    const { width, height, scale, translation, resizeTranslation } = this.viewportParam;
    const center = new Vector2(width / 2, height / 2);

    return point.clone()
      .add(resizeTranslation)
      .subtract(center)
      .multiply(new Vector2(scale, scale))
      .add(center)
      .add(translation);
  }

  /**
   * Viewport coordinates → Pixel coordinates (inverse zoom + translation)
   * @param point Viewport coordinates
   * @returns Pixel coordinates
   */
  getPixelPositionByViewPoint (point: Vector2): Vector2 {
    const { width, height, scale, translation, resizeTranslation } = this.viewportParam;
    const center = new Vector2(width / 2, height / 2);

    return point.clone()
      .subtract(translation.clone())
      .subtract(center)
      .multiply(new Vector2(1 / scale, 1 / scale))
      .add(center)
      .subtract(resizeTranslation);
  }

  /**
   * Transform the bounding box from the pixel coordinate system to the viewport coordinate system (apply zoom and translation).
   *
   * @param box Bounding box in pixel coordinate system
   * @returns Viewport coordinate system bounding box
   */
  getViewBoxByPixelBox (box: Box2): Box2 {
    const { width, height, scale, translation, resizeTranslation } = this.viewportParam;
    const center = new Vector2(width / 2, height / 2);

    return scaleBox(box.clone().translate(resizeTranslation), scale, center).translate(translation);
  }

  /**
   * Viewport coordinates bounding box -> Baseline pixel coordinates bounding box (remove zoom + translation)
   *
   * @param box Viewport bounding box
   * @returns Bounding box of the reference pixel coordinate system
   */
  getPixelBoxByViewBox (box: Box2): Box2 {
    const { width, height, scale, translation, resizeTranslation } = this.viewportParam;
    const center = new Vector2(width / 2, height / 2);

    return scaleBox(box.clone().translate(translation.clone().negate()), 1 / scale, center)
      .translate(resizeTranslation.clone().negate());
  }

  /**
   * Viewport size → Pixel size
   *
   * @param pixelSize Pixel size (DOM delta)
   * @returns Container pixel size
   */
  getViewSizeByPixelSize (pixelSize: Vector2): Vector2 {
    const viewSize = pixelSize.clone().multiply(this.viewportParam.scale);

    return viewSize;
  }

  /**
   * Convert the base pixel size to world dimensions on the specified interaction plane.
   * @param pixelSize Base pixel size
   * @param isWorld Return dimensions in world coordinates.
   * @param itemId Determines the ID of the element that represents the local coordinate system.
   * @returns Absolute dimensions after applying absolute values to each axis.
   */
  getWorldSizeByPixelSize (pixelSize: Vector2, isWorld = true, itemId?: string): Vector3 {
    const baselineViewSize = pixelSize.clone().divide(this.viewportParam.contentRatio);
    const worldSize = this.getWorldSizeByViewSize(baselineViewSize, isWorld, itemId);

    return new Vector3(Math.abs(worldSize.x), Math.abs(worldSize.y), Math.abs(worldSize.z));
  }

  /**
   * Convert container dimensions to baseline pixel dimensions.
   * @param viewSize Container pixel size (including view scaling)
   * @returns Base pixel size
   */
  getPixelSizeByViewSize (viewSize: Vector2): Vector2 {
    const pixelSize = viewSize.clone().divide(this.viewportParam.scale);

    return pixelSize;
  }

  /**
   * Convert world dimensions to baseline pixel dimensions.
   *
   * The pure VP projection baseline viewport difference is multiplied by the contain-fit compensation to reverse the logic pixel conversion, and then the inverse of this process is used for forward conversion.
   * @param worldSize World dimensions
   * @returns Absolute value of the baseline pixel size.
   */
  getPixelSizeByWorldSize (worldSize: Vector3): Vector2 {
    const startPoint = this.projectPointBaseline(new Vector3());
    const targetPoint = this.projectPointBaseline(worldSize);
    const viewSize = targetPoint.subtract(startPoint).abs();

    const pixelSize = viewSize
      .multiply(this.viewportParam.contentRatio);

    return pixelSize;
  }

  /**
   * Viewport (container) dimensions → World dimensions
   *
   * viewSize is the baseline viewport size with viewportMatrix removed; use pure VP ray intersections directly.
   * @param viewSize Viewport (container dimensions)
   * @param isWorld Whether to use world coordinates; otherwise use item coordinates
   * @param itemId Target element ID (for determining the interaction plane)
   * @returns Return zero vector when the universe is infinite.
   */
  getWorldSizeByViewSize (viewSize: Vector2, isWorld = true, itemId?: string): Vector3 {
    const itemTransformProvider = this.config.itemTransformProvider;

    this.assertViewportValid('getWorldSizeByViewSize');
    const worldMatrix = itemId != null && itemId !== ''
      ? itemTransformProvider.getWorldMatrix(itemId) ?? new Matrix4()
      : new Matrix4();

    const rotation = isWorld || itemId == null || itemId === ''
      ? eulerFromDegreeVector3(this.cameraParam.rotation)
      : createEuler().setFromQuaternion(
        new Quaternion().setFromRotationMatrix(worldMatrix),
      );
    const position = itemId != null && itemId !== ''
      ? new Vector3().setFromMatrixPosition(worldMatrix)
      : this.cameraParam.focusPosition;
    const interactionPlane = this.createInteractionPlane(position, rotation);

    // Intersect start/end points with the same local plane; do not reuse the shared interaction plane left by item synchronization.
    const focusBaselinePoint = this.projectPointBaseline(position.clone());
    const startPoint = this.getWorldPositionByBaselineView(focusBaselinePoint, interactionPlane);
    const nextPoint = this.getWorldPositionByBaselineView(focusBaselinePoint.clone().add(viewSize), interactionPlane);

    if (!startPoint || !nextPoint) {
      console.warn('size is out of bounds.');

      return new Vector3(0, 0, 0);
    }

    const worldSize = nextPoint.subtract(startPoint);
    const resultRotation = createEuler().setFromQuaternion(new Quaternion().setFromEuler(rotation).invert());

    if (isWorld || itemId == null || itemId === '') {
      worldSize.applyEuler(resultRotation);
    }

    return worldSize;
  }

  // Pure VP helper (baseline pixel space, without viewportMatrix)

  /**
   * World point → baseline pixels using pure VP, corresponding to `projectPoint`, which includes viewport.
   * @param point World coordinates
   * @returns Base pixel coordinates
   */
  private projectPointBaseline (point: Vector3): Vector2 {
    const { width, height } = this.viewportParam;
    const { baselineViewProjectionMatrix } = this.cameraParam;

    return new Vector2()
      .copyFrom(point.applyProjectionMatrix(baselineViewProjectionMatrix).toVector2())
      .add(new Vector2(1, -1))
      .multiply(new Vector2(width / 2, -height / 2));
  }

  /**
   * The baseline pixel → world coordinates (Ray intersection with the interaction plane, using pure inverse VP)
   * @param baselinePoint Base pixel coordinates
   * @param interactionPlane use the target plane to find the intersection of the ray
   * @returns World coordinates; return undefined when the ray does not intersect the plane.
   */
  private getWorldPositionByBaselineView (baselinePoint: Vector2, interactionPlane: Plane): Vector3 | undefined {
    const { position, inverseBaselineViewProjectionMatrix } = this.cameraParam;
    const { width, height } = this.viewportParam;
    const coords = viewPositionToNDC(baselinePoint, new Vector2(width, height));
    const rayCaster = new RayCaster().setFromCamera(coords, {
      position,
      inverseViewProjectMatrix: inverseBaselineViewProjectionMatrix,
    });
    const result = rayCaster.rayCastPlane(interactionPlane);

    return result?.point;
  }

  /**
   * Create an interactive plane that passes through a specified position and has a normal determined by a given rotation.
   * @param position The plane passes through the world coordinates.
   * @param rotation The plane normal is rotated relative to the Z-axis.
   */
  private createInteractionPlane (position: Vector3, rotation: Euler): Plane {
    const normal = new Vector3(0, 0, 1).applyEuler(rotation);

    return new Plane().setFromNormalAndCoplanarPoint(position, normal);
  }

  /**
   * Validate the viewport dimensions required for geometric calculations.
   * @param methodName Call the method name
   */
  private assertViewportValid (methodName: string): void {
    const { width, height } = this.viewportParam;

    if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height)) {
      throw new Error(
        `[interaction] viewport width/height invalid: width=${width}, height=${height}, method=${methodName}`,
      );
    }
  }
}
