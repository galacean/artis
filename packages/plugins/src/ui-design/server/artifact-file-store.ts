import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { isUIHTMLQualityReport } from '../protocol.js';
import type { UIArtifactSummary, UIHTMLQualityReport } from '../protocol.js';
import type { UIStorage } from './storage.js';
import { resolveSafeUIFile, UIFileConflictError, UIFileFormatError, withUIProjectWriteLock } from './file-system.js';
import { hashHTMLQualitySources } from './html-quality-report.js';
import { isUIArtifactManifest } from './project-file-store.js';
import type {
  UIProjectFileStore,
  UIArtifactFile,
  UIArtifactManifest,
  UIWorkflowPhase,
} from './project-file-store.js';

type StoredManifest = UIArtifactManifest & { manifestHash: string }
type InputFile = { path: string; content: string | Uint8Array }
type ArtifactInput = {
  quality?: UIHTMLQualityReport;
  projectId: string;
  artifactId: string;
  kind: UIArtifactSummary['kind'];
  renderer: UIArtifactSummary['renderer'];
  title: string;
  entry?: string;
  files: InputFile[];
}
type PublishInput = ArtifactInput & {
  workflowId: string;
  expectedStateVersion: number;
  actionId: string;
  inputHash: string;
  nextPhase: Extract<UIWorkflowPhase, { status: 'completed' }>;
}

export type UIArtifactRevision = {
  manifest: UIArtifactManifest;
  files: Map<string, Buffer>;
}

export class UIArtifactFileStore {
  constructor (private readonly storage: UIStorage) {}

  async publishRevision (input: PublishInput, workflows: UIProjectFileStore): Promise<{ manifest: UIArtifactManifest; replayed: boolean }> {
    if (!/^[a-f0-9]{64}$/.test(input.inputHash)) {
      throw new UIFileFormatError('Action inputHash must be a SHA-256 hash.');
    }

    return withUIProjectWriteLock(input.projectId, async () => {
      const workflow = await workflows.getWorkflow(input.projectId, input.workflowId);

      if (!workflow) {
        throw new UIFileFormatError('Workflow not found.');
      }
      const prior = workflow.actionReceipts[input.actionId];

      if (prior) {
        if (prior.inputHash !== input.inputHash) {
          throw new UIFileConflictError('actionId was already committed with different input.');
        }
        const result = isRecord(prior.result) ? prior.result : {};
        const artifactId = typeof result.artifactId === 'string' ? result.artifactId : undefined;
        const revision = Number.isInteger(result.revision) ? Number(result.revision) : undefined;
        const stored = artifactId && revision
          ? await this.readStoredManifest(input.projectId, artifactId, revision)
          : undefined;

        if (!artifactId || !revision || !stored || stored.manifestHash !== result.manifestHash) {
          throw new UIFileFormatError('Committed artifact receipt does not resolve to its published revision.');
        }
        await this.readRevision(input.projectId, artifactId, revision);

        return { manifest: this.publicManifest(stored), replayed: true };
      }

      if (workflows.storage !== this.storage) { throw new UIFileConflictError('Publication requires the workflow database.'); }
      if (workflow.stateVersion !== input.expectedStateVersion) { throw new UIFileConflictError('Workflow has changed.'); }
      this.assertArtifactId(input.artifactId);
      const revisions = await this.listRevisions(input.projectId, input.artifactId);
      const revision = (revisions.at(-1)?.revision ?? 0) + 1;
      const target = workflow.request.targetArtifact;

      if (target?.id === input.artifactId && target.revision !== revision - 1) {
        throw new UIFileConflictError('The selected revision is no longer current.');
      }
      const manifest = this.createManifest(input, revision, randomUUID());

      if (!this.isManifest(manifest)) { throw new UIFileFormatError('Invalid artifact manifest.'); }
      const manifestHash = this.hashManifest(manifest);

      await this.storage.putFiles(input.files, manifest.files);
      await workflows.commitAction(input.projectId, input.workflowId, {
        expectedVersion: input.expectedStateVersion,
        actionId: input.actionId,
        inputHash: input.inputHash,
        result: { artifactId: input.artifactId, revision, contentHash: manifest.contentHash, manifestHash },
        patch: input.nextPhase,
      }, () => {
        this.insertRevision(manifest, manifestHash);
      });

      return { manifest, replayed: false };
    });
  }

