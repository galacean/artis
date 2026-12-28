#!/usr/bin/env node
// @ts-check
/// <reference types="node" />

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import ts from 'typescript'

const packageRoot = path.resolve(import.meta.dirname, '..')
const fixtures = path.join(packageRoot, 'tests/consumer')
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
// Publishing dry-run also generates local archives and installs, prohibiting triggering of dependency lifecycle scripts.
const env = { ...process.env, npm_config_ignore_scripts: 'true', npm_config_dry_run: 'false' }

/** @param {string} tempDir */
function installTarball (tempDir) {
  const prepared = process.env.ARTIS_SDK_TARBALL
  if (prepared) {
    fs.copyFileSync(prepared, path.join(tempDir, path.basename(prepared)))
  } else {
    execFileSync(pnpm, ['pack', '--pack-destination', tempDir], { cwd: packageRoot, env, stdio: ['ignore', 'ignore', 'inherit'] })
  }
  const archive = fs.readdirSync(tempDir).find(file => file.endsWith('.tgz'))
  assert(archive, 'pnpm pack did not create an archive.')
  const manifest = JSON.parse(execFileSync('tar', ['-xOf', archive, 'package/package.json'], {
    cwd: tempDir, encoding: 'utf8',
  }))
  assert.equal(manifest.name, '@galacean/artis')
  assert.deepEqual(Object.keys(manifest.exports ?? {}), ['.', './capture'])
  for (const [name, version] of Object.entries({ ...manifest.dependencies, ...manifest.peerDependencies })) {
    assert.doesNotMatch(version, /^(?:catalog|link|file|workspace):/, `${name} must resolve outside the workspace.`)
  }

  // Host and SDK import Effects and FFD. Check consistency of constructors and singletons.
  const dependencies = {
    [manifest.name]: `file:./${archive}`,
    '@galacean/effects': manifest.dependencies['@galacean/effects'],
    '@galacean/effects-plugin-ffd': manifest.dependencies['@galacean/effects-plugin-ffd'],
    ...manifest.peerDependencies,
  }
  fs.writeFileSync(path.join(tempDir, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }))
  // Prioritize the re-use of the local `pnpm store` for environments that require access to the registry to resolve dependencies.
  try {
    execFileSync(pnpm, ['install', '--prod', '--prefer-offline', '--ignore-scripts'], { cwd: tempDir, env, stdio: 'inherit' })
  } catch (error) {
    throw new Error('Failed to install packed @galacean/artis tarball into isolated consumer dir (requires populated pnpm store or registry access).', { cause: error })
  }
  const packageDir = fs.realpathSync(path.join(tempDir, 'node_modules', manifest.name))
  const capture = manifest.exports['./capture']
  for (const file of [capture.types, capture.node, 'capture/bridge.js']) {
    assert.ok(fs.existsSync(path.join(packageDir, file)), 'Missing capture asset ' + file)
  }
  assert.ok(fs.readdirSync(path.join(packageDir, 'dist/capture')).some(file => file.endsWith('.mjs')))
  return packageDir
}

/**
 * Only generate .ts files during temporary projects to avoid aliasing of workspace source code and module expansion that may affect package testing.
 * @param {string} tempDir
 * @param {string} packageDir
 */
function checkDeclarations (tempDir, packageDir) {
  const consumerFiles = ['consumer.ts', 'variant-consumer.ts'].map(name => {
    const file = path.join(tempDir, name)
    fs.copyFileSync(path.join(fixtures, `${name}.fixture`), file)
    return file
  })
  /** @type {ts.CompilerOptions} */
  const options = {
    strict: true,
    noEmit: true,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    skipLibCheck: false,
  }
  /** @type {ts.FormatDiagnosticsHost} */
  const diagnosticsHost = {
    getCanonicalFileName: name => name,
    getCurrentDirectory: () => tempDir,
    getNewLine: () => '\n',
  }
  const declarationFiles = ts.sys.readDirectory(path.join(packageDir, 'dist'), ['.d.ts', '.d.mts', '.d.cts'])
  const program = ts.createProgram([...consumerFiles, ...declarationFiles], options)
  const ownedDiagnostics = ts.getPreEmitDiagnostics(program).filter(diagnostic => {
    const fileName = diagnostic.file?.fileName
    // Gizmo's declaration once referenced the Effects Math directory that NodeNext cannot parse.
    if (diagnostic.code === 2307 && fileName?.includes('/@galacean/effects-plugin-editor-gizmo/')) return true
    return diagnostic.category === ts.DiagnosticCategory.Error
      && fileName !== undefined
      && (consumerFiles.includes(fileName) || fileName.startsWith(packageDir + path.sep))
  })
  assert.equal(ownedDiagnostics.length, 0, ts.formatDiagnostics(ownedDiagnostics, diagnosticsHost))

  const legacy = ts.createProgram(consumerFiles, {
    ...options,
    skipLibCheck: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Node10,
  })
  const errors = legacy.getSemanticDiagnostics().filter(d => d.file?.fileName.startsWith(tempDir))
  assert.equal(errors.length, 0, ts.formatDiagnostics(errors, diagnosticsHost))

  return { program, declarationFiles }
}

