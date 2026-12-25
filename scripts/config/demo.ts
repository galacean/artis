import react from '@vitejs/plugin-react';
import type { UserConfig } from 'vite';

export function demoConfig(port: number): UserConfig {
  return {
    base: './',
    plugins: [react()],
    server: { port, strictPort: true },
    resolve: { dedupe: ['react', 'react-dom'], tsconfigPaths: true },
  };
}
