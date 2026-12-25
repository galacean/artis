import { AppClient } from '@galacean/artis-app-client';
import { isUIHTMLQualityReport } from './protocol.js';
import type {
  UIArtifactDocumentResponse,
  UIArtifactRevisionListResponse,
  UIArtifactRef,
  UIDraftPreviewResponse,
  UIDesignSystemCatalogResponse,
  UIProjectContextResponse,
  UIRecoverableWorkflowsResponse,
  SaveUIProjectDesignSystemRequest,
  SaveUIProjectDesignSystemResponse,
} from './protocol.js';

/** The plugin provides the project configuration and access interfaces to the UI designer for host. */
export class UIDesignClient extends AppClient {
  async getUIArtifact(projectId: string, reference: UIArtifactRef, signal?: AbortSignal): Promise<UIArtifactDocumentResponse['artifact']> {
    const view = await this.getPublishedView(projectId, reference, signal);
    const kind = view.mediaType === 'text/html' ? 'html' : 'design-system';

    if (!['text/html', 'text/markdown'].includes(view.mediaType) || view.files.reduce((n, file) => n + file.size, 0) > 8 * 1024 * 1024) {
      throw new Error('Invalid design document.');
    }
    const files = Object.fromEntries(await Promise.all(view.files.map(async file => {
      const blob = await this.getPublishedFile(projectId, view, file.path, signal);

      return [file.path, await blob.text()] as const;
    })));

    return {
      artifactRef: reference, kind, renderer: kind, title: view.title, entry: view.entry, files,
      ...(isUIHTMLQualityReport(view.metadata?.quality) ? { quality: view.metadata.quality } : {}),
    };
  }

  async getUIArtifactImage(projectId: string, reference: UIArtifactRef, signal?: AbortSignal): Promise<Blob> {
    const view = await this.getPublishedView(projectId, reference, signal);

    if (view.mediaType !== 'image/png') { throw new Error('Published entry is not a PNG.'); }
    const blob = await this.getPublishedFile(projectId, view, view.entry, signal);
    const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer());

    if (![137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte)) { throw new Error('Published entry is not a PNG.'); }

    return new Blob([blob], { type: view.mediaType });
  }
  async getUIArtifactRevisions (projectId: string, artifactId: string, signal?: AbortSignal): Promise<UIArtifactRevisionListResponse> {
    return this.request(
      `/v1/projects/${encodeURIComponent(projectId)}/ui/artifacts/${encodeURIComponent(artifactId)}/revisions`,
      { signal },
    );
  }
  private readonly drafts = new Map<string, UIDraftPreviewResponse>();

  async getUIDraftPreview(projectId: string, workflowId: string, signal?: AbortSignal): Promise<UIDraftPreviewResponse> {
    const key = JSON.stringify([projectId, workflowId]);
    const previous = this.drafts.get(key);
    const path = `/v1/projects/${encodeURIComponent(projectId)}/ui/workflows/${encodeURIComponent(workflowId)}/draft`;
    const load = (after: number) => this.request<UIDraftPreviewResponse & { baseCursor: number }>(path + '?after=' + after, { signal });
    let result = await load(previous?.draftCursor ?? -1);

    if (result.baseCursor !== -1 && result.baseCursor !== previous?.draftCursor) { result = await load(-1); }
    if (result.workflowId !== workflowId || result.baseCursor > result.draftCursor ||
        (result.baseCursor !== -1 && result.baseCursor !== previous?.draftCursor)) { throw new Error('Invalid draft update.'); }
    const latest = this.drafts.get(key);

    if (latest && latest.stateVersion >= result.stateVersion) { return latest; }
    const snapshot = { ...result, content: result.baseCursor === -1 ? result.content : (previous?.content ?? '') + result.content };

    if (this.drafts.size >= 10) { this.drafts.delete(this.drafts.keys().next().value!); }
    this.drafts.set(key, snapshot);

    return snapshot;
  }
  async getUIDesignSystems (signal?: AbortSignal): Promise<UIDesignSystemCatalogResponse> {
    return this.request('/v1/ui/design-systems', { signal });
  }

  async getUIProjectContext (projectId: string, signal?: AbortSignal): Promise<UIProjectContextResponse> {
    return this.request(`/v1/projects/${encodeURIComponent(projectId)}/ui/context`, { signal });
  }
  async getUIRecoverableWorkflows (projectId: string, conversationId: string, signal?: AbortSignal): Promise<UIRecoverableWorkflowsResponse> {
    return this.request<UIRecoverableWorkflowsResponse>(
      `/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/ui/workflows/recoverable`,
      { signal },
    );
  }
  async abandonUIWorkflow (projectId: string, conversationId: string, workflowId: string): Promise<void> {
    await this.request(
      `/v1/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/ui/workflows/${encodeURIComponent(workflowId)}/abandon`,
      { method: 'POST' },
    );
  }
  async saveUIProjectDesignSystem (projectId: string, input: SaveUIProjectDesignSystemRequest): Promise<SaveUIProjectDesignSystemResponse['designSystem']> {
    const response = await this.request<SaveUIProjectDesignSystemResponse>(
      `/v1/projects/${encodeURIComponent(projectId)}/ui/design-systems`,
      { method: 'PUT', body: JSON.stringify(input) },
    );

    return response.designSystem;
  }
}
