import { describe, expect, it } from 'vitest';
import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { sortProjects } from './project-sorts';

const project = (id: string, title: string, createdAt: string, updatedAt: string): ProjectRecord => ({ titleSource: 'user' as const,
  id,
  title,
  createdAt,
  updatedAt,
  canvasVersion: 0,
});

describe('sortProjects', () => {
  const projects = [
    project('b', '乙', '2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z'),
    project('a', '甲', '2026-01-03T00:00:00Z', '2026-01-01T00:00:00Z'),
  ];

  it('sorts updated and created dates newest first without mutating input', () => {
    expect(sortProjects(projects, 'updated', 'zh-CN').map(item => item.id)).toEqual(['b', 'a']);
    expect(sortProjects(projects, 'created', 'zh-CN').map(item => item.id)).toEqual(['a', 'b']);
    expect(projects.map(item => item.id)).toEqual(['b', 'a']);
  });

  it('sorts titles using Chinese locale order', () => {
    expect(sortProjects(projects, 'title', 'zh-CN').map(item => item.id)).toEqual(['a', 'b']);
  });
});
