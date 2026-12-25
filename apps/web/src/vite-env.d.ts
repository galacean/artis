/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __ARTIS_CONNECT_TAG__: string;
declare const __ARTIS_DEV_CONNECTION__: { baseURL: string; namespace: string } | null;

declare module 'virtual:product-config' {
  export const productConfig: import('../product.config').ProductConfig;
}