  /** An imported design has immutable sources, but no agent run or draft workflow. */
  async importPrototype (projectId: string, artifactId: string, title: string, html: string): Promise<UIArtifactManifest> {
    this.assertArtifactId(artifactId);
    const files = [{ path: 'index.html', content: html }];
    const manifest = this.createManifest({
      projectId, artifactId, title, kind: 'html', renderer: 'html', entry: 'index.html', imported: true, files,
    }, 1, randomUUID());

    if (!this.isManifest(manifest)) { throw new UIFileFormatError('Invalid imported prototype.'); }
    await this.storage.putFiles(files, manifest.files);
    this.storage.database.db.transaction(() => this.insertRevision(manifest, this.hashManifest(manifest)))();

    return manifest;
  }

  private insertRevision (manifest: UIArtifactManifest, manifestHash: string): void {
    const { revision } = manifest;

    this.storage.insert(manifest.projectId, 'artifact', manifest.artifactId, revision, { ...manifest, manifestHash });
    this.storage.views?.publish(manifest.projectId, {
      id: manifest.artifactId, revision, contentHash: manifest.contentHash, title: manifest.title, formatVersion: 1,
      type: manifest.kind === 'html' ? 'ui-design.prototype' : manifest.kind === 'image' ? 'ui-design.image' : 'ui-design.specification',
      mediaType: manifest.kind === 'html' ? 'text/html' : manifest.kind === 'image' ? 'image/png' : 'text/markdown',
      entry: manifest.entry ?? manifest.files[0].path,
      files: manifest.files.map(file => ({ path: file.path, hash: file.sha256, size: file.size })),
      ...(manifest.quality ? { metadata: { quality: manifest.quality } } : {}),
    });
  }

  async readRevision (projectId: string, artifactId: string, revision: number): Promise<UIArtifactRevision | undefined> {
    const stored = await this.readStoredManifest(projectId, artifactId, revision);

    if (!stored) { return; }

    return { manifest: this.publicManifest(stored), files: await this.storage.files(stored.files) };
  }

  async listRevisions (projectId: string, artifactId: string): Promise<UIArtifactManifest[]> {
    this.assertArtifactId(artifactId);

    return this.storage.rows(projectId, 'artifact', artifactId).map(row =>
      this.publicManifest(this.validate(projectId, row.name, row.version, JSON.parse(row.data))));
  }

  listIndexed (projectId: string): UIArtifactManifest[] {
    return this.storage.rows(projectId, 'artifact').map(row =>
      this.publicManifest(this.validate(projectId, row.name, row.version, JSON.parse(row.data))));
  }

  private createManifest (input: PublishInput | (ArtifactInput & { imported: true }), revision: number, publicationId: string): UIArtifactManifest {
    if (input.quality !== undefined && (input.kind !== 'html' || !isUIHTMLQualityReport(input.quality))) {
      throw new UIFileFormatError('HTML quality report is invalid.');
    }
    if (input.quality) {
      const html = input.files.find(file => file.path === input.entry)?.content;
      const tokenCSS = input.files.find(file => file.path === 'styles/tokens.css')?.content;

      if (typeof html !== 'string' || typeof tokenCSS !== 'string' ||
        hashHTMLQualitySources(html, tokenCSS) !== input.quality.sourceHash) {
        throw new UIFileFormatError('HTML quality report does not match the published sources.');
      }
    }
    if (!input.title.trim() || input.title.length > 200 || input.kind !== input.renderer) {
      throw new UIFileFormatError('Artifact title or renderer does not match its artifact kind.');
    }
    const files = input.files.map(({ path: filePath, content }) => {
      const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);

      return { path: filePath, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.byteLength };
    }).sort((left, right) => left.path.localeCompare(right.path));

    this.assertFilesMatch(input.files, files, input.entry);

