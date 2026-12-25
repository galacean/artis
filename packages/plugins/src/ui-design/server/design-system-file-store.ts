import { createHash } from 'node:crypto';
import type { DesignSystemRef } from '../protocol.js';
import type { UIStorage } from './storage.js';
import { resolveSafeUIFile, UIFileConflictError, UIFileFormatError, withUIProjectWriteLock } from './file-system.js';

export type ProjectDesignSystemManifest = {
  schemaVersion: 1;
  projectId: string;
  designSystemId: string;
  revision: number;
  source: 'imported' | 'derived' | 'edited';
  contentHash: string;
  files: { path: string; sha256: string; size: number }[];
  createdAt: string;
}

export type DesignSystemSnapshotManifest = {
  schemaVersion: 1;
  projectId: string;
  snapshotId: string;
  designSystem: DesignSystemRef;
  contentHash: string;
  files: { path: string; sha256: string; size: number }[];
  createdAt: string;
}

type BundleFile = { path: string; content: string | Uint8Array }
type BundleManifest = ProjectDesignSystemManifest | DesignSystemSnapshotManifest

export class UIDesignSystemFileStore {
  constructor (private readonly storage: UIStorage) {}

  async publishProjectDesignSystem (
    projectId: string,
    designSystemId: string,
    expectedRevision: number,
    source: ProjectDesignSystemManifest['source'],
    files: BundleFile[],
  ): Promise<{ reference: DesignSystemRef; manifest: ProjectDesignSystemManifest }> {
    this.assertSegment(designSystemId, 'designSystemId');

    return withUIProjectWriteLock(projectId, async () => {
      const fileRecords = this.fileRecords(files);

      if (!fileRecords.some(file => file.path === 'DESIGN.md')) {
        throw new UIFileFormatError('Project design systems must include DESIGN.md.');
      }
      const revisions = await this.listProjectDesignSystemRevisions(projectId, designSystemId);
      const currentRevision = revisions.at(-1)?.revision ?? 0;
      const contentHash = this.hashFiles(fileRecords);
      const latestRevision = revisions.at(-1);

      if (currentRevision === expectedRevision + 1 && latestRevision?.contentHash === contentHash && latestRevision.source === source) {

        return {
          reference: { id: latestRevision.designSystemId, revision: latestRevision.revision, contentHash: latestRevision.contentHash },
          manifest: latestRevision,
        };
      }

      if (currentRevision !== expectedRevision) {
        throw new UIFileConflictError(`Expected design system revision ${expectedRevision}; current revision is ${currentRevision}.`);
      }
      const revision = currentRevision + 1;
      const manifest: ProjectDesignSystemManifest = {
        schemaVersion: 1,
        projectId,
        designSystemId: `project:${designSystemId}`,
        revision,
        source,
        contentHash,
        files: fileRecords,
        createdAt: new Date().toISOString(),
      };

      await this.storage.putFiles(files, manifest.files);
      this.storage.insert(projectId, 'system', designSystemId, revision, manifest);

      return { reference: { id: manifest.designSystemId, revision, contentHash }, manifest };
    });
  }

  async publishSnapshot (
    projectId: string,
    snapshotId: string,
    designSystem: DesignSystemRef,
    files: BundleFile[],
  ): Promise<DesignSystemSnapshotManifest> {
    this.assertSegment(snapshotId, 'snapshotId');
    this.assertReference(designSystem);

    return withUIProjectWriteLock(projectId, async () => {
      const fileRecords = this.fileRecords(files);

      if (!fileRecords.some(file => file.path === 'DESIGN.md')) {
        throw new UIFileFormatError('Design-system snapshots must include DESIGN.md.');
      }
      const existing = await this.readSnapshot(projectId, snapshotId);

      if (existing) {
        if (existing.designSystem.id !== designSystem.id || existing.designSystem.revision !== designSystem.revision ||
          existing.designSystem.contentHash !== designSystem.contentHash ||
          existing.contentHash !== this.hashFiles(fileRecords)) {
          throw new UIFileConflictError('Snapshot id is already bound to another design system revision.');
        }

        return existing;
      }
      const manifest: DesignSystemSnapshotManifest = {
        schemaVersion: 1,
        projectId,
        snapshotId,
        designSystem: structuredClone(designSystem),
        contentHash: this.hashFiles(fileRecords),
        files: fileRecords,
        createdAt: new Date().toISOString(),
      };

      await this.storage.putFiles(files, manifest.files);
      this.storage.insert(projectId, 'snapshot', snapshotId, 0, manifest);

      return manifest;
    });
  }

