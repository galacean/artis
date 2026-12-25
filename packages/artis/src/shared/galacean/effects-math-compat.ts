// Editor Gizmo 2.11.2 declares references to the directory, while Effects Math 1.2.1's exports only match files.
// NodeNext will obtain the same type by accessing the actual entry point. The upstream declaration will be changed to a parsable path to remove it.
declare module '@galacean/effects-math/es/core' {
  export type * from '@galacean/effects-math/es/core/index';
}
