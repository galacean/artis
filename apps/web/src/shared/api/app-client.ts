import { AppClient as ServiceClient, AppRequestError as ServiceRequestError } from '@galacean/artis-app-client';
import type { AppTransport } from '@galacean/artis-app-client';
import { createAppTransport } from './service-connection';
import { reportProjectGone } from '../project-gone';
import { getLocale } from '../i18n';
import { errorCodeMessage } from '../i18n/error-codes';

export class AppRequestError extends ServiceRequestError {
  constructor(code: string, message: string, status: number) {
    super(code, message, status);
    Object.defineProperty(this, 'message', { configurable: true, get: () => [errorCodeMessage(code), message].filter(Boolean).join('\n') });
  }
}
export const clientOptions: ConstructorParameters<typeof ServiceClient>[2] = {
  getLocale,
  onProjectGone: reportProjectGone,
  createError: (code, message, status) => new AppRequestError(code, message, status),
};

export class AppClient extends ServiceClient {
  constructor(connection?: string | AppTransport, projectId?: string) {
    super(typeof connection === 'string' ? connection : connection ?? createAppTransport(), projectId, clientOptions);
  }
}