  async readProjectDesignSystem (projectId: string, designSystemId: string, revision: number): Promise<{ manifest: ProjectDesignSystemManifest; files: Map<string, Buffer> } | undefined> {
    this.assertSegment(designSystemId, 'designSystemId');
    this.assertRevision(revision);
    const manifest = this.storage.read(projectId, 'system', designSystemId, revision);

    if (manifest === undefined) { return; }
    if (!this.isProjectManifest(manifest) || manifest.projectId !== projectId || manifest.designSystemId !== 'project:' + designSystemId || manifest.revision !== revision) {
      throw new UIFileFormatError('Invalid design-system revision.');
    }

    return { manifest, files: await this.storage.files(manifest.files) };
  }

  async readSnapshot (projectId: string, snapshotId: string): Promise<DesignSystemSnapshotManifest | undefined> {
    this.assertSegment(snapshotId, 'snapshotId');
    const manifest = this.storage.read(projectId, 'snapshot', snapshotId);

    if (manifest === undefined) { return; }
    if (!this.isSnapshotManifest(manifest) || manifest.projectId !== projectId || manifest.snapshotId !== snapshotId) {
      throw new UIFileFormatError('Invalid design-system snapshot.');
    }
    await this.storage.files(manifest.files);

    return manifest;
  }

  async listProjectDesignSystemRevisions (projectId: string, designSystemId: string): Promise<ProjectDesignSystemManifest[]> {
    this.assertSegment(designSystemId, 'designSystemId');

    return this.listIndexedProjectSystems(projectId).filter(system => system.designSystemId === 'project:' + designSystemId);
  }

  listIndexedProjectSystems (projectId: string): ProjectDesignSystemManifest[] {
    return this.storage.rows(projectId, 'system').map(row => {
      const data: unknown = JSON.parse(row.data);

      if (!this.isProjectManifest(data) || data.projectId !== projectId || data.designSystemId !== 'project:' + row.name || data.revision !== row.version) {
        throw new UIFileFormatError('Invalid design-system revision.');
      }

      return data;
    });
  }

  listIndexedSnapshots (projectId: string): DesignSystemSnapshotManifest[] {
    return this.storage.rows(projectId, 'snapshot').map(row => {
      const data: unknown = JSON.parse(row.data);

      if (!this.isSnapshotManifest(data) || data.projectId !== projectId || data.snapshotId !== row.name) {
        throw new UIFileFormatError('Invalid design-system snapshot.');
      }

      return data;
    });
  }

  private fileRecords (files: BundleFile[]): BundleManifest['files'] {
    if (!files.length || files.length > 128) {
      throw new UIFileFormatError('Design system must contain between 1 and 128 files.');
    }
    const records = files.map(file => {
      if (file.path === 'manifest.json' || file.path === 'snapshot.json') {
        throw new UIFileFormatError('Design-system dependency path is reserved for metadata.');
      }
      const content = typeof file.content === 'string' ? Buffer.from(file.content, 'utf8') : Buffer.from(file.content);

      resolveSafeUIFile('/tmp/design-system-root', file.path);

      return { path: file.path, sha256: createHash('sha256').update(content).digest('hex'), size: content.byteLength };
    }).sort((left, right) => left.path.localeCompare(right.path));

    if (new Set(records.map(file => file.path)).size !== records.length || records.reduce((sum, file) => sum + file.size, 0) > 50 * 1024 * 1024) {
      throw new UIFileFormatError('Design-system dependencies are duplicated or exceed 50 MiB.');
    }

    return records;
  }

