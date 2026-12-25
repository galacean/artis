import { theme } from 'antd';
import type { AliasToken } from 'antd/es/theme/interface';

export const antdTokens: AliasToken = theme.getDesignToken();

const { colorBgBase } = antdTokens;

export const antdThemeConfig = {
  components: {
    Layout: {
      bodyBg: colorBgBase,
      headerBg: colorBgBase,
      siderBg: colorBgBase,
    },
  },
};
