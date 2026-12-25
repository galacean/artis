import { productConfig } from 'virtual:product-config';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { ProductBrandImage } from '../../components/product-brand-image';
import { Icon } from '../../components/icon';

type HomeRailProps = {
  creating: boolean;
  onCreate: () => void;
  onOpenSettings: () => void;
}

export function HomeRail ({ creating, onCreate, onOpenSettings }: HomeRailProps): React.JSX.Element {
  useLocale();

  return (
    <nav className='home-rail' aria-label={t('home:homeRail.homePageNavigation')}>
      <ProductBrandImage className='home-rail-brand' variant='mark' alt={productConfig.brand.name} />
      <button type='button' className='home-rail-button is-primary' aria-label={t('app:brandMenu.newProject')} data-tooltip={t('app:brandMenu.newProject')} data-tooltip-pos='inline-end' disabled={creating} onClick={onCreate}>
        <Icon name={creating ? 'spinner' : 'plus'} size={18} />
      </button>
      <button type='button' className='home-rail-button home-rail-bottom' aria-label={t('app:workspace.setting')} data-tooltip={t('app:workspace.setting')} data-tooltip-pos='inline-end' onClick={onOpenSettings}>
        <Icon name='settings' size={18} />
      </button>
    </nav>
  );
}
