export const getTargetingPopupContainer = (triggerNode: HTMLElement): HTMLElement =>
  triggerNode.closest<HTMLElement>('[data-artis-element-targeting-scroll-container]') ??
  triggerNode.parentElement ??
  document.body;