    return {
      schemaVersion: 1,
      projectId: input.projectId,
      artifactId: input.artifactId,
      revision,
      kind: input.kind,
      renderer: input.renderer,
      title: input.title,
      contentHash: this.hashFiles(files),
      ...('imported' in input ? { imported: true as const } : { workflowId: input.workflowId, actionId: input.actionId }),
      publicationId,
      ...(input.entry ? { entry: input.entry } : {}),
      files,
      createdAt: new Date().toISOString(),
      ...(input.quality ? { quality: input.quality } : {}),
    };
  }

  private async readStoredManifest (projectId: string, artifactId: string, revision: number): Promise<StoredManifest | undefined> {
    this.assertArtifactId(artifactId);
    if (!Number.isInteger(revision) || revision < 1) { throw new UIFileFormatError('Invalid revision.'); }
    const stored = this.storage.read(projectId, 'artifact', artifactId, revision);

    return stored === undefined ? undefined : this.validate(projectId, artifactId, revision, stored);
  }

  private validate (project: string, name: string, version: number, data: unknown): StoredManifest {
    if (!isRecord(data) || typeof data.manifestHash !== 'string') { throw new UIFileFormatError('Invalid artifact data.'); }
    const { manifestHash, ...manifest } = data;

    if (!this.isManifest(manifest) || this.hashManifest(manifest) !== manifestHash || manifest.projectId !== project ||
        manifest.artifactId !== name || manifest.revision !== version) {
      throw new UIFileFormatError('Artifact manifest integrity check failed.');
    }

    return { ...manifest, manifestHash };
  }

  private isManifest (value: unknown): value is UIArtifactManifest {
    return isUIArtifactManifest(value) &&
      value.kind === value.renderer &&
      value.title.length <= 200 &&
      value.files.length > 0 && value.files.length <= 128 &&
      new Set(value.files.map(file => file.path)).size === value.files.length &&
      value.files.every(file => file.path !== 'manifest.json') &&
      (value.entry === undefined || value.files.some(file => file.path === value.entry)) &&
      this.hashFiles(value.files) === value.contentHash;
  }

  private assertFilesMatch (files: InputFile[], expected: UIArtifactFile[], entry?: string): void {
    const provided = new Map<string, Buffer>();

    for (const file of files) {
      if (file.path === 'manifest.json') {
        throw new UIFileFormatError('Artifact dependency path is reserved for its manifest.');
      }
      if (provided.has(file.path)) {
        throw new UIFileFormatError(`Artifact contains a duplicate dependency path: ${file.path}.`);
      }
      resolveSafeUIFile(path.resolve('/tmp/ui-artifact-root'), file.path);
      provided.set(file.path, typeof file.content === 'string' ? Buffer.from(file.content, 'utf8') : Buffer.from(file.content));
    }
    if (provided.size !== expected.length || expected.some(file => {
      const content = provided.get(file.path);

      return !content || content.byteLength !== file.size || createHash('sha256').update(content).digest('hex') !== file.sha256;
    })) {
      throw new UIFileConflictError('Artifact input differs from the reserved publication content.');
    }
    if (entry && !provided.has(entry)) {
      throw new UIFileFormatError('Artifact entry must be present in its dependency manifest.');
    }
    if (!provided.size) {
      throw new UIFileFormatError('Artifact publication must contain at least one dependency.');
    }
    if (provided.size > 128) {
      throw new UIFileFormatError('Artifact publication exceeds the 128 dependency limit.');
    }
    const totalBytes = [...provided.values()].reduce((sum, content) => sum + content.byteLength, 0);

    if (totalBytes > 50 * 1024 * 1024) {
      throw new UIFileFormatError('Artifact dependencies exceed the 50 MiB publication limit.');
    }
  }

  private hashFiles (files: UIArtifactFile[]): string {
    return createHash('sha256').update(files.map(file => `${file.path}\0${file.sha256}\0${file.size}\n`).join('')).digest('hex');
  }

  private hashManifest (manifest: UIArtifactManifest): string {
    return createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
  }

  private publicManifest (stored: StoredManifest): UIArtifactManifest {
    const { manifestHash: _manifestHash, ...manifest } = stored;

    return manifest;
  }

  private assertArtifactId (artifactId: string): void {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(artifactId) || artifactId === '.' || artifactId === '..') {
      throw new UIFileFormatError('Artifact identity is invalid.');
    }
  }

}

function isRecord (value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
