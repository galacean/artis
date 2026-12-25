/**
 * @internal
 * Set the z-index of elements in the order of the array to achieve synchronized stacking order.
 * @param elements Need to synchronize the order of elements.
 */
export function syncElementStackOrder (elements: HTMLElement[]): void {
  elements.forEach((element, index) => {
    const zIndex = `${index + 1}`;

    if (element.style.zIndex !== zIndex) {
      element.style.zIndex = zIndex;
    }
  });
}
