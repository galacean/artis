import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createRoot, render, unmount } = vi.hoisted(() => ({
  createRoot: vi.fn(),
  render: vi.fn(),
  unmount: vi.fn(),
}));

vi.mock('react-dom/client', () => ({
  createRoot,
}));

import { createDesignSystemCardContent } from './design-system-card-content-utils';

describe('createDesignSystemCardContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createRoot.mockReturnValue({ render, unmount });
  });

  it('uses the card id to isolate React ids across independently mounted cards', () => {
    const firstContainer = {} as HTMLElement;
    const secondContainer = {} as HTMLElement;

    createDesignSystemCardContent({ cardId: 'CF:first' }).render(firstContainer);
    createDesignSystemCardContent({ cardId: 'CF/second' }).render(secondContainer);

    expect(createRoot).toHaveBeenNthCalledWith(
      1,
      firstContainer,
      { identifierPrefix: 'artis-ds-43-46-3a-66-69-72-73-74-' },
    );
    expect(createRoot).toHaveBeenNthCalledWith(
      2,
      secondContainer,
      { identifierPrefix: 'artis-ds-43-46-2f-73-65-63-6f-6e-64-' },
    );
  });

  it('preserves the existing root behavior when no card id is available', () => {
    const container = {} as HTMLElement;

    createDesignSystemCardContent().render(container);

    expect(createRoot).toHaveBeenCalledWith(container);
  });
});
