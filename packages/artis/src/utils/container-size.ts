/**
 * Get the layout dimensions of the canvas container, prioritizing `offsetWidth` and `offsetHeight`.
 *
 * @param container Draw the DOM container on the canvas.
 * @returns [width, height] (pixels)
 */
export function getContainerSize (container: HTMLElement): [number, number] {
  return [
    container.offsetWidth,
    container.offsetHeight,
  ];
}
