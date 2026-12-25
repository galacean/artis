import type { ComponentProps } from 'react';
import { productConfig } from 'virtual:product-config';
import { resolveProductAsset } from '../../shared/product';
import { useTheme } from '../features/theme/use-theme';

type ProductBrandImageProps = Omit<ComponentProps<'img'>, 'src'> & { variant: 'logo' | 'mark' }

export function ProductBrandImage ({ variant, alt = '', ...props }: ProductBrandImageProps): React.JSX.Element {
  const theme = useTheme();

  return <img {...props} alt={alt} src={resolveProductAsset(productConfig.brand.assets[theme][variant], import.meta.env.BASE_URL)} />;
}
