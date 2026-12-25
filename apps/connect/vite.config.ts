import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { dependencies } from './package.json';

// Inline the local daemon only. Server resources, workspace binaries and native
// dependencies must keep their package-relative paths after installation.
export default defineConfig({
  build: {
    target: 'node24',
    minify: false,
    lib: { entry: 'src/cli.ts', formats: ['es'], fileName: () => 'cli.js' },
    rolldownOptions: {
      external: id => id.startsWith('node:') || Object.keys(dependencies).some(name => id === name || id.startsWith(name + '/')),
    },
  },
  resolve: {
    alias: { '@galacean/artis-agent-daemon/connect': fileURLToPath(new URL('../daemon/src/connect/server.ts', import.meta.url)) },
  },
});
