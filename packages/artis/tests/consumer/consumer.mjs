import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import * as effectsEsm from '@galacean/effects'
import { FFDComponent as ffdEsm } from '@galacean/effects-plugin-ffd'
import * as esm from '@galacean/artis'

const require = createRequire(import.meta.url)
const cjs = require('@galacean/artis')

const effectsCjs = require('@galacean/effects')
const { FFDComponent: ffdCjs } = require('@galacean/effects-plugin-ffd')
for (const [root, effects, FFDComponent] of [[esm, effectsEsm, ffdEsm], [cjs, effectsCjs, ffdCjs]]) {
  for (const name of Object.keys(effects)) {
    assert.ok(name in root.Effects, name + ' must be available through the Effects namespace.')
    assert.equal(root.Effects[name], effects[name])
  }
  assert.equal(typeof root.GUI.Control, 'function')
  for (const [group, name] of [['EditorGizmo', 'PenGizmo'], ['Model', 'ModelMeshComponent'], ['Spine', 'SpineComponent'],
    ['Multimedia', 'VideoComponent'], ['RichText', 'RichTextComponent'], ['FFD', 'FFDComponent']]) {
    assert.ok(root[name])
    assert.equal(root[name], root[group][name])
  }
  for (const name of ['Player', 'Engine', 'VFXItem', 'ShapeComponent', 'Texture', 'spec', 'addItem', 'asserts']) {
    assert.equal(root[name], effects[name], name + ' must use the same runtime as Effects.')
  }
  assert.equal(root.EngineAssetManager, effects.AssetManager)
  assert.equal(root.PlayerVersion, effects.version)
  assert.equal(root.FFDComponent, FFDComponent)
  assert.equal(typeof root.loadGalaceanStatsPlugin, 'function')
  assert.equal(root.Stats, undefined)
  const shape = Object.create(root.ShapeComponent.prototype)
  assert.equal(root.VFXItem.prototype.getComponent.call({ components: [shape] }, effects.ShapeComponent), shape)
}
const requiredRuntime = [
  'Artis',
  'CommandService',
  'deepClone',
  'HistoryManager',
  'SceneArtis',
  'Operations',
  'ScreenshotRenderer',
  'ArtisItemType',
  'AlignType',
  'DistributeType',
  'gizmoConfig',
  'maskConfig',
  'rulerConfig',
  'selectionSnapConfig',
]
for (const name of requiredRuntime) {
  assert.ok(name in esm, `ESM root export is missing ${name}.`)
  assert.ok(name in cjs, `CJS root export is missing ${name}.`)
}
for (const name of [
  'Artis', 'SceneArtis', 'ScreenshotRenderer', 'downloadBlob', 'getColorByNormalizeColor',
  'getNormalizeColorByColor', 'getUniqueName', 'isObj', 'loadScriptAsync', 'logger', 'createShapeItemJSON',
]) {
  assert.equal(typeof esm[name], 'function', `ESM is missing ${name}`)
  assert.equal(typeof cjs[name], 'function', `CJS is missing ${name}`)
}
for (const api of [esm, cjs]) {
  for (const commandName of process.argv.slice(2)) {
    assert.ok(!(commandName in api), commandName + ' must be a type-only export.')
  }
  assert.equal(api.deepEquals({ ids: [1] }, { ids: [1] }), true)
  assert.equal(api.isEqual(0, 1e-7), true)
  const preferences = new api.UserPreferencesManager()
  preferences.setRuler({ enabled: false })
  assert.equal(preferences.getPreferences().ruler.enabled, false)
}
for (const subpath of ['artis', 'core', 'effects', 'features', 'orientation-transformer', 'shared', 'shared/effects', 'shared/runtime', 'utils']) {
  const specifier = `@galacean/artis/${subpath}`
  await assert.rejects(
    import(specifier),
    error => error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED',
    `${specifier} must fail through package exports.`,
  )
  assert.throws(
    () => require(specifier),
    error => error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED',
    `${specifier} must fail through package exports for CJS.`,
  )
}
