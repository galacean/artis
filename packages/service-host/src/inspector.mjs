import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { appServiceStatus } from './processes.mjs';

import { portOpen } from './process-launcher.mjs';
import { directoryID, registerService } from './instance-registry.mjs';
const HEALTH_PATH = '/health';
const listenerURL = port => new URL('http://127.0.0.1:' + port).origin;

const supportsDiscovery = ['linux', 'darwin'].includes(process.platform);
const mismatch = reason => { throw Object.assign(new Error(reason), { mismatch: true }); };

async function request(port, pathname, headers = {}) {
  return fetch(listenerURL(port) + pathname, {
    headers, redirect: 'error', signal: AbortSignal.timeout(3000),
  });
}

export async function checkHealth(spec, owner) {
  const { port, fingerprint, dataDirectory, runtime, origin } = spec;
  if (owner && spec.roles && !spec.roles.includes(owner.role)) mismatch(`实际进程为 ${owner.role}`);
  if (dataDirectory && owner && (!owner.dataDirectory || directoryID(owner.dataDirectory) !== directoryID(dataDirectory))) {
    mismatch('数据目录不一致或未持有指定目录的锁');
  }
  if (fingerprint) {
    await verifyWebConnection(listenerURL(port), fingerprint);
    if (spec.proxyRuntime && !spec.preflight) {
      const response = await request(port, '/artis-api' + HEALTH_PATH);
      if (!response.ok || !(await response.json()).runtimes?.some(item => item.runtimeId === spec.proxyRuntime)) {
        throw new Error('代理无法访问指定后端');
      }
    }
    return;
  }
  if (spec.probe) return spec.probe(port, owner);
  const headers = origin ? { Origin: origin } : {};
  if (runtime) {
    // Check the process and data lock before reading a credential. Never follow redirects.
    const challenge = await request(port, HEALTH_PATH, headers);
    if (challenge.status !== 401) mismatch('访问策略与预期的后端不一致');
    const directory = dataDirectory ?? owner?.dataDirectory;
    const token = spec.token || (directory && (await readFile(path.join(directory, 'access-token'), 'utf8')).trim());
    if (!token) mismatch('未找到后端凭据');
    headers.Authorization = 'Bearer ' + token;
  }
  const response = await request(port, HEALTH_PATH, headers);
  if (response.status === 401 || response.status === 403) mismatch('凭据或浏览器来源与当前服务不匹配');
  if (!response.ok) throw new Error(`健康检查返回 ${response.status}`);
  const health = await response.json();
  if (spec.workspaceProtocolVersion !== undefined && health.workspaceProtocolVersion !== spec.workspaceProtocolVersion) {
    mismatch(`工作区协议版本不匹配（需要 ${spec.workspaceProtocolVersion}，实际 ${health.workspaceProtocolVersion ?? '缺失'}），请重新构建并启动`);
  }
  if (runtime ? !health.runtimes?.some(item => item.runtimeId === runtime) : !health.environment?.dataDirectory) {
    mismatch('服务类型不一致');
  }
  if (!runtime && dataDirectory && directoryID(health.environment.dataDirectory) !== directoryID(dataDirectory)) {
    mismatch('daemon 数据目录不一致');
  }
}

