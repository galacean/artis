import { Icon } from '../../components/icon';
import type { IconName } from '../../components/icon';
import type { APIProviderPresetId } from './api-provider-presets';
import { DeepSeekIcon } from './deepseek-icon';
import { KimiIcon } from './kimi-icon';

type APIProviderIconProps = {
  className?: string;
  fallback?: 'api' | 'link' | 'server';
  providerId?: APIProviderPresetId;
}

export function APIProviderIcon ({ className, fallback = 'api', providerId }: APIProviderIconProps): React.JSX.Element {
  if (providerId === 'deepseek') {
    return <DeepSeekIcon className={joinClassNames('api-provider-image', className)} />;
  }
  if (providerId === 'kimi') {
    return <KimiIcon className={joinClassNames('api-provider-image', className)} />;
  }
  const iconName: IconName = fallback === 'link' ? 'link-out' : fallback === 'server' ? 'cloud-server' : 'api';

  return <Icon name={iconName} className={className} />;
}

function joinClassNames (...classNames: (string | undefined)[]): string | undefined {
  const value = classNames.filter(Boolean).join(' ');

  return value || undefined;
}
