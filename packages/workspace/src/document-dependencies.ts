import { parse } from 'acorn';
import type { Node } from 'acorn';

/** Extracted dependency information from script syntax. */
export type ScriptDependency = { kind: 'module' | 'resource'; value?: string };
type SyntaxNode = Node & Record<string, unknown>;
const node = (value: unknown): value is SyntaxNode => value !== null && typeof value === 'object' && 'type' in value;
const literal = (value: unknown): string | undefined => {
  if (!node(value)) { return undefined; }
  if (value.type === 'Literal' && typeof value.value === 'string') { return value.value; }
  if (value.type === 'TemplateLiteral' && Array.isArray(value.expressions) && value.expressions.length === 0
      && Array.isArray(value.quasis) && node(value.quasis[0])) {
    const text = value.quasis[0].value as { cooked?: unknown };

    return typeof text.cooked === 'string' ? text.cooked : undefined;
  }

  return undefined;
};
const member = (value: unknown): string | undefined => {
  if (!node(value)) { return undefined; }
  if (value.type === 'Identifier') { return value.name as string; }
  if (value.type === 'MemberExpression') { return value.computed === true ? literal(value.property) : member(value.property); }

  return undefined;
};

/** Extract script dependencies through syntax analysis, ignoring comments and similar text in strings. */
export function scriptDependencies(source: string): ScriptDependency[] {
  const tree = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const dependencies: ScriptDependency[] = [];
  const pending: SyntaxNode[] = [];

  if (node(tree)) { pending.push(tree); }

  while (pending.length) {
    const current = pending.pop()!;

    if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(current.type) && node(current.source)) {
      dependencies.push({ kind: 'module', value: literal(current.source) });
    } else if (current.type === 'ImportExpression') {
      dependencies.push({ kind: 'module', value: literal(current.source) });
    } else if (current.type === 'CallExpression' || current.type === 'NewExpression') {
      const name = member(current.callee);
      const args = Array.isArray(current.arguments) ? current.arguments as unknown[] : [];

      if (name === 'require') { dependencies.push({ kind: 'module', value: literal(args[0]) }); }
      const moduleAsset = name === 'URL' && node(args[1]) && args[1].type === 'MemberExpression'
        && node(args[1].object) && args[1].object.type === 'MetaProperty';
      const values = name === 'importScripts' ? args
        : moduleAsset || ['fetch', 'Worker', 'SharedWorker', 'WebSocket', 'EventSource', 'sendBeacon'].includes(name ?? '') ? [args[0]] : [];

      for (const value of values) {
        const reference = literal(value);

        if (reference !== undefined) { dependencies.push({ kind: 'resource', value: reference }); }
      }
    }
    for (const value of Object.values(current)) {
      if (node(value)) { pending.push(value); } else if (Array.isArray(value)) { for (const child of value) { if (node(child)) { pending.push(child); } } }
    }
  }

  return dependencies;
}

/** Bundling error reported when reader scripts still depend on external modules or resources. */
export class UnbundledViewerError extends Error {
  constructor() { super('Viewer dependencies must be included in the package. Bundle imports and external resources before installing.'); }
}

/** Check if the reader is a single, standalone script that includes resources; throw an exception when a statically identifiable module dependency or a remote loading address is detected (the dynamic address is handled by runtime strategy). */
export function assertBundledViewer(source: string, requireEntry = false): void {
  for (const dependency of scriptDependencies(source)) {
    if (dependency.kind === 'module' || !/^(?:data:|blob:)/i.test(dependency.value ?? '')) { throw new UnbundledViewerError(); }
  }
  const tree = parse(source, { ecmaVersion: 'latest', sourceType: 'script' });

  if (!requireEntry) { return; }

  const pending: SyntaxNode[] = [tree as unknown as SyntaxNode];

  while (pending.length) {
    const current = pending.pop()!;

    const left = current.left as SyntaxNode | undefined;
    const right = current.right as SyntaxNode | undefined;
    const leftObject = left?.object as SyntaxNode | undefined;
    const leftProperty = left?.property as SyntaxNode | undefined;

    if (current.type === 'AssignmentExpression' && current.operator === '=' && left?.type === 'MemberExpression'
      && leftObject?.name === 'window' && leftProperty?.name === 'renderViewer' && !left.computed
      && right !== undefined && !['Literal', 'ArrayExpression', 'ObjectExpression', 'TemplateLiteral', 'ClassExpression'].includes(right.type)) { return; }
    for (const value of Object.values(current)) {
      if (node(value)) { pending.push(value); } else if (Array.isArray(value)) { pending.push(...value.filter(node)); }
    }
  }
  throw new Error('Assign a function to window.renderViewer.');
}
