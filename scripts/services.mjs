#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serviceCLI, stopAppServices as stop } from '../packages/service-host/src/index.mjs';
import { services, hostEnvironment } from './dev/host-services.mjs';
import { identifyService, developmentService } from './dev/process-identity.mjs';
import { configurePorts, afterDown } from './dev/port-conflicts.mjs';
import { repository } from './dev/local-processes.mjs';
export const stopAppServices = (options = {}) => stop({ root: repository, identify: identifyService, ...options });
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [action, ...args] = process.argv.slice(2);
    const run = args => serviceCLI({ definitions: services, env: hostEnvironment(), args, configurePorts, afterDown });
    if (action === 'up' || action === 'status') {
      await run(action === 'status' ? ['--status', ...args] : args);
    } else if (action !== 'down') {
      throw new Error('Usage: node scripts/services.mjs <up|status|down> [options]');
    } else if (args.includes('--help')) {
      await run(['--down', '--help']);
    } else if (!args.some(arg => /^--(?:services|only)(?:=|$)/.test(arg))) {
      // Emergency shutdown must still work when current port configuration is invalid.
      const { values } = parseArgs({ args: args.filter(arg => arg !== '--'), options: {
        'include-demos': { type: 'boolean' }, 'dry-run': { type: 'boolean' }, force: { type: 'boolean' },
      } });
      await stopAppServices({ identify: values['include-demos'] ? developmentService : identifyService,
        dryRun: values['dry-run'], force: values.force });
      await afterDown(undefined, values);
    } else await run(['--down', ...args]);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
