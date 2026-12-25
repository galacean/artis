import { translate as t, LocalizedError } from '../../shared/i18n';
import { projectAssetURL } from '../../shared/project-asset';
import { createDesignClient } from '../../shared/api/design-client';
import { designExports } from '../chat/ui-artifact-export';

export function designAssetLoader(projectId: string) {
  return async (path: string): Promise<Blob> => {
    const url = projectAssetURL(projectId, path);
    const response = url ? await fetch(url) : undefined;

    if (!response?.ok) {
      throw new LocalizedError('app:workspace.exportFailedUnableToReadResource', { value1: path });
    }

    return response.blob();
  };
}

export const designActionHost = {
  presentationLabel: () => t('canvas:canvasElementToolbar.demonstration'),
  client: (projectId: string) => createDesignClient(projectId)!,
  exporter: () => designExports!,
  assets: (projectId: string) => ({ loadAsset: designAssetLoader(projectId) }),
};
