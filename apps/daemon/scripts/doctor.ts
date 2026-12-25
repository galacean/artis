import { startDaemonServer } from '../src/server.js';

const daemon = await startDaemonServer();

try {
  const response = await fetch(`${daemon.url}/health`);

  console.info(await response.text());
} finally {
  await daemon.close();
}
