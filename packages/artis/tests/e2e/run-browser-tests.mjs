#!/usr/bin/env node
// @ts-check

import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const E2E_DIR = path.dirname(fileURLToPath(import.meta.url))
const PACKAGE_DIR = path.resolve(E2E_DIR, '../..')
const ARTIFACT_DIR = path.join(E2E_DIR, '.artifacts')

/**
 * Run the page and upgrade console/page exceptions to gate failure.
 * @param {import('playwright').Browser} browser
 * @param {string} baseUrl
 * @param {string} name
 * @param {string} pathName
 * @param {(page: import('playwright').Page) => Promise<void>} verify
 */
async function runPage (browser, baseUrl, name, pathName, verify) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  /** @type {string[]} */
  const browserErrors = []
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`))
  try {
    await page.goto(`${baseUrl}/${pathName}`, { waitUntil: 'networkidle' })
    await verify(page)
    assert.deepEqual(browserErrors, [], `${name} emitted browser errors:\n${browserErrors.join('\n')}`)
    console.log(`Browser E2E passed: ${name}`)
  } catch (error) {
    await page.screenshot({ path: path.join(ARTIFACT_DIR, `${name}-failure.png`), fullPage: true })
    if (browserErrors.length > 0 && error instanceof Error && !error.message.includes(browserErrors[0])) {
      error.message += `\n${browserErrors.join('\n')}`
    }
    throw error
  } finally {
    await page.close()
  }
}

const server = await preview({
  configFile: path.join(PACKAGE_DIR, 'vite.e2e.config.ts'),
  preview: { host: '127.0.0.1', port: 0, strictPort: false },
})
const address = server.httpServer.address()
assert(address && typeof address !== 'string', 'Vite preview did not expose a TCP port.')
const baseUrl = `http://127.0.0.1:${address.port}`
let browser

