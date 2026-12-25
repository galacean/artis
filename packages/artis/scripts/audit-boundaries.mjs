#!/usr/bin/env node

import path from 'node:path'
import process from 'node:process'
import ts from 'typescript'

const SOURCE_DOMAINS = new Set(['artis', 'core', 'features', 'shared', 'utils'])
const ARTIS_SUBPATH = '@galacean/artis/'
const EFFECTS_PACKAGE = /^@galacean\/effects(?:-|\/|$)/

/** All references are checked for layers; only runtime references participate in cyclic dependency detection. */
function moduleSpecifiers (sourceFile) {
  const specifiers = []
  const append = (literal, typeOnly = false, reExport = false) => {
    if (literal && ts.isStringLiteralLike(literal)) {
      specifiers.push({ value: literal.text, position: literal.getStart(sourceFile), typeOnly, reExport })
    }
  }
  const visit = node => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      append(node.moduleSpecifier, isTypeOnlyDeclaration(node), ts.isExportDeclaration(node))
      return
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      append(node.moduleReference.expression, node.isTypeOnly)
      return
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      append(node.argument.literal, true)
      return
    }
    if (ts.isCallExpression(node)) {
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require'
      if (isDynamicImport || isRequire) append(node.arguments[0])
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return specifiers
}

/** Determine whether the `import/export` declaration only carries types. */
function isTypeOnlyDeclaration (node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause
    if (!clause) return false
    if (clause.isTypeOnly) return true
    return !clause.name
      && ts.isNamedImports(clause.namedBindings)
      && clause.namedBindings.elements.length > 0
      && clause.namedBindings.elements.every(element => element.isTypeOnly)
  }
  if (ts.isExportDeclaration(node)) {
    if (node.isTypeOnly) return true
    return node.exportClause !== undefined
      && ts.isNamedExports(node.exportClause)
      && node.exportClause.elements.length > 0
      && node.exportClause.elements.every(element => element.isTypeOnly)
  }
  return false
}

/** Tarjan's Strongly Connected Components; each component returned is sorted by the path, ensuring stability in reporting. */
function stronglyConnectedComponents (graph) {
  let nextIndex = 0
  const indices = new Map()
  const lowLinks = new Map()
  const stack = []
  const onStack = new Set()
  const components = []

  const visit = node => {
    indices.set(node, nextIndex)
    lowLinks.set(node, nextIndex)
    nextIndex++
    stack.push(node)
    onStack.add(node)

    for (const edge of graph.get(node) ?? []) {
      if (!indices.has(edge.target)) {
        visit(edge.target)
        lowLinks.set(node, Math.min(lowLinks.get(node), lowLinks.get(edge.target)))
      } else if (onStack.has(edge.target)) {
        lowLinks.set(node, Math.min(lowLinks.get(node), indices.get(edge.target)))
      }
    }

    if (lowLinks.get(node) !== indices.get(node)) return
    const component = []
    let member
    do {
      member = stack.pop()
      onStack.delete(member)
      component.push(member)
    } while (member !== node)
    components.push(component.sort())
  }

  for (const node of [...graph.keys()].sort()) {
    if (!indices.has(node)) visit(node)
  }
  return components
}

/** Extract a readable cycle path from strongly connected components. */
function findCycle (component, graph) {
  const members = new Set(component)
  const start = component[0]
  const visited = new Set([start])
  const walk = (node, pathSoFar) => {
    const edges = (graph.get(node) ?? [])
      .filter(edge => members.has(edge.target))
      .sort((left, right) => left.target.localeCompare(right.target))
    for (const edge of edges) {
      if (edge.target === start) return { nodes: [...pathSoFar, start], firstEdge: pathSoFar.length === 1 ? edge : undefined }
      if (visited.has(edge.target)) continue
      visited.add(edge.target)
      const result = walk(edge.target, [...pathSoFar, edge.target])
      if (result) {
        if (pathSoFar.length === 1) result.firstEdge = edge
        return result
      }
    }
    return undefined
  }
  return walk(start, [start])
}

/** @internal will be stripped by `stripInternal`, while @package should remain in other publicly-signature referenced declarations. */
function checkRootExports (program, entryPath, report) {
  const checker = program.getTypeChecker()
  const entry = program.getSourceFile(entryPath)
  const root = entry && checker.getSymbolAtLocation(entry)
  if (!root) throw new Error(`Cannot resolve package root ${entryPath}`)

  const ancestors = new Set()
  const visit = (module, prefix) => {
    if (ancestors.has(module)) return
    ancestors.add(module)
    for (const symbol of checker.getExportsOfModule(module)) {
      const name = prefix + symbol.name
      const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
      const declaration = target.declarations?.find(node =>
        ts.getJSDocTags(node).some(tag => ['internal', 'package'].includes(tag.tagName.text)),
      )
      if (declaration) {
        report(declaration.getSourceFile(), declaration.getStart(), 'public-internal-export', name,
          'Package-private declaration must not be exported from the package root')
      } else if (target.flags & ts.SymbolFlags.Module) {
        visit(target, name + '.')
      }
    }
    ancestors.delete(module)
  }
  visit(root, '')
}