/**
 * @param {ts.Program} program
 * @param {string} packageDir
 */
function checkCommandRegistry (program, packageDir) {
  const checker = program.getTypeChecker()
  const packageRoot = program.getSourceFile(path.join(packageDir, 'dist/index.d.ts'))
  const rootSymbol = packageRoot && checker.getSymbolAtLocation(packageRoot)
  assert.ok(rootSymbol, 'Missing package root declaration.')
  const rootExports = new Map(checker.getExportsOfModule(rootSymbol).map(symbol => [symbol.name, symbol]))
  const registryExport = rootExports.get('CommandRegistry')
  const registry = registryExport && checker.getAliasedSymbol(registryExport).declarations?.find(ts.isTypeAliasDeclaration)
  assert.ok(registry && ts.isTypeLiteralNode(registry.type), 'CommandRegistry must be an exported object type.')
  const commandTypes = new Set()
  const registryInputs = []
  for (const entry of registry.type.members) {
    assert.ok(ts.isPropertySignature(entry) && ts.isStringLiteral(entry.name) && entry.type && ts.isTypeLiteralNode(entry.type),
      'CommandRegistry entries must map command IDs to object types.')
    for (const member of entry.type.members) {
      assert.ok(ts.isPropertySignature(member) && ts.isIdentifier(member.name) && member.type,
        `${entry.name.text} must declare typed properties.`)
      const reference = member.type
      assert.ok(ts.isTypeReferenceNode(reference) && ts.isIdentifier(reference.typeName),
        `${entry.name.text}.${member.name.text} must refer to a named type.`)
      const name = reference.typeName.text
      const exported = rootExports.get(name)
      assert.ok(exported, `${name} must be exported from the package root.`)
      const referenced = checker.getSymbolAtLocation(reference.typeName)
      assert.ok(referenced, `Cannot resolve ${name} in CommandRegistry.`)
      assert.equal(checker.getAliasedSymbol(exported), checker.getAliasedSymbol(referenced),
        `${name} must match the type in CommandRegistry.`)
      if (member.name.text === 'args') {
        assert.match(name, /CommandInput$/)
        registryInputs.push(name)
      } else {
        commandTypes.add(name)
      }
    }
  }
  const names = [...rootExports.keys()]
  assert.deepEqual(names.filter(name => name.endsWith('CommandInput')).sort(), registryInputs.sort())
  assert.deepEqual(names.filter(name => name !== 'Command' && name.endsWith('Command')).sort(), [...commandTypes].sort())
  assert.deepEqual(names.filter(name => name.endsWith('CommandArgs')), [])
  for (const name of ['ItemAssetLoadOptions', 'ItemResourceMutationOptions', 'SpriteSourceOptions']) {
    assert.ok(rootExports.has(name), `${name} must be available through the public core exports.`)
  }

  return { registryInputs, commandTypes }
}

assert.ok(fs.existsSync(path.join(packageRoot, 'dist/index.mjs')), 'Build @galacean/artis before auditing the tarball.')
const tempDir = fs.mkdtempSync(path.join(tmpdir(), 'artis-consumer-'))
try {
  const packageDir = installTarball(tempDir)
  const { program, declarationFiles } = checkDeclarations(tempDir, packageDir)
  const { registryInputs, commandTypes } = checkCommandRegistry(program, packageDir)
  fs.copyFileSync(path.join(fixtures, 'consumer.mjs'), path.join(tempDir, 'consumer.mjs'))
  execFileSync(process.execPath, ['consumer.mjs', ...commandTypes], { cwd: tempDir, stdio: 'inherit' })
  console.log(`Tarball consumer audit: ${declarationFiles.length} TypeScript declarations, BaseArtis extension and concrete variant contracts, ${registryInputs.length} command inputs, ${commandTypes.size} command instance types, package metadata, NodeNext/node declarations, ESM/CJS runtime identity and subpath boundaries passed.`)
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true })
}
