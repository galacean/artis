import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { inspectServices, showServiceStatus } from './inspector.mjs';
import { runServices } from './process-launcher.mjs';
import { stopAppServices } from './stop.mjs';
import { withStartupLocks } from './startup-lock.mjs';

/** Trusted modules supply host definitions. No vendor discovery or SDK imports here. */
export async function loadServiceDefinitions(modules, definitions = []) {
  const result = [...definitions];
  for (const module of modules) {
    const loaded = await import(pathToFileURL(path.resolve(module)).href);
    const entries = loaded.services ?? loaded.default;
    if (!Array.isArray(entries)) throw new Error(`服务模块必须导出 services 数组：${module}`);
    result.push(...entries);
  }
  const ids = new Set();
  for (const definition of result) {
    if (!/^[a-z][a-z0-9-]*$/.test(definition.id) || ids.has(definition.id) || typeof definition.resolve !== 'function') {
      throw new Error(`无效或重复的服务注册：${definition.id}`);
    }
    ids.add(definition.id);
  }
  return result;
}

export async function resolveServiceUnits(definitions, ids, context, { explicit = true, status = false } = {}) {
  const selected = new Set(ids);
  for (const id of selected) if (!definitions.some(definition => definition.id === id)) throw new Error(`未知服务 '${id}'。可选：${definitions.map(d => d.id).join(', ')}`);
  const units = new Map();
  for (const definition of definitions.filter(d => selected.has(d.id))) {
    const resolved = await definition.resolve(context);
    if (!status && resolved.unavailable && !(await resolved.canReuse?.())) {
      if (explicit) throw new Error(`[${definition.id}] ${resolved.unavailable}`);
      console.warn(`[${definition.id}] 跳过：${resolved.unavailable}`);
      continue;
    }
    for (const unit of resolved.units) {
      if (!unit.id || !path.isAbsolute(unit.root)) throw new Error('服务必须提供稳定 ID 和绝对 root。');
      const previous = units.get(unit.id);
      if (previous && JSON.stringify(previous.specs) !== JSON.stringify(unit.specs)) throw new Error(`共享服务配置不一致：${unit.id}`);
      units.set(unit.id, previous ?? unit);
    }
  }
  const ports = new Set();
  for (const unit of units.values()) for (const spec of unit.specs) {
    if (!Number.isInteger(spec.port) || spec.port < 1 || spec.port > 65535 || ports.has(spec.port)) throw new Error(`服务端口冲突或无效：${spec.port}`);
    ports.add(spec.port);
  }
  const ordered = [], visiting = new Set(), done = new Set();
  function visit(unit) {
    if (done.has(unit.id)) return;
    if (visiting.has(unit.id)) throw new Error(`服务依赖循环：${unit.id}`);
    visiting.add(unit.id);
    for (const id of unit.after ?? []) if (units.has(id)) visit(units.get(id));
    visiting.delete(unit.id); done.add(unit.id); ordered.push(unit);
  }
  for (const unit of units.values()) visit(unit);
  return ordered;
}

export async function startServiceUnits(units) {
  return withStartupLocks(units.map(unit => unit.root), () => startLockedServiceUnits(units));
}

async function startLockedServiceUnits(units) {
  const builds = new Map();
  for (const unit of units) {
    const rows = await inspectServices(unit, unit.specs);
    const missing = rows.some(row => row.status === 'stopped');
    const preparation = await unit.prepare?.({ missing, rows });
    if ((missing || preparation?.build) && unit.build) {
      const { group, targets, run } = unit.build;
      const batch = builds.get(group) ?? { targets: new Set(), run };
      targets.forEach(target => batch.targets.add(target));
      builds.set(group, batch);
    }
  }
  for (const batch of builds.values()) await batch.run([...batch.targets]);
  // A process started outside this manager may have taken a port during a build.
  for (const unit of units) await inspectServices(unit, unit.specs);
  for (const unit of units) {
    if (unit.start) await unit.start();
    await inspectServices(unit, unit.specs, { register: true });
  }
}

export async function serviceCLI({ definitions = [], env = process.env, args = process.argv.slice(2), root = process.cwd(), configurePorts, afterDown } = {}) {
  const { values } = parseArgs({ args: args.filter(arg => arg !== '--'), options: {
    ...(configurePorts && { 'auto-ports': { type: 'boolean' } }),
    only: { type: 'string' }, services: { type: 'string', multiple: true },
    'no-open': { type: 'boolean' }, 'connect-data-dir': { type: 'string' },
    status: { type: 'boolean' }, down: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, force: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  const entries = await loadServiceDefinitions(values.services ?? [], definitions);
  if (values.help) {
    console.info(`用法：app:up [--only ${entries.map(d => d.id).join(',')}] [--services <模块路径>] [--status|--down] [--dry-run] [--no-open]${configurePorts ? ' [--auto-ports]' : ''}\n外部模块导出 services 数组；显式选择缺少配置的服务会返回失败。`);
    return;
  }
  if (values.status && (values.down || values.force || values['dry-run'])) throw new Error('--status 不能与停机选项一起使用。');
  if (values.force && !values.down) throw new Error('--force 需要 --down。');
  const management = values.status || values.down || values['dry-run'];
  if (management && values['auto-ports']) throw new Error('--auto-ports 仅用于启动。');
  const ids = values.only?.split(',').map(id => id.trim()) ?? entries.filter(d => management || d.default).map(d => d.id);
  const resolve = overrides => resolveServiceUnits(entries, ids, { env: { ...env, ...overrides }, options: values, root },
    { explicit: values.only !== undefined, status: Boolean(management) });
  const initial = await resolve();
  const plan = async () => configurePorts ? configurePorts(initial, values, resolve) : initial;
  if (values.status) {
    const units = await plan();
    const groups = new Map();
    for (const unit of units) {
      const group = groups.get(unit.root) ?? { root: unit.root, specs: [], identifiers: [] };
      group.specs.push(...unit.specs);
      if (unit.identify) group.identifiers.push(unit.identify);
      groups.set(unit.root, group);
    }
    for (const group of groups.values()) await showServiceStatus({ ...group,
      identify: (entry, cwd, checkout) => group.identifiers.map(match => match(entry, cwd, checkout)).find(Boolean),
    }, group.specs);
  } else if (values.down || values['dry-run']) {
    const units = initial;
    // An explicit definition supplies process ownership, never a stored PID alone.
    const groups = new Map();
    for (const unit of units) {
      const group = groups.get(unit.root) ?? [];
      if (unit.identify) group.push(unit.identify);
      groups.set(unit.root, group);
    }
    for (const [directory, identify] of groups) await stopAppServices({ root: directory,
      identify: (entry, cwd, checkout) => identify.map(match => match(entry, cwd, checkout)).find(Boolean),
      dryRun: values['dry-run'], force: values.force,
    });
    await afterDown?.(units, values);
  } else await runServices(() => withStartupLocks(initial.map(unit => unit.root), async () => {
    const units = await plan();
    if (units.some(unit => !initial.some(locked => locked.root === unit.root))) throw new Error('服务目录已变化，请重新启动。');
    await startLockedServiceUnits(units);
  }));
}