// The same checks drive preflight, post-start registration and status reporting.
export async function inspectServices(context, specs, { status = false, register = false, collect = false } = {}) {
  const ports = specs.map(spec => [spec.port, spec.label]);
  if (status) for (const spec of specs) {
    if (spec.requestedPort && !ports.some(([port]) => port === spec.requestedPort)) ports.push([spec.requestedPort, spec.label]);
  }
  const rows = supportsDiscovery ? appServiceStatus({ ...context, ports }) : await fallback(ports);
  const result = [];
  for (const spec of specs) {
    const row = rows.find(item => item.port === spec.port);
    result.push({ ...row, label: spec.label, spec: { ...spec, preflight: !status && !register } });
  }
  if (status) {
    for (const row of rows) {
      if (specs.some(spec => spec.port === row.port)) continue;
      const { instance, port } = row;
      const template = specs.find(spec => spec.label === row.label);
      const spec = instance && template ? {
        ...template, port, dataDirectory: undefined, origin: undefined, fingerprint: instance.fingerprint,
        instanceId: instance.instanceId, targetPort: instance.targetPort,
      } : undefined;
      result.push({ ...row, spec });
    }
  }
  await Promise.all(result.map(async row => {
    const { owners, spec, instance } = row;
    if (row.status !== 'running' || !spec) return;
    try {
      const owner = owners[0];
      if (owners.length > 1) mismatch('多个进程监听同一端口');
      if (instance && instance.label !== row.label) mismatch(`登记的服务为 ${instance.label}`);
      if (instance?.dataID && (!owner?.dataDirectory || instance.dataID !== directoryID(owner.dataDirectory))) mismatch('数据目录已变化');
      await checkHealth(spec, owner);
      if (register && owner) registerService(context.root, spec, owner);
    } catch (error) {
      row.status = error.mismatch ? 'mismatch' : 'unhealthy';
      row.reason = error.message;
    }
  }));
  if (!status && !collect) {
    const failure = result.find(row => row.status !== 'running' && (register || row.status !== 'stopped'));
    if (failure) {
      const reason = failure.status === 'foreign' ? '端口被其他进程占用' : failure.reason ?? '服务未就绪';
      const owners = failure.owners.map(owner => `PID ${owner.pid}${owner.directory ? `，目录 ${owner.directory}` : ''}${owner.role ? `，服务 ${owner.role}` : ''}`).join('；');
      const action = failure.status === 'foreign'
        ? '请在该进程的启动终端停止它，或修改当前服务端口后重试。'
        : '请停止该旧实例后重试；app:status 可查看当前服务状态。';
      throw new Error(`[${failure.label}] ${failure.port} ${reason}，无法复用。${owners ? `占用者：${owners}。` : ''}${action}`);
    }
  }
  return result;
}

async function fallback(ports) {
  return Promise.all(ports.map(async ([port, label]) => ({
    port, label, status: await portOpen(port) ? 'running' : 'stopped', owners: [],
  })));
}

export async function showServiceStatus(context, specs) {
  const rows = await inspectServices(context, specs, { status: true });
  const states = { running: '● 运行中', stopped: '○ 未启动', starting: '◌ 启动中', foreign: '△ 端口冲突', mismatch: '△ 配置不匹配', unhealthy: '× 服务异常' };
  console.info(`当前 worktree：${context.root}`);
  for (const row of rows) {
    if (row.status === 'stopped' && rows.some(other => other.label === row.label && other.status !== 'stopped')) continue;
    const details = row.owners.map(owner => owner.owned || !owner.directory
      ? `PID ${owner.pid}` : `PID ${owner.pid}，目录 ${owner.directory}`);
    if (row.spec?.requestedPort) details.push(`临时端口，原端口 ${row.spec.requestedPort}`);
    if (row.instance?.targetPort) details.push(`连接端口 ${row.instance.targetPort}`);
    if (row.reason) details.push(row.reason);
    if (row.status === 'foreign') details.push('未识别为当前项目的服务');
    console.info(`${states[row.status]} ${row.label}: ${row.port}${details.length ? ' (' + details.join('，') + ')' : ''}`);
  }
}

export async function verifyWebConnection(webURL, fingerprint) {
  const response = await fetch(new URL('/__artis/dev-connection', webURL), { redirect: 'error', signal: AbortSignal.timeout(4000) });
  if (!response.ok || await response.text() !== fingerprint) {
    throw Object.assign(new Error('Web 的连接目标或配置不一致。请停止旧进程或换端口。'), { mismatch: true });
  }
}

export function webConfigID(baseURL, proxyTarget = '', namespace = '') {
  return createHash('sha256').update(JSON.stringify([baseURL, proxyTarget, namespace])).digest('hex');
}
