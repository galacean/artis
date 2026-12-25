/** Access the minimum transform required by GE TransformPlayable. */
export type TransformLike = {
  position: {
    /** Copy the position value. @param value Source position */
    copyFrom?: (value: unknown) => void;
  };
  /** Read the rotating object. */
  getRotation?: () => {
    /** Copy the rotation value. @param value Source rotation */
    copyFrom?: (value: unknown) => void;
  };
  scale: { x: number; y: number; z: number };
}

/** Private projection of the narrow shadow of the GE TransformPlayable field. */
export type TransformPlayableLike = {
  boundObject?: unknown;
  originalTransform?: {
    position?: {
      /** Copy the initial position. @param value The source position. */
      copyFrom?: (value: unknown) => void;
    };
    rotation?: {
      /** Copy the initial rotation. @param value The source rotation. */
      copyFrom?: (value: unknown) => void;
    };
    scale?: {
      /** Set the initial zoom. @param x X zoom @param y Y zoom @param z Z zoom */
      set?: (x: number, y: number, z: number) => void;
    };
    path?: unknown;
  };
  positionOverLifetime?: Record<string, unknown>;
  sizeOverLifetime?: Record<string, unknown>;
  rotationOverLifetime?: Record<string, unknown>;
}

/** Projection of private fields of the GE TrackInstance object. */
export type TrackInstanceLike = {
  mixer?: { clipPlayables?: unknown[] };
  children?: TrackInstanceLike[];
}

/** Narrow projection of GE TimelineInstance private fields. */
export type TimelineInstanceLike = {
  masterTrackInstances?: TrackInstanceLike[];
}

/** The private timeline entry point for the GE CompositionComponent is used. */
export type CompositionComponentLike = {
  _timelineInstance?: TimelineInstanceLike;
}
