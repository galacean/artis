import { extensions } from '../extensions';
import { clientOptions } from './app-client';
import { createAppTransport } from './service-connection';

export function createDesignClient(projectId?: string) {
  return extensions && new extensions.plugins.UIDesignClient(createAppTransport(), projectId, clientOptions);
}