/** Only parse the production source code without loading external dependencies, libraries, and build artifacts. */
export function auditBoundaries (sourceDir) {
  const files = ts.sys.readDirectory(sourceDir, ['.ts', '.tsx'], ['**/*.d.ts', '**/node_modules/**', '**/dist/**'])
  const options = {
    noEmit: true, noLib: true, noResolve: true, types: [],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  }
  const program = ts.createProgram(files, options)
  const runtimeGraph = new Map(files.map(file => [file, []]))
  const relativePath = file => path.relative(path.dirname(sourceDir), file).split(path.sep).join('/')
  const issues = []
  const report = (sourceFile, position, rule, specifier, message) => {
    const line = sourceFile.getLineAndCharacterOfPosition(position).line + 1
    issues.push({ file: relativePath(sourceFile.fileName), line, rule, specifier, message })
  }
  checkRootExports(program, path.join(sourceDir, 'index.ts'), report)

  for (const file of files) {
    const sourceFile = program.getSourceFile(file)
    const importer = path.relative(sourceDir, file).split(path.sep)[0]
    const isPredict = relativePath(file).startsWith('src/core/predict/')
    const isSceneProtocol = relativePath(file).startsWith('src/core/scene-io/protocol/')
    for (const { value, position, typeOnly, reExport } of moduleSpecifiers(sourceFile)) {
      const fail = (rule, message) => report(sourceFile, position, rule, value, message)
      if (value.startsWith(ARTIS_SUBPATH)) {
        fail('self-subpath-import', 'production source must use relative domain barrels instead of package test aliases')
      }
      if (importer !== 'shared' && EFFECTS_PACKAGE.test(value)) {
        fail('runtime-facade', 'Galacean/Gizmo runtime dependencies must enter through src/shared')
      }
      if (!value.startsWith('.')) continue
      const resolved = path.resolve(path.dirname(file), value)
      const target = path.relative(sourceDir, resolved).split(path.sep)[0]
      if (reExport && SOURCE_DOMAINS.has(importer) && SOURCE_DOMAINS.has(target) && importer !== target) {
        fail('cross-domain-re-export', `${importer} cannot re-export symbols owned by ${target}`)
      }
      if (importer === 'core' && ['artis', 'features'].includes(target)) {
        fail('core-domain-direction', `core cannot depend on ${target}`)
      }
      if (importer === 'utils' && ['artis', 'core', 'features'].includes(target)) {
        fail('utils-purity', `utils cannot depend on ${target}`)
      }
      if (isPredict && target === 'utils') {
        fail('predict-self-contained', 'core/predict cannot depend on the package-wide utils domain')
      }
      if (isSceneProtocol && target === 'core' && !relativePath(resolved).startsWith('src/core/scene-io/protocol/')) {
        fail('scene-protocol-independence', 'scene protocol cannot depend on Artis models, adapters, stores or renderers')
      }
      if (!typeOnly) {
        const dependency = ts.resolveModuleName(value, file, options, ts.sys).resolvedModule?.resolvedFileName
        if (runtimeGraph.has(dependency)) runtimeGraph.get(file).push({ target: dependency, position })
      }
    }
  }

  for (const component of stronglyConnectedComponents(runtimeGraph)) {
    if (component.length === 1 && !runtimeGraph.get(component[0]).some(edge => edge.target === component[0])) continue
    const cycle = findCycle(component, runtimeGraph)
    report(program.getSourceFile(component[0]), cycle.firstEdge.position, 'runtime-cycle',
      cycle.nodes.map(relativePath).join(' -> '), 'runtime dependency cycle detected')
  }

  issues.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule))
  return { files: files.length, issues }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const result = auditBoundaries(path.resolve(import.meta.dirname, '../src'))
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    for (const finding of result.issues) {
      console.error(`${finding.file}:${finding.line} [${finding.rule}] ${finding.message}: ${finding.specifier}`)
    }
    console.log(`Boundary audit: ${result.files} source files, ${result.issues.length} issue(s).`)
  }
  process.exitCode = result.issues.length > 0 ? 1 : 0
}
