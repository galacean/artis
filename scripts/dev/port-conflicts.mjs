import { once } from 'node:events';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { inspectServices } from '../../packages/service-host/src/inspector.mjs';
import { appServiceStatus, discoverAppProcesses } from '../../packages/service-host/src/processes.mjs';
import { stopServiceProcesses } from '../../packages/service-host/src/stop.mjs';
import { backendEnvironment, connectPort, servicePorts } from '../service-config.mjs';
import { artisCheckout, identifyService } from './process-identity.mjs';
import { repository } from './local-processes.mjs';

const context = { root: repository, identify: identifyService };
const terminalPrompt = () => process.stdin.isTTY && process.stdout.isTTY && !process.env.CI ? choose : undefined;

async function choose(actions) {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    actions.forEach(([_, text], index) => console.info(`  ${index + 1}. ${text}`));
    input.setPrompt('请选择（回车取消） ');
    input.prompt();
    for await (const line of input) return actions[Number(line.trim()) - 1]?.[0];
  } finally { input.close(); }
}

// A launcher shuts down its siblings when a child exits. Include its whole tree in
// the preview, while leaving independently started services in this checkout alone.
function processTree(entries, listener) {
  const byPid = new Map(entries.map(entry => [entry.pid, entry]));
  function top(entry) {
    while (byPid.has(entry.parent)) entry = byPid.get(entry.parent);
    return entry;
  }
  const root = top(listener);
  return entries.filter(entry => top(entry) === root);
}

function inspectOwners(rows) {
  const checkouts = new Map();
  return rows.flatMap(row => row.owners.map(owner => {
    const root = artisCheckout(owner.directory);
    if (root && !checkouts.has(root)) checkouts.set(root, discoverAppProcesses(root, identifyService));
    const entries = checkouts.get(root);
    const listener = entries?.find(entry => entry.pid === owner.pid);
    const role = listener?.parentLabel === 'App 代理' ? listener.parentLabel : listener?.label;
    if (!['Web', 'Local daemon', 'OpenSandbox backend', 'App 代理', 'Connect CLI'].includes(role)) return { row, owner };
    return { row, owner, root, role, targets: processTree(entries, listener) };
  }));
}

function preview(conflicts) {
  const targets = new Map();
  for (const { row, owner, role, root, targets: tree } of conflicts) {
    const reason = row.reason || '端口已被占用';
    console.info(`[${row.label}] ${row.port} ${reason} · ${role ?? '其他程序'} PID ${owner.pid} · ${root ?? owner.directory ?? '目录未知'}`);
    for (const entry of tree ?? []) targets.set(entry.pid, entry);
  }
  return [...targets.values()];
}

async function stopConfirmed(conflicts, targets) {
  const ports = conflicts.map(({ row }) => [row.port, row.label]);
  const rows = appServiceStatus({ ...context, ports }).filter(row => ports.some(([port]) => row.port === port));
  const current = inspectOwners(rows);
  const unchanged = current.length === conflicts.length && conflicts.every(({ row, owner, root, role, targets: tree }) => {
    const next = current.find(item => item.row.port === row.port && item.owner.pid === owner.pid);
    return next?.root === root && next.role === role && next.owner.directory === owner.directory
      && next.targets.length === tree.length && tree.every(entry => next.targets.some(live =>
        live.pid === entry.pid && live.started === entry.started && live.command === entry.command));
  });
  if (!unchanged) throw new Error('占用端口的进程已变化，已取消停止。请重新运行命令。');
  await stopServiceProcesses(targets);
  console.info('已停止确认的 Artis 实例，项目数据保留。');
}

async function allocatePorts(conflicts, specs) {
  const used = new Set(specs.map(spec => spec.port));
  const overrides = {};
  for (const { spec } of conflicts) {
    let port;
    do {
      const server = createServer().listen(0, '127.0.0.1');
      await once(server, 'listening');
      port = server.address().port;
      await new Promise(resolve => server.close(resolve));
    } while (used.has(port));
    used.add(port);
    overrides[spec.portName] = String(port);
    console.info(`[${spec.label}] 本次使用 ${spec.portName}=${port}，原端口 ${spec.port}`);
  }
  return overrides;
}

function showScope(targets) {
  const services = targets.filter(entry => entry.label !== '服务子进程');
  console.info('停止会断开相关页面，范围包括同一启动器下的服务和子进程。');
  console.info(services.map(entry => `${entry.label} (PID ${entry.pid})`).join('、'));
}

const localUnits = units => units.filter(unit => unit.identify === identifyService);

