import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadBuiltInSkills } from '@galacean/artis-app-server/skills/built-in-skills';
import { stageBuiltInSkills } from '@galacean/artis-app-server/skills/stage-skills';

async function createSkillSource (root: string): Promise<string> {
  const sourceRoot = path.join(root, 'skills');
  const skillDirectory = path.join(sourceRoot, 'test-skill');

  await mkdir(path.join(skillDirectory, 'references'), { recursive: true });
  await writeFile(path.join(skillDirectory, 'SKILL.md'), [
    '---',
    'name: test-skill',
    'description: Test Skill.',
    'metadata:',
    '  references:',
    '    - references/notes.md',
    '---',
    '',
    '# Test Skill',
    '',
    'Read the notes.',
  ].join('\n'));
  await writeFile(path.join(skillDirectory, 'references/notes.md'), 'original notes');
  await writeFile(path.join(skillDirectory, 'obsolete.txt'), 'obsolete');

  return sourceRoot;
}

describe('built-in Skill staging', () => {
  it('preserves user Skills, binary resources and script modes while repairing managed Skills', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-coexist-'));

    try {
      const catalog = await loadBuiltInSkills(await createSkillSource(root));
      const projectCwd = path.join(root, 'project');
      const nativeRoot = path.join(projectCwd, '.agents/skills');
      const user = path.join(nativeRoot, 'user-skill');

      await mkdir(user, { recursive: true });
      await writeFile(path.join(user, 'SKILL.md'), '# User Skill');
      await writeFile(path.join(user, 'input.bin'), new Uint8Array([0, 255, 128]));
      await writeFile(path.join(user, 'generate.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      await stageBuiltInSkills(projectCwd, catalog);
      const firstInode = (await lstat(nativeRoot)).ino;

      await stageBuiltInSkills(projectCwd, catalog);
      expect((await lstat(nativeRoot)).ino).toBe(firstInode);
      await writeFile(path.join(nativeRoot, 'test-skill/SKILL.md'), 'damaged managed Skill');
      await stageBuiltInSkills(projectCwd, catalog);
      await expect(readFile(path.join(user, 'SKILL.md'), 'utf8')).resolves.toBe('# User Skill');
      expect(await readFile(path.join(user, 'input.bin'))).toEqual(Buffer.from([0, 255, 128]));
      expect((await lstat(path.join(user, 'generate.sh'))).mode & 0o777).toBe(0o755);
      await expect(readFile(path.join(nativeRoot, 'test-skill/SKILL.md'), 'utf8')).resolves.toContain('name: test-skill');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects an initial name collision without overwriting the user Skill', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-collision-'));

    try {
      const catalog = await loadBuiltInSkills(await createSkillSource(root));
      const projectCwd = path.join(root, 'project');
      const occupied = path.join(projectCwd, '.agents/skills/test-skill/SKILL.md');

      await mkdir(path.dirname(occupied), { recursive: true });
      await writeFile(occupied, '# My conflicting Skill');
      await expect(stageBuiltInSkills(projectCwd, catalog)).rejects.toThrow('name conflicts');
      await expect(readFile(occupied, 'utf8')).resolves.toBe('# My conflicting Skill');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('stages the exact loaded snapshot and dereferences source symlinks', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-stage-'));

    try {
      const sourceRoot = await createSkillSource(root);
      const skillDirectory = path.join(sourceRoot, 'test-skill');
      const linkedSource = path.join(root, 'linked.txt');

      await writeFile(linkedSource, 'linked content');
      await symlink(linkedSource, path.join(skillDirectory, 'linked.txt'));
      const catalog = await loadBuiltInSkills(sourceRoot);
      const projectCwd = path.join(root, 'project');

      await stageBuiltInSkills(projectCwd, catalog);
      const stagedSkill = path.join(projectCwd, '.agents/skills/test-skill');
      const stageRoot = path.join(projectCwd, '.agents/skills');
      const stageInode = (await lstat(stageRoot)).ino;

      await stageBuiltInSkills(projectCwd, catalog);
      expect((await lstat(stageRoot)).ino).toBe(stageInode);
      await expect(readFile(path.join(stagedSkill, 'SKILL.md'), 'utf8')).resolves.toContain('name: test-skill');
      expect((await lstat(path.join(stagedSkill, 'linked.txt'))).isSymbolicLink()).toBe(false);
      await writeFile(path.join(stagedSkill, 'SKILL.md'), 'changed in working copy');
      expect(await readFile(path.join(skillDirectory, 'SKILL.md'), 'utf8')).toContain('name: test-skill');

      await rm(path.join(skillDirectory, 'obsolete.txt'));
      await writeFile(path.join(skillDirectory, 'added.txt'), 'added');
      await writeFile(path.join(skillDirectory, 'references/notes.md'), 'changed after load');
      await stageBuiltInSkills(projectCwd, catalog);

      await expect(readFile(path.join(stagedSkill, 'obsolete.txt'), 'utf8')).resolves.toBe('obsolete');
      await expect(lstat(path.join(stagedSkill, 'added.txt'))).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(readFile(path.join(stagedSkill, 'references/notes.md'), 'utf8')).resolves.toBe('original notes');
      await expect(readFile(path.join(stagedSkill, 'SKILL.md'), 'utf8')).resolves.toContain('name: test-skill');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refuses unsafe project targets and occupied reserved paths', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-target-'));

    try {
      const catalog = await loadBuiltInSkills(await createSkillSource(root));

      await expect(stageBuiltInSkills(path.parse(root).root, catalog)).rejects.toThrow('safe staging target');
      const projectCwd = path.join(root, 'project');

      await mkdir(path.join(projectCwd, '.agents'), { recursive: true });
      await writeFile(path.join(projectCwd, '.agents/skills'), 'occupied');
      await expect(stageBuiltInSkills(projectCwd, catalog)).rejects.toThrow('reserved for daemon-managed');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refuses a catalog mutated after its content hash was fixed', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-tampered-catalog-'));

    try {
      const catalog = await loadBuiltInSkills(await createSkillSource(root));

      (catalog.snapshotFiles as Map<string, string>).set('test-skill/SKILL.md', 'changed after load');
      await expect(stageBuiltInSkills(path.join(root, 'project'), catalog)).rejects.toThrow('does not match its content hash');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refreshes managed skills between runs without restarting the daemon', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-pin-'));

    try {
      const source = await createSkillSource(root);
      const project = path.join(root, 'project');

      await stageBuiltInSkills(project, await loadBuiltInSkills(source));
      await writeFile(path.join(source, 'test-skill/references/notes.md'), 'new catalog');
      await stageBuiltInSkills(project, await loadBuiltInSkills(source));
      await expect(readFile(path.join(project, '.agents/skills/test-skill/references/notes.md'), 'utf8')).resolves.toBe('new catalog');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
