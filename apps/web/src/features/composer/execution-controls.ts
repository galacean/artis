import type { ProviderProfileSummary, RuntimeListResponse } from '@galacean/artis-app-protocol';

export type ExecutionControls = {
  runtimeId: string;
  runtimes: RuntimeListResponse['runtimes'];
  providerProfileId?: string;
  providerProfiles: ProviderProfileSummary[];
  daemonOnline: boolean;
  onRuntimeChange: (runtimeId: string) => void;
  onProviderProfileChange: (profileId?: string) => void;
  onRefreshRuntimes: () => Promise<void>;
  onOpenSettings: () => void;
}