  private isProjectManifest (value: unknown): value is ProjectDesignSystemManifest {
    return isRecord(value) && value.schemaVersion === 1 &&
      typeof value.projectId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value.projectId) &&
      typeof value.designSystemId === 'string' && /^project:[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value.designSystemId) &&
      Number.isInteger(value.revision) && Number(value.revision) > 0 &&
      (value.source === 'imported' || value.source === 'derived' || value.source === 'edited') &&
      this.isFileList(value.files) && value.contentHash === this.hashManifestFiles(value.files) &&
      value.files.some(file => file.path === 'DESIGN.md') &&
      typeof value.createdAt === 'string' && !Number.isNaN(Date.parse(value.createdAt));
  }

  private isSnapshotManifest (value: unknown): value is DesignSystemSnapshotManifest {
    return isRecord(value) && value.schemaVersion === 1 &&
      typeof value.projectId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value.projectId) &&
      typeof value.snapshotId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value.snapshotId) &&
      isDesignSystemRef(value.designSystem) && this.isFileList(value.files) &&
      value.contentHash === this.hashManifestFiles(value.files) &&
      value.files.some(file => file.path === 'DESIGN.md') &&
      typeof value.createdAt === 'string' && !Number.isNaN(Date.parse(value.createdAt));
  }

  private isFileList (value: unknown): value is BundleManifest['files'] {
    return Array.isArray(value) && value.length > 0 && value.length <= 128 &&
      value.every((file: unknown) => isRecord(file) && typeof file.path === 'string' &&
        file.path !== 'manifest.json' && file.path !== 'snapshot.json' &&
        !file.path.startsWith('/') && !file.path.includes('\\') &&
        !file.path.split('/').some(segment => !segment || segment === '.' || segment === '..') &&
        typeof file.sha256 === 'string' && /^[a-f0-9]{64}$/.test(file.sha256) &&
        Number.isInteger(file.size) && Number(file.size) >= 0) &&
      new Set(value.map((file: { path: string }) => file.path)).size === value.length;
  }

  private hashFiles (files: BundleManifest['files']): string {
    return createHash('sha256').update(files.map(file => `${file.path}\0${file.sha256}\0${file.size}\n`).join('')).digest('hex');
  }

  private hashManifestFiles (files: BundleManifest['files']): string {
    return this.hashFiles(files);
  }

  private assertReference (reference: DesignSystemRef): void {
    if (!/^(builtin:[a-z0-9][a-z0-9-]{0,127}|project:[A-Za-z0-9][A-Za-z0-9._-]{0,127})$/.test(reference.id) ||
      !Number.isInteger(reference.revision) || reference.revision < 1 || !/^[a-f0-9]{64}$/.test(reference.contentHash)) {
      throw new UIFileFormatError('Design-system reference is invalid.');
    }
  }

  private assertSegment (value: string, name: string): void {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value) || value === '.' || value === '..') {
      throw new UIFileFormatError(`${name} must be a safe path segment.`);
    }
  }

  private assertRevision (revision: number): void {
    if (!Number.isInteger(revision) || revision < 1) {
      throw new UIFileFormatError('Design-system revision must be a positive integer.');
    }
  }
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isDesignSystemRef (value: unknown): value is DesignSystemRef {
  return isRecord(value) && typeof value.id === 'string' &&
    /^(builtin:[a-z0-9][a-z0-9-]{0,127}|project:[A-Za-z0-9][A-Za-z0-9._-]{0,127})$/.test(value.id) &&
    Number.isInteger(value.revision) && Number(value.revision) > 0 &&
    typeof value.contentHash === 'string' && /^[a-f0-9]{64}$/.test(value.contentHash);
}