try {
  browser = await chromium.launch({ headless: true })
  await runPage(browser, baseUrl, 'card-capture', 'cases/card-capture/index.html', async page => {
    await page.waitForFunction(() => document.body.dataset.status, undefined, { timeout: 30000 })
    assert.equal(await page.getAttribute('body', 'data-status'), 'passed')
  })

  await runPage(browser, baseUrl, 'loading-tips', 'cases/loading-tips/index.html', async page => {
    await page.waitForFunction(() => window.__LOADING_TIPS_RESULT__?.completed === true, undefined, { timeout: 60_000 })
    const result = await page.evaluate(() => window.__LOADING_TIPS_RESULT__)
    assert.equal(result?.passed, true, `Loading tips failed: ${JSON.stringify(result)}`)
    assert.equal(await page.locator('[data-artis-animated-svg]').count(), 0, 'Loading tips leaked SVG animation nodes')
  })
  await runPage(browser, baseUrl, 'geometry-loading', 'cases/geometry-loading/index.html', async page => {
    await page.waitForFunction(() => window.__GEOMETRY_LOADING_RESULT__?.completed === true, undefined, { timeout: 60_000 })
    const result = await page.evaluate(() => window.__GEOMETRY_LOADING_RESULT__)
    assert.equal(result?.passed, true, `Geometry and animation cases failed: ${JSON.stringify(result)}`)
    // Shape: Mode events, Escape to exit, Drag and drop creation.
    const { modeUpdates, stateUpdates } = await page.evaluate(() => {
      const artis = window.geometryArtis
      /** @type {{ id: string, shape?: string, current: boolean }[]} */
      const updates = []
      /** @type {string[]} */
      const stateUpdates = []
      const stateOff = artis.on('state.change', (_previous, current) => stateUpdates.push(current.id))
      const off = artis.editor2D.on('editmodechange', mode => {
        const shape = mode instanceof window.geometryTypes.ShapeEditMode ? mode.shape : undefined
        updates.push({ id: mode.id, shape, current: mode === artis.editor2D.getActiveEditMode() })
      })
      artis.operations.openShapeGizmo('rect')
      artis.states.activate('shape', { primitive: 'star' })
      artis.states.activate('move')
      off()
      stateOff()
      return { modeUpdates: updates, stateUpdates }
    })
    assert.deepEqual(stateUpdates, ['shape', 'move'], 'Tool states did not report entry and exit, or repeated selection reentered the state')
    assert.deepEqual(modeUpdates.map(update => update.id), ['shape', 'shape', 'default-selection'], 'Mode observation did not track internal changes and explicit Move')
    assert.equal(modeUpdates[1].shape, 'star')
    assert.ok(modeUpdates.every(update => update.current), 'Mode events must expose the currently active mode')
    await page.evaluate(() => window.geometryArtis.operations.openShapeGizmo('rect'))
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => window.geometryArtis.editor2D.getActiveEditMode().id), 'default-selection', 'Idle Shape Escape did not exit')
    assert.equal(await page.evaluate(() => window.geometryArtis.states.activeState.id), 'move', 'Shape Escape left the tool state active')
    await page.evaluate(() => {
      const artis = window.geometryArtis

      window.geometryCreated = []
      window.otherCreated = []
      artis.on('item.geometryCreate', ({ type }) => window.geometryCreated.push(type))
      artis.on('item.create', ({ type }) => window.otherCreated.push(type))
      artis.operations.openShapeGizmo('ellipse')
    })
    await page.mouse.move(100, 230)
    await page.mouse.down()
    await page.mouse.move(220, 310, { steps: 6 })
    await page.mouse.up()
    assert.equal(await page.evaluate(() => window.geometryArtis.store.items.length), 4, 'Shape drawing did not commit exactly one item')
    // Pen: temporary Hand, node editing, undo, and cancel.
    await page.evaluate(() => window.geometryArtis.operations.openPenGizmo())
    assert.equal(await page.evaluate(() => window.geometryArtis.states.activeState.id), 'pen')
    await page.mouse.click(350, 250)
    await page.evaluate(() => {
      const artis = window.geometryArtis
      const mode = artis.editor2D.getActiveEditMode()
      artis.states.push('hand')
      if (artis.states.activeState.id !== 'hand') throw new Error('Temporary Hand did not update the active state')
      artis.states.pop()
      if (artis.states.activeState.id !== 'pen') throw new Error('Temporary Hand did not restore Pen state')
      if (artis.editor2D.getActiveEditMode() !== mode) throw new Error('Temporary Hand replaced Pen mode')
    })
    await page.mouse.click(450, 250)
    await page.mouse.click(400, 330)
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(() => window.geometryArtis.store.items.filter(item => item.type === 'pen').length), 1, 'Pen drawing did not commit')
    assert.deepEqual(await page.evaluate(() => window.geometryArtis.store.items.find(item => item.type === 'pen')?.property.fill), null, 'Open pen paths should use the tool’s unfilled default')
    assert.deepEqual(await page.evaluate(() => window.geometryCreated), ['shape', 'pen'], 'Geometry creation did not report the Shape and Pen types.')
    assert.deepEqual(await page.evaluate(() => window.otherCreated), [], 'Geometry creation leaked into the item-create tool event.')
    await page.evaluate(() => { window.geometryArtis.operations.closeGeometryGizmo(); window.geometryArtis.operations.undo() })
    assert.equal(await page.evaluate(() => window.geometryArtis.store.items.filter(item => item.type === 'pen').length), 0, 'Pen undo left the draft in the Store')
    await page.evaluate(() => {
      const artis = window.geometryArtis
      artis.operations.redo()
      const pen = artis.store.items.find(item => item.type === 'pen')
      if (!pen) throw new Error('Redo did not restore the pen')
      artis.selection.setSelectedItems([pen.vfxItemId])
      artis.operations.openPenGizmo(true)
    })
    await page.evaluate(() => {
      const editor = window.geometryArtis.editor2D
      window.penModeUpdates = []
      window.offPenModeUpdates = editor.on('editmodechange', mode => {
        if (!(mode instanceof window.geometryTypes.PenEditMode)) throw new Error('Expected Pen mode')
        window.penModeUpdates.push({ id: mode.id, lassoMode: mode.lassoMode, current: mode === editor.getActiveEditMode() })
      })
    })
    await page.keyboard.press('q')
    assert.deepEqual(await page.evaluate(() => window.penModeUpdates), [
      { id: 'pen', lassoMode: true, current: true },
    ], 'Native Pen keyboard option did not publish a mode change')
    await page.keyboard.press('q')
    assert.deepEqual(await page.evaluate(() => {
      window.offPenModeUpdates()
      return window.penModeUpdates
    }), [
      { id: 'pen', lassoMode: true, current: true },
      { id: 'pen', lassoMode: false, current: true },
    ], 'Native Pen keyboard option did not publish its reset')
    await page.mouse.move(350, 250)
    await page.mouse.down()
    await page.mouse.move(330, 210, { steps: 5 })
    await page.mouse.up()
    const readPenPoint = () => {
      const point = window.geometryArtis.store.items.find(item => item.type === 'pen')?.property.path.points[0]
      if (!point) throw new Error('Missing first pen point')
      return point
    }
    const editedPoint = await page.evaluate(readPenPoint)
    assert.ok(Math.abs(editedPoint.x) > 10 || Math.abs(editedPoint.y) > 10, 'Pen node drag was not saved')
    await page.evaluate(() => window.geometryArtis.operations.undo())
    const restoredPoint = await page.evaluate(readPenPoint)
    assert.ok(Math.abs(restoredPoint.x) < 0.001 && Math.abs(restoredPoint.y) < 0.001, 'Pen node undo did not restore the path')
    await page.mouse.click(500, 350, { button: 'right' })
    assert.equal(await page.evaluate(() => window.geometryArtis.editor2D.getActiveEditMode().id), 'default-selection', 'Idle Pen right-click did not exit')
    assert.equal(await page.evaluate(() => window.geometryArtis.states.activeState.id), 'move', 'Pen right-click left the tool state active')
    await page.evaluate(() => window.geometryArtis.operations.openShapeGizmo('rect'))
    await page.mouse.move(550, 250)
    await page.mouse.down()
    await page.mouse.move(620, 300, { steps: 4 })
    await page.keyboard.press('Escape')
    await page.mouse.up()
    assert.equal(await page.evaluate(() => window.geometryArtis.store.items.length), 5, 'Canceled drawing left an orphan item')
    // Text: Switching tools, temporary Hand, target switching, and interaction creation.
    await page.evaluate(async () => {
      const artis = window.geometryArtis
      const type = window.geometryTypes.ArtisItemType.TEXT
      await artis.command.execute('item.create', { schemas: [
        { id: 'text-state-1', type, property: { position: [250, 380], width: 150, text: 'Before', fontFamily: 'sans-serif', fontSize: 32, lineHeight: 40, color: [0, 0, 0, 1] } },
        { id: 'text-state-2', type, property: { position: [420, 380], width: 150, text: 'Second', fontFamily: 'sans-serif', fontSize: 32, lineHeight: 40, color: [0, 0, 0, 1] } },
      ] }).completion
      artis.command.execute('state.textEdit', { itemId: 'text-state-1', selectAll: true })
    })
    await page.waitForFunction(() => {
      const textarea = document.activeElement
      return textarea instanceof HTMLTextAreaElement && textarea.value === 'Before'
        && textarea.selectionStart === 0 && textarea.selectionEnd === textarea.value.length
    })
    assert.equal(await page.evaluate(() => window.geometryArtis.states.activeState.id), 'textEdit')
    await page.keyboard.type('After')
    await page.evaluate(() => window.geometryArtis.states.activate('shape'))
    assert.equal(await page.locator('textarea').count(), 0, 'Switching tools leaked the text session')
    const readText = () => {
      const item = window.geometryArtis.item.getArtisItem('text-state-1')
      if (item?.type !== 'text') throw new Error('Missing text item')
      return item.property.text
    }
    await page.evaluate(() => window.geometryArtis.operations.undo())
    assert.equal(await page.evaluate(readText), 'Before', 'Text edit history was lost on state exit')
    await page.evaluate(() => window.geometryArtis.operations.redo())
    assert.equal(await page.evaluate(readText), 'After', 'Text redo failed')
    await page.evaluate(() => {
      const artis = window.geometryArtis
      artis.states.activate('textEdit', { itemId: 'text-state-1' })
      const mode = artis.editor2D.getActiveEditMode()
      artis.states.push('hand')
      artis.states.pop()
      if (artis.editor2D.getActiveEditMode() !== mode) throw new Error('Temporary Hand replaced text session')
      artis.states.activate('textEdit', { itemId: 'text-state-2', selectAll: true })
      const active = artis.editor2D.getActiveEditMode()
      if (!(active instanceof window.geometryTypes.TextEditMode) || active.editingItem?.getInstanceId() !== artis.item.toVfxItemId('text-state-2')) throw new Error('Text target was not changed')
    })
    await page.waitForFunction(() => document.activeElement instanceof HTMLTextAreaElement && document.activeElement.value === 'Second')
    assert.equal(await page.locator('textarea').count(), 1, 'Changing text target retained an old session')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => window.geometryArtis.states.activeState.id === 'move')
    const beforeTextCreate = await page.evaluate(() => {
      const artis = window.geometryArtis
      artis.command.execute('state.itemCreate', { createType: window.geometryTypes.ItemCreateType.TEXT })
      artis.editor2D.focus()
      return artis.store.items.length
    })
    await page.mouse.click(200, 440)
    await page.waitForFunction(() => window.geometryArtis.states.activeState.id === 'textEdit' && document.activeElement?.tagName === 'TEXTAREA')
    assert.equal(await page.evaluate(() => window.geometryArtis.store.items.length), beforeTextCreate + 1, 'Text Gizmo created duplicate items')
    assert.deepEqual(await page.evaluate(() => window.otherCreated), ['text'], 'Text creation did not report the item-create tool type.')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => window.geometryArtis.states.activeState.id === 'move')
    // Image tool: independent history and events; final verification and cleanup.
    const tools = /** @type {const} */ ([['imageCut', 'image-cut'], ['imageExpand', 'image-expand']])
    for (const [stateId, gizmoId] of tools) {
      await page.evaluate(stateId => {
        const artis = window.geometryArtis
        artis.selection.setSelectedItems([artis.item.toVfxItemId('svg')])
        artis.states.activate(stateId)
      }, stateId)
      await page.waitForFunction(gizmoId => {
        const manager = window.geometryArtis.gizmoManager
        return gizmoId === 'image-cut' ? manager.get(gizmoId)?.getCutBox() : manager.get(gizmoId)?.getExpandBox()
      }, gizmoId)
      const imageEdit = await page.evaluate(gizmoId => {
        const artis = window.geometryArtis
        const gizmo = artis.gizmoManager.get(gizmoId)
        if (!gizmo) throw new Error(`Missing ${gizmoId} gizmo`)
        const getBox = () => 'getCutBox' in gizmo ? gizmo.getCutBox() : gizmo.getExpandBox()
        const initial = getBox()?.clone()
        if (!initial) throw new Error(`Missing ${gizmoId} box`)
        const next = initial.clone()
        next.max.x -= 0.1
        let changes = 0
        const off = artis.on(`${gizmoId}.change`, () => changes++)
        artis.editor2D.emit('actionstart', { source: gizmo })
        if ('setCutBox' in gizmo) gizmo.setCutBox(next)
        else gizmo.setExpandBox(next)
        artis.editor2D.emit('actionupdate', { source: gizmo })
        artis.editor2D.emit('actioncommit', { source: gizmo })
        artis.operations.undo()
        const undone = getBox()?.max.x === initial.max.x
        artis.operations.redo()
        const redone = getBox()?.max.x === next.max.x
        off()
        artis.states.activate('move')
        return { changes, undone, redone }
      }, gizmoId)
      assert.deepEqual(imageEdit, { changes: 1, undone: true, redone: true }, `${stateId} lost event delivery or isolated history`)
    }
    assert.equal(await page.evaluate(() => {
      const artis = window.geometryArtis
      artis.states.activate('imageMask')
      const available = Boolean(artis.gizmoManager.get('mask'))
      artis.states.activate('move')
      return available
    }), true, 'Artis lost its image mask tool')
    await page.evaluate(() => window.geometryArtis.disposeAsync())
    assert.equal(await page.locator('[data-artis-animated-svg]').count(), 0, 'Disposal leaked SVG animation nodes')
  })
  await runPage(browser, baseUrl, 'resize-translation', 'cases/resize-translation/index.html', async page => {
    await page.waitForFunction(() => window.__CONTAINER_RESIZE_RESULT__?.completed === true)
    const handle = page.locator('#resize-handle')
    const box = await handle.boundingBox()
    assert(box, 'Resize handle is not visible.')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 80, { steps: 8 })
    await page.mouse.up()
    await page.waitForFunction(() => window.__CONTAINER_RESIZE_RESULT__?.resized === true)
    const result = await page.evaluate(() => window.__CONTAINER_RESIZE_RESULT__)
    assert.equal(result?.correct, true, `Resize coordinate verification failed: ${JSON.stringify(result)}`)
    assert.equal(result?.playerStable, true, `Player projection moved after resize: ${JSON.stringify(result)}`)
  })

  await runPage(browser, baseUrl, 'resize-render', 'cases/resize-render/index.html?mode=scene', async page => {
    await page.waitForFunction(() => window.__RESIZE_RENDER_RESULT__?.ready === true)
    await page.click('#sweep')
    await page.waitForFunction(() => window.__RESIZE_RENDER_RESULT__?.completed === true)
    const result = await page.evaluate(() => window.__RESIZE_RENDER_RESULT__)
    assert.ok(result && result.resizeCount > 0, `Resize did not sample any rendered frames: ${JSON.stringify(result)}`)
    assert.equal(result?.blankCount, 0, `Resize produced blank rendered frames: ${JSON.stringify(result)}`)
    assert.equal(result?.stable, true, `Player instance changed during resize: ${JSON.stringify(result)}`)
    assert.equal(result?.contextLost, false, `WebGL context was lost during resize: ${JSON.stringify(result)}`)
  })

  await runPage(browser, baseUrl, 'scene-artis', 'cases/scene-artis/index.html', async page => {
    await page.waitForFunction(() => window.__ARTIS_E2E_RESULT__?.completed === true, undefined, { timeout: 60_000 })
    const result = await page.evaluate(() => window.__ARTIS_E2E_RESULT__)
    assert.equal(result?.passed, true, `SceneArtis browser cases failed: ${JSON.stringify(result)}`)
    assert.ok(result.cases.length >= 19, 'SceneArtis browser suite did not execute every expected case.')
    assert.ok(result.cases.some(test => test.name.startsWith('Batch edits, history') && test.status === 'passed'), 'Missing batch persistence coverage.')
  })
} finally {
  await browser?.close()
  await server.close()
}
