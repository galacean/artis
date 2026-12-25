import { inspectServices as inspect, showServiceStatus as show, checkHealth as health } from '../../packages/service-host/src/inspector.mjs';
import { WORKSPACE_PROTOCOL_VERSION } from '../../packages/workspace/src/protocol-version.ts';
import { identifyService } from './process-identity.mjs';
import { connectSpec } from './connect-launch.mjs';
const decorate = spec => spec.connect ? { ...spec, ...connectSpec('http://127.0.0.1:' + spec.port, spec.instanceId, { directory: spec.dataDirectory, origin: spec.origin }), label: spec.label } : { workspaceProtocolVersion: WORKSPACE_PROTOCOL_VERSION, ...spec };
export const checkHealth = (spec, owner) => health(decorate(spec), owner);
export const inspectServices = (context, specs, options) => inspect({ identify: identifyService, ...context }, specs.map(decorate), options);
export const showServiceStatus = (context, specs) => show({ identify: identifyService, ...context }, specs.map(decorate));
