import { RunDirectoryStore } from '../../../packages/app-server/src/runs/run-store.js';

const store = new RunDirectoryStore();

await store.initialize();
await store.clear();

console.info('Cleared persisted agent runs.');
