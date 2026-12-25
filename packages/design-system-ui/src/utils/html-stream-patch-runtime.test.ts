import { describe, expect, it } from 'vitest';

import * as htmlStreamRuntime from './html-stream-patch-runtime';

const { buildHtmlPrototypePatchRuntimeScript, createBrushTravelPath } = htmlStreamRuntime;

describe('brush travel path', () => {
  it('moves between targets with a bounded Z-shaped path', () => {
    const points = createBrushTravelPath(
      { x: 200, y: 100 },
      { x: 200, y: 500 },
      { width: 800, height: 600 },
    );

    expect(points).toHaveLength(4);
    expect(points[0]).toEqual({ x: 200, y: 100 });
    expect(points[3]).toEqual({ x: 200, y: 500 });
    expect(points[1].x).toBeLessThan(200);
    expect(points[2].x).toBeGreaterThan(200);
    expect(points.every(point => (
      point.x >= 20 && point.x <= 780 && point.y >= 20 && point.y <= 580
    ))).toBe(true);
  });
});

describe('html stream patch runtime', () => {
  const script = buildHtmlPrototypePatchRuntimeScript({
    eventName: 'huamei:test-patch',
    logicalViewport: { height: 800, width: 1200 },
    messageSource: 'huamei-test',
    minRevealMs: 640,
  });

  it('emits syntactically valid JavaScript', () => {
    const body = script.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');

    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    expect(() => new Function(body)).not.toThrow();
  });

  it('can load the self-contained runtime from a pinned external URL', () => {
    const externalScript = buildHtmlPrototypePatchRuntimeScript({
      eventName: 'huamei:test-patch',
      logicalViewport: { height: 800, width: 1200 },
      messageSource: 'huamei-test',
      minRevealMs: 640,
      runtimeScriptUrl: 'https://cdn.example.com/html-stream-runtime/0.2.8/runtime.js',
    });

    expect(externalScript).toContain('window.__HM_HTML_STREAM_CONFIG__');
    expect(externalScript).toContain('src="https://cdn.example.com/html-stream-runtime/0.2.8/runtime.js"');
    expect(externalScript).not.toContain('new MutationObserver');
  });

  it('observes browser-native DOM additions and reveals their real layout boxes', () => {
    expect(script).toContain('new MutationObserver');
    expect(script).toContain('mutation.addedNodes');
    expect(script).toContain('getBoundingClientRect()');
    expect(script).toContain('PATCH_PENDING_REVEAL_CLASS');
    expect(script).toContain('PATCH_REVEALING_CLASS');
    expect(script).toContain('if (document.body)');
    expect(script).toContain('document.addEventListener(\'DOMContentLoaded\', installRuntime');
  });

  it('freezes viewport-height classes and inline styles before measuring streamed elements', () => {
    expect(script).toContain('VIEWPORT_FREEZE_ATTRIBUTE');
    expect(script).toContain('freezeViewportHeightUnits');
    expect(script).toContain('freezeViewportClassAttribute');
    expect(script).toContain('freezeViewportStyleAttribute');
    expect(script).toContain('syncViewportStyleClone');
    expect(script).toContain('style:not([data-hm-stream-runtime])');
  });

  it('requires an explicit logical viewport and uses the shared CSS scanner', () => {
    expect(() => buildHtmlPrototypePatchRuntimeScript({
      eventName: 'huamei:test-patch',
      logicalViewport: undefined as never,
      messageSource: 'huamei-test',
      minRevealMs: 640,
    })).toThrow('logicalViewport');
    expect(script).toContain('scanViewportCssText');
    expect(script).toContain('css.startsWith(\'/*\', index)');
    expect(script).toContain('character === \'"\' || character === "\'"');
    expect(script).toContain('return Math.round(viewportUnitBasis(unit) * numericValue / 100)');
    expect(script).not.toContain('Math.min(window.innerHeight');
  });

  it('tracks dynamic head styles and restores originals when the runtime finalizes', () => {
    expect(script).toContain('new WeakMap()');
    expect(script).toContain('syncViewportStyleClone');
    expect(script).toContain('viewportHeadObserver.observe(document.head');
    expect(script).toContain('viewportHeadObserver.observe(document.body');
    expect(script).toContain('characterData: true');
    expect(script).toContain('mutation.removedNodes');
    expect(script).toContain('removeViewportStyleClone');
    expect(script).toContain('restoreViewportStyles()');
  });

  it('correlates lifecycle status with the SDK render instance', () => {
    expect(script).toContain('source: \'artis-card-html-stream-runtime\'');
    expect(script).toContain('runtimeId: RUNTIME_ID');
    expect(script).toContain('window.__ARTIS_CARD_HTML_RUNTIME_ID__');
  });

  it('freezes viewport-height values already present in the first streamed document', () => {
    expect(script).toContain('freezeViewportHeightUnits(document.documentElement)');
    expect(script).toContain('scanViewportCssText(arbitrary[3], false)');
  });

  it('keeps original style text and applies viewport freezing through a removable runtime clone', () => {
    expect(script).toContain('frozenStyle.setAttribute(\'data-hm-stream-runtime\', \'true\')');
    expect(script).toContain('styleElement.disabled = true');
    expect(script).toContain('styleElement.insertAdjacentElement(\'afterend\', frozenStyle)');
    expect(script).not.toContain('styleElement.textContent = frozenStyleText');
  });

  it('selects mutation-boundary reveal units and keeps short brush moves visible', () => {
    expect(script).toContain('collectMutationRevealUnits');
    expect(script).toContain('addedInBatch');
    expect(script).toContain('createBrushTravelPath');
    expect(script).toContain('travelPoints');
  });

  it('recursively splits safe semantic wrappers without dropping overflow units', () => {
    expect(script).toContain('tagName === \'MAIN\' || tagName === \'SECTION\' || tagName === \'ARTICLE\'');
    expect(script).toContain('tagName === \'DIV\'');
    expect(script).toContain('function revealUnitsForBoundary(element, depth)');
    expect(script).toContain('children.length === 1 && depth < 4');
    expect(script).toContain('if (!children.length) return (element.textContent || \'\').trim() ? [element] : []');
    expect(script).toContain('var repeatedSiblingUnits = children.length >= 3');
    expect(script).toContain('if (repeatedSiblingUnits && children.length <= MAX_REVEAL_UNITS) return children');
    expect(script).toContain('var expanded = children.flatMap');
    expect(script).toContain('if (expanded.length <= MAX_REVEAL_UNITS) return expanded');
    expect(script).not.toContain('units.slice(0, MAX_REVEAL_UNITS)');
    expect(script).toContain('var MAX_REVEAL_UNITS = 16');
  });

  it('coalesces parser mutations until the DOM has settled before selecting reveal units', () => {
    expect(script).toContain('var pendingMutations = []');
    expect(script).toContain('function flushMutationRevealUnits()');
    expect(script).toContain('function scheduleMutationRevealUnits(mutations)');
    expect(script).toContain('observer.takeRecords()');
    expect(script).toContain('var MUTATION_SETTLE_MS = 60');
    expect(script).toContain('if (mutationTimer) window.clearTimeout(mutationTimer)');
    expect(script).toContain('mutationTimer = window.setTimeout(flushMutationRevealUnits, MUTATION_SETTLE_MS)');
    expect(script).toContain('scheduleMutationRevealUnits(mutations)');
    expect(script).toContain('element === document.body || element === document.documentElement');
    expect(script).toContain('var element = node && node.nodeType === 1 ? node : null');
    expect(script).not.toContain('node && node.parentElement');
  });

  it('exposes an exact post-document-write chunk boundary', () => {
    expect(script).toContain('function commitChunk()');
    expect(script).toContain('commitChunk: commitChunk');
  });

  it('does not replace queued child units with a later ancestor mutation', () => {
    expect(script).toContain('Array.from(element.querySelectorAll(\'*\')).some');
    expect(script).toContain('queued.has(descendant)');
    expect(script).not.toContain('queue = queue.filter(function (candidate) { return !element.contains(candidate); })');
  });

  it('keeps an idle brush surface while the streamed body is still empty', () => {
    expect(script).toContain('var PATCH_EMPTY_SURFACE_CLASS = \'hm-patch-empty-surface\'');
    expect(script).toContain('function ensureEmptySurface()');
    expect(script).toContain('function removeEmptySurface()');
    expect(script).toContain('surface.setAttribute(\'data-loading-layout\', \'full-card\')');
    expect(script).toContain('.hm-patch-empty-surface{position:fixed;inset:0;min-height:100vh;pointer-events:none}');
    expect(script).not.toContain('.hm-patch-empty-surface{position:fixed;inset:0;z-index:0');
    expect(script).not.toContain('min-height:100vh;background:#fff');
    expect(script).toContain('if (hasAddedContent) removeEmptySurface()');
    expect(script).toContain('ensureEmptySurface();');
  });

  it('adapts the total unit budget to remaining work with bounded speed changes', () => {
    expect(script).toContain('var TARGET_DRAIN_MS = 2800');
    expect(script).toContain('var MIN_UNIT_BUDGET_MS = 320');
    expect(script).toContain('var MIN_REVEAL_DURATION_MS = 760');
    expect(script).toContain('var MAX_UNIT_BUDGET_MS = Math.max(1400');
    expect(script).toContain('function getUnitTiming(remainingUnits, travelDistance)');
    expect(script).toContain('TARGET_DRAIN_MS / Math.max(1, remainingUnits)');
    expect(script).toContain('previousUnitBudget * .7');
    expect(script).toContain('previousUnitBudget * 1.5');
    expect(script).toContain('getUnitTiming(queue.length + 1, travelDistance)');
    expect(script).toContain('duration: timing.travelDuration');
    expect(script).toContain('revealDuration: Math.max(MIN_REVEAL_DURATION_MS');
    expect(script).toContain('sleep(timing.revealDuration)');
    expect(script).toContain('previousUnitBudget = null');
  });

  it('runs an outline dash around each reveal unit once and keeps the brush centered while it reveals', () => {
    expect(script).toContain('stroke-dasharray:var(--hm-patch-outline-dash,80px)');
    expect(script).toContain('stroke:#345dff;stroke-width:1');
    expect(script).toContain('stroke:#12d6b5;stroke-width:1.75');
    expect(script).toContain('animation:hmPatchOutlineDraw var(--hm-patch-outline-ms,.6s)');
    expect(script).toContain('animation:hmPatchOutlineRunner var(--hm-patch-outline-ms,.6s)');
    expect(script).toContain('Math.round(timing.revealDuration * .78) + \'ms\'');
    expect(script).toContain('document.createElementNS(\'http://www.w3.org/2000/svg\', \'rect\')');
    expect(script).toContain('runner.setAttribute(\'class\', \'hm-patch-loader-runner\')');
    expect(script).toContain('loader.setAttribute(\'class\', PATCH_LOADER_CLASS)');
    expect(script).toContain('loader.style.setProperty(\'--hm-patch-outline-perimeter\'');
    expect(script).toContain('outline.getTotalLength()');
    expect(script).toContain('outline.addEventListener(\'animationend\'');
    expect(script).toContain('loaderHandle.finished');
    expect(script).toContain('var inset = 2');
    expect(script).toContain('Math.min(radiusValue, outlineWidth / 2, outlineHeight / 2)');
    expect(script).toContain('shape.setAttribute(\'ry\', String(outlineRadius))');
    expect(script).toContain('function followBrushToTarget(element, brushCursor, duration)');
    expect(script).toContain('var liveRect = element.getBoundingClientRect()');
    expect(script).toContain('followBrushToTarget(element, brushCursor, timing.revealDuration)');
    expect(script).toContain('var loaderCompletion = Promise.race([');
    expect(script).toContain('sleep(timing.revealDuration + 160)');
    expect(script).toContain('var point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }');
    expect(script).toContain('travelAnimation.cancel()');
    expect(script).not.toContain('hmPatchSweep');
  });

  it('waits briefly before entering idle and cancels stale idle work', () => {
    expect(script).toContain('var IDLE_GRACE_MS = 250');
    expect(script).toContain('function scheduleIdleBrush(element)');
    expect(script).toContain('window.clearTimeout(idleTimer)');
    expect(script).toContain('generation !== idleGeneration || running || queue.length');
    expect(script).toContain('scheduleIdleBrush(getIdleBrushSurface())');
  });

  it('embeds a self-contained brush path without compiler helper dependencies', () => {
    expect(script).toContain('{ x: from.x, y: from.y }');
    expect(script).toContain('{ x: to.x, y: to.y }');
    expect(script).not.toContain('{ ...from }');
    expect(script).not.toContain('{ ...to }');
    expect(script).not.toContain('_extends');
  });

  it('uses a bounded seeded wandering path and organic brush pressure while idle', () => {
    expect(script).toContain('startIdleBrush');
    expect(script).toContain('stopIdleBrush');
    expect(script).toContain('seededIdleRandom');
    expect(script).toContain('createIdleBrushPath');
    expect(script).toContain('idleCycle');
    expect(script).toContain('idleInsetX');
    expect(script).toContain('idleInsetY');
    expect(script).toContain('BRUSH_SAFE_RADIUS');
    expect(script).toContain('idleWorkspace');
    expect(script).toContain('workspace.style.overflow = \'hidden\'');
    expect(script).toContain('workspace.appendChild(brushCursor)');
    expect(script).toContain('document.body.appendChild(cursor)');
    expect(script).toContain('x - rect.left - 48');
    expect(script).toContain('left:-9px');
    expect(script).not.toContain('right:-9px');
    expect(script).toContain('style.setProperty(\'--hm-idle-brush-scale\'');
    expect(script).toContain('brushCursor.classList.add(\'is-idle\')');
    expect(script).toContain('cursor.classList.remove(\'is-idle\')');
    expect(script).toContain('hmPatchBrushPressure');
    expect(script).toContain('hmPatchBrushHighlight');
    expect(script).toContain('question.className = \'hm-patch-brush-question\'');
    expect(script).toContain('question.textContent = \'?\'');
    expect(script).toContain('top:16px;left:78px');
    expect(script).toContain('.hm-patch-brush-cursor.is-idle .hm-patch-brush-question');
    expect(script).toContain('@keyframes hmPatchBrushQuestion');
    expect(script).toContain('0%,100%{opacity:.82');
    expect(script).not.toContain('82%,100%{opacity:0');
    expect(script).toContain('left:calc(50% + 9px)');
    expect(script).toContain('transform-origin:-9px 5px');
    expect(script).not.toContain('scale(1.06,.82)');
    expect(script).toContain('scale(calc(var(--hm-idle-brush-scale,1) * 1.015),calc(var(--hm-idle-brush-scale,1) * .97))');
    expect(script).not.toContain('direction: \'alternate\'');
    expect(script).not.toContain('lastTarget');
  });

  it('continues each idle cycle from the brush current visible point', () => {
    expect(script).toContain('captureCurrentBrushPoint');
    expect(script).toContain('createIdleBrushPath(element, rect, lastPoint)');
    expect(script).toContain('cursorPointTransform(lastPoint.x, lastPoint.y, 0)');
    expect(script).toContain('transform: cursorPointTransform(travelPoint.x, travelPoint.y, rotation)');
    expect(script).not.toContain('lastPoint = points[points.length - 1] || lastPoint');
  });

  it('hands the visible brush position across the initial document replacement', () => {
    expect(script).toContain('var lastPoint = window.__HM_HTML_STREAM_BRUSH_HANDOFF__ || null');
    expect(script).toContain('function captureHandoff()');
    expect(script).toContain('captureHandoff: captureHandoff');
  });

  it('starts the brush during prefill and resumes across the visible page between chunks', () => {
    expect(script).toContain('function getIdleBrushSurface()');
    expect(script).toContain('[data-loading-layout="full-card"]');
    expect(script).toContain('function getVisibleIdleRect(element)');
    expect(script).toContain('scheduleIdleBrush(getIdleBrushSurface())');
    expect(script).not.toContain('startIdleBrush(lastTarget)');
    expect(script).toContain('nextPaint().then(function ()');
  });

  it('disposes an older runtime before installing a new brush instance', () => {
    expect(script).toContain('function dispose()');
    expect(script).toContain('var previousRuntime = window.__HM_HTML_STREAM_BRUSH__');
    expect(script).toContain('previousRuntime.dispose()');
    expect(script).toContain('dispose: dispose');
    expect(script).toContain('cursor.remove()');
  });

  it('keeps the reversed brush tip lifted and tracks the live target rect with the loader', () => {
    expect(script).toContain('rotate(12deg)');
    expect(script).not.toContain('transform:translate(-22px,-5px) rotate(-12deg)');
    expect(script).toContain('syncLoaderToTarget');
    expect(script).toContain('loaderFrame = window.requestAnimationFrame(syncLoaderToTarget)');
    expect(script).toContain('window.cancelAnimationFrame(loaderFrame)');
    expect(script).toContain('loaderHandle.remove()');
    expect(script).toContain('element.classList.remove(PATCH_REVEALING_CLASS)');
  });

  it('keeps the loading surface transparent without weakening content reveals', () => {
    expect(script).toContain('clip-path:inset(0 100% 0 0 round 12px)');
    expect(script).toContain('filter:blur(7px)');
    expect(script).not.toContain('transform:translateY(10px) scale(.992)');
  });

  it('reports and disposes the full stream runtime lifecycle', () => {
    expect(script).toContain('phase = \'parsing\'');
    expect(script).toContain('emitStatus(\'draining\')');
    expect(script).toContain('emitStatus(\'complete\')');
    expect(script).toContain('emitStatus(\'finalizing\')');
    expect(script).toContain('observer.disconnect()');
    expect(script).toContain('emitStatus(\'disposed\')');
    expect(script).toContain('emitStatus(\'error\', error)');
  });

  it('does not parse, reconcile, or manage streamed HTML and Tailwind assets', () => {
    expect(script).not.toContain('DOMParser');
    expect(script).not.toContain('syncAppendOnlyNode');
    expect(script).not.toContain('syncStreamHeadAssets');
    expect(script).not.toContain('TAILWIND_CONFIG_SCRIPT_ID');
  });

  it('does not include the retired mode-based patch protocol', () => {
    expect(script).not.toContain('event.mode');
    expect(script).not.toContain('function writeText');
    expect(script).not.toContain('isRawTextPatchTarget');
  });

  it('writes source chunks through the native document parser without reordering head assets', () => {
    const createWriter = (htmlStreamRuntime as unknown as Record<string, unknown>).createHtmlStreamDocumentWriter;

    expect(createWriter).toBeTypeOf('function');
    if (typeof createWriter !== 'function') {
      return;
    }

    const writes: string[] = [];
    let opened = 0;
    let closed = 0;
    let committed = 0;
    let captured = 0;
    const document = {
      close: () => {
        closed += 1;
      },
      open: () => {
        opened += 1;
      },
      defaultView: {
        __HM_HTML_STREAM_BRUSH__: {
          captureHandoff: () => {
            captured += 1;

            return { x: 320, y: 180 };
          },
          commitChunk: () => {
            committed += 1;
          },
        },
      },
      querySelectorAll: () => [
        {
          matches: (selector: string) => selector === 'base[data-artis-html-preview-base]',
          outerHTML: '<base data-artis-html-preview-base href="https://host.example/">',
        },
        {
          matches: (selector: string) => selector === 'style[data-artis-html-viewport]',
          outerHTML: '<style data-artis-html-viewport>html,body{height:100%}</style>',
        },
        {
          matches: (selector: string) => selector === 'script[data-artis-card-html-auto-height]',
          outerHTML: '<script data-artis-card-html-auto-height>measure()</script>',
        },
      ],
      write: (html: string) => {
        writes.push(html);
      },
    };
    const writer = createWriter({
      document,
      runtimeScript: '<script data-hm-stream-runtime>observe()</script>',
    }) as { complete: () => void; push: (chunk: string) => void };
    const firstChunk = '<!doctype html><html><head><base href="/source/"><title>Source title</title><script src="tailwind.js"></script><script id="tailwind-config">config()</script><style>.app{}</style></head><body>';

    writer.push(firstChunk);
    writer.push('<main class="app">Hello</main>');
    writer.complete();

    expect(opened).toBe(1);
    expect(closed).toBe(1);
    expect(committed).toBe(2);
    expect(captured).toBe(1);
    expect(writes).toHaveLength(2);
    expect(writes[0]).toContain('<title>Source title</title>');
    expect(writes[0]).toContain('<base href="/source/">');
    expect(writes[0]).not.toContain('https://host.example/');
    expect(writes[0].indexOf('tailwind.js')).toBeLessThan(writes[0].indexOf('tailwind-config'));
    expect(writes[0].indexOf('tailwind-config')).toBeLessThan(writes[0].indexOf('<style>.app{}'));
    expect(writes[0]).toContain('<body><script data-hm-stream-runtime>window.__HM_HTML_STREAM_BRUSH_HANDOFF__={"x":320,"y":180};</script><script data-hm-stream-runtime>observe()</script>');
    expect(writes[0]).toContain('data-artis-card-html-auto-height');
    expect(writes[1]).toBe('<main class="app">Hello</main>');
  });
});
