// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { ProjectCard } from './project-card';

const timestamp = '2026-10-20T00:00:00.000Z';
const project: ProjectRecord = { titleSource: 'user' as const, id: 'project-1', title: 'Project', canvasVersion: 0, createdAt: timestamp, updatedAt: timestamp };

let root: Root | undefined;
let container: HTMLDivElement | undefined;

function renderProjectCard (): HTMLDivElement {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(<ProjectCard project={project} href='/projects/project-1' onOpenProject={() => {}} onAction={() => {}} />));

  return container;
}

async function openMenu (details: HTMLDetailsElement): Promise<void> {
  await act(async () => { details.querySelector('summary')!.click(); });
}

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount());
  }
  container?.remove();
  root = undefined;
  container = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ProjectCard menu dismissal', () => {
  it('closes the project-card-menu when clicking outside', async () => {
    const card = renderProjectCard();
    const details = card.querySelector<HTMLDetailsElement>('.project-card-menu')!;

    await openMenu(details);
    expect(details.open).toBe(true);

    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    });
    expect(details.open).toBe(false);
  });

  it('closes the project-card-menu with Escape and restores trigger focus', async () => {
    const card = renderProjectCard();
    const details = card.querySelector<HTMLDetailsElement>('.project-card-menu')!;
    const summary = details.querySelector('summary')!;

    await openMenu(details);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(summary);
  });
});
