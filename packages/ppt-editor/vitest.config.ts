import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { defineConfig } from 'vitest/config';

const require = createRequire(import.meta.url);
const consumerRequire = createRequire(require.resolve('antd/package.json'));

// Linked consumers and the SDK must render with the same React instance.
export default defineConfig({
  resolve: { tsconfigPaths: true, alias: {
    react: dirname(require.resolve('react/package.json')),
    'react-dom': dirname(require.resolve('react-dom/package.json')),
    '@ant-design/icons': dirname(consumerRequire.resolve('@ant-design/icons/package.json')),
  } },
});