function portSpecs(units) {
  return localUnits(units).flatMap(unit => unit.specs.map(spec => ({
    ...spec, portName: unit.portName, configuredPort: unit.configuredPort ?? spec.port,
  })));
}

// Reuse a temporary port only while the registered process still listens there.
// Re-resolve the entire plan so Web fingerprints, allowed origins and Connect agree.
export async function configurePorts(units, options, resolve, prompt = terminalPrompt()) {
  const original = portSpecs(units);
  if (!original.length || !['darwin', 'linux'].includes(process.platform)) return units;
  const overrides = {};
  for (const row of appServiceStatus(context)) {
    if (!row.instance?.requestedPort || row.status !== 'running') continue;
    const spec = original.find(item => item.label === row.label && item.configuredPort === row.instance.requestedPort);
    if (spec?.portName) overrides[spec.portName] = String(row.port);
  }
  const replan = async () => {
    const plan = await resolve(overrides);
    for (const unit of localUnits(plan)) for (const spec of unit.specs) {
      const requested = original.find(item => item.portName === unit.portName)?.configuredPort;
      if (requested && spec.port !== requested) spec.requestedPort = requested;
    }
    return plan;
  };
  const active = Object.keys(overrides).length ? await replan() : units;
  if (options.status) return active;
  const changes = await resolveConflicts(portSpecs(active), options, prompt);
  if (!changes) return active;
  Object.assign(overrides, changes);
  return replan();
}

async function resolveConflicts(specs, options, prompt) {
  const rows = await inspectServices(context, specs, { collect: true });
  const failures = rows.filter(row => !['running', 'stopped'].includes(row.status));
  if (!failures.length) return;
  const conflicts = inspectOwners(failures);
  const targets = preview(conflicts);
  const canStop = conflicts.length && conflicts.every(item => item.targets);
  const canMove = failures.every(row => row.status === 'foreign' && !row.owners.some(owner => owner.owned)
    && row.spec.portName && !row.spec.instanceId)
    && !rows.some(row => row.status === 'running' && failures.some(({ port }) =>
      row.spec.targetPort === port || (row.spec.origin && Number(new URL(row.spec.origin).port) === port)));
  const actions = [];
  if (canStop && prompt && !options['auto-ports']) {
    showScope(targets);
    actions.push(['stop', conflicts.every(item => item.owner.owned) ? '重启异常实例并继续启动' : '停止上述 Artis 实例并启动当前项目']);
  }
  if (canMove) actions.push(['move', '保留现有进程，使用其他可用端口启动']);
  if (options['auto-ports'] && canMove) return allocatePorts(failures, specs);
  if (!prompt && !options['auto-ports']) {
    throw new Error('未启动。请在交互终端运行 pnpm app:up 处理冲突。' + (canMove ? '也可追加 --auto-ports 临时换端口。' : ''));
  }
  if (!actions.length) throw new Error('无法自动处理，请用 pnpm app:status 核对现有连接，先停止冲突服务再启动。');
  const action = await prompt([...actions, ['cancel', '取消启动']]);
  if (action === 'move' && canMove) return allocatePorts(failures, specs);
  if (action !== 'stop' || !canStop) throw new Error('已取消启动。');
  await stopConfirmed(conflicts, targets);
  return {};
}

export async function afterDown(units, options, prompt = terminalPrompt()) {
  let ports;
  if (units) ports = localUnits(units).flatMap(unit => unit.specs.map(spec => [spec.port, spec.label]));
  else {
    // Shutdown must still work with a broken .env.local.
    try {
      const env = backendEnvironment();
      ports = servicePorts(env);
      const connect = connectPort(env);
      if (connect) ports.push([connect, 'Connect CLI']);
    } catch { return; }
  }
  if (!ports.length) return;
  const rows = appServiceStatus({ ...context, ports }).filter(row => row.status === 'foreign');
  if (!rows.length) return;
  const owners = inspectOwners(rows).filter(item => !item.owner.owned);
  const targets = preview(owners);
  const conflicts = owners.filter(item => item.targets);
  if (!conflicts.length) return;
  if (options['dry-run'] || options.force || options['include-demos'] || !prompt) {
    console.info('保留其他目录的实例。如需停止，请在交互终端运行 pnpm app:down。');
    return;
  }
  showScope(targets);
  const action = await prompt([['stop', '停止上述其他目录的 Artis 实例'], ['cancel', '保留运行']]);
  if (action === 'stop') await stopConfirmed(conflicts, targets);
}
