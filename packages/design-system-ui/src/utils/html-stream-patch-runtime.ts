import { HTML_PROTOTYPE_PATCH_READY_EVENT } from './html-preview-runtime';
import {
  collectPreservedHtmlRuntimeArtifacts,
  preservedHtmlRuntimeArtifactSelector,
} from './html-runtime-manifest';
import {
  HTML_VIEWPORT_FREEZE_ATTRIBUTE,
  buildHtmlViewportFreezeRuntimeSource,
} from './html-viewport-freeze';

function safeJsonForInlineScript (value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtmlAttribute (value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** The interface for writing sequential content to the preview document. */
export type HtmlStreamDocumentWriter = {
  complete: () => void;
  push: (chunk: string) => void;
}

export type BrushTravelPoint = {
  x: number;
  y: number;
}

export function createBrushTravelPath (
  from: BrushTravelPoint,
  to: BrushTravelPoint,
  viewport: { width: number; height: number },
): BrushTravelPoint[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.max(1, Math.hypot(dx, dy));
  const normalX = -dy / distance;
  const normalY = dx / distance;
  const amplitude = Math.max(24, Math.min(72, distance * 0.18));
  const margin = 20;
  const clampX = (value: number) => Math.max(margin, Math.min(Math.max(margin, viewport.width - margin), value));
  const clampY = (value: number) => Math.max(margin, Math.min(Math.max(margin, viewport.height - margin), value));
  const intermediatePoint = (progress: number, direction: number): BrushTravelPoint => ({
    x: clampX(from.x + dx * progress + normalX * amplitude * direction),
    y: clampY(from.y + dy * progress + normalY * amplitude * direction),
  });

  return [
    { ...from },
    intermediatePoint(0.3, 1),
    intermediatePoint(0.68, -1),
    { ...to },
  ];
}

function insertBeforeClosingTag (html: string, tagName: 'head', insertion: string): string {
  if (!insertion) {
    return html;
  }
  const pattern = new RegExp(`</${tagName}>`, 'i');

  return pattern.test(html) ? html.replace(pattern, `${insertion}</${tagName}>`) : html;
}

function insertAfterOpeningBody (html: string, insertion: string): string | undefined {
  const bodyPattern = /<body\b[^>]*>/i;

  if (!bodyPattern.test(html)) {
    return undefined;
  }

  return html.replace(bodyPattern, match => `${match}${insertion}`);
}

/** @hidden */
export function createHtmlStreamDocumentWriter ({
  document,
  runtimeScript,
}: {
  document: Document;
  runtimeScript: string;
}): HtmlStreamDocumentWriter {
  const initialArtifacts = Array.from(document.querySelectorAll(
    preservedHtmlRuntimeArtifactSelector(),
  ));
  let pending = '';
  let started = false;
  let completed = false;

  const start = () => {
    if (started) {
      return true;
    }
    const handoff = document.defaultView?.__HM_HTML_STREAM_BRUSH__?.captureHandoff?.();
    const handoffScript = handoff
      ? `<script data-hm-stream-runtime>window.__HM_HTML_STREAM_BRUSH_HANDOFF__=${safeJsonForInlineScript(handoff)};</script>`
      : '';
    const artifacts = collectPreservedHtmlRuntimeArtifacts(initialArtifacts, {
      sourceHtml: pending,
    });
    const withHeadArtifacts = insertBeforeClosingTag(pending, 'head', artifacts.head);
    const initialHtml = insertAfterOpeningBody(withHeadArtifacts, `${handoffScript}${runtimeScript}${artifacts.body}`);

    if (initialHtml === undefined) {
      return false;
    }
    document.open();

    document.write(initialHtml);
    document.defaultView?.__HM_HTML_STREAM_BRUSH__?.commitChunk?.();
    pending = '';
    started = true;

    return true;
  };

  return {
    complete: () => {
      if (completed) {
        return;
      }
      if (!started && !start()) {
        throw new Error('HTML stream completed before a body element was received');
      }
      document.close();
      document.defaultView?.__HM_HTML_STREAM_BRUSH__?.complete?.();
      completed = true;
    },
    push: chunk => {
      if (completed) {
        throw new Error('HTML stream is already complete');
      }
      if (!chunk) {
        return;
      }
      if (!started) {
        pending += chunk;
        start();

        return;
      }

      document.write(chunk);
      document.defaultView?.__HM_HTML_STREAM_BRUSH__?.commitChunk?.();
    },
  };
}

/** @hidden */
export function buildHtmlPrototypePatchRuntimeSource (): string {
  return `
(function () {
  var RUNTIME_CONFIG = window.__HM_HTML_STREAM_CONFIG__ || {};
  var EVENT_NAME = RUNTIME_CONFIG.eventName;
  var MESSAGE_SOURCE = RUNTIME_CONFIG.messageSource;
  var READY_EVENT_NAME = RUNTIME_CONFIG.readyEventName;
  var RUNTIME_ID = window.__ARTIS_CARD_HTML_RUNTIME_ID__;
  var MAX_UNIT_BUDGET_MS = Math.max(1400, Math.min(1800, (Number(RUNTIME_CONFIG.minRevealMs) || 700) * 2.4));
  var PATCH_LOADER_CLASS = 'hm-patch-loader';
  var PATCH_BRUSH_CURSOR_CLASS = 'hm-patch-brush-cursor';
  var PATCH_EMPTY_SURFACE_CLASS = 'hm-patch-empty-surface';
  var PATCH_PENDING_REVEAL_CLASS = 'hm-patch-pending-reveal';
  var PATCH_REVEALING_CLASS = 'hm-patch-revealing';
  var BRUSH_SAFE_RADIUS = 34;
  var MAX_REVEAL_UNITS = 16;
  var IDLE_GRACE_MS = 250;
  var TARGET_DRAIN_MS = 2800;
  var MIN_UNIT_BUDGET_MS = 320;
  var MIN_REVEAL_DURATION_MS = 760;
  var MUTATION_SETTLE_MS = 60;
  var VIEWPORT_FREEZE_ATTRIBUTE = RUNTIME_CONFIG.viewportFreezeAttribute;
  var LOGICAL_VIEWPORT = RUNTIME_CONFIG.logicalViewport;
  var VIEWPORT_HEIGHT_BASIS = LOGICAL_VIEWPORT.height;
  var VIEWPORT_WIDTH_BASIS = LOGICAL_VIEWPORT.width;
  function createBrushTravelPath(from, to, viewport) {
    var dx = to.x - from.x;
    var dy = to.y - from.y;
    var distance = Math.max(1, Math.hypot(dx, dy));
    var normalX = -dy / distance;
    var normalY = dx / distance;
    var amplitude = Math.max(24, Math.min(72, distance * .18));
    var margin = 20;
    var clampX = function (value) {
      return Math.max(margin, Math.min(Math.max(margin, viewport.width - margin), value));
    };
    var clampY = function (value) {
      return Math.max(margin, Math.min(Math.max(margin, viewport.height - margin), value));
    };
    var intermediatePoint = function (progress, direction) {
      return {
        x: clampX(from.x + dx * progress + normalX * amplitude * direction),
        y: clampY(from.y + dy * progress + normalY * amplitude * direction)
      };
    };
    return [
      { x: from.x, y: from.y },
      intermediatePoint(.3, 1),
      intermediatePoint(.68, -1),
      { x: to.x, y: to.y }
    ];
  }
  var queue = [];
  var queued = typeof WeakSet === 'function' ? new WeakSet() : null;
  var running = false;
  var drainPromise = null;
  var cursor = null;
  var lastPoint = window.__HM_HTML_STREAM_BRUSH_HANDOFF__ || null;
  try { delete window.__HM_HTML_STREAM_BRUSH_HANDOFF__; } catch (error) { window.__HM_HTML_STREAM_BRUSH_HANDOFF__ = null; }
  var idleAnimation = null;
  var idleWorkspace = null;
  var idleCycle = 0;
  var idleGeneration = 0;
  var idleTimer = 0;
  var previousUnitBudget = null;
  var observer = null;
  var pendingMutations = [];
  var mutationTimer = 0;
  var phase = 'parsing';

  function emitStatus(nextPhase, error) {
    phase = nextPhase;
    try {
      window.parent.postMessage({
        payload: { error: error ? String(error.message || error) : undefined, phase: phase, runtimeId: RUNTIME_ID },
        source: 'artis-card-html-stream-runtime',
        type: 'huamei:html-stream-runtime-status'
      }, '*');
    } catch (postError) {}
  }

  function installStyle() {
    if (document.getElementById('hm-html-stream-brush-style')) return;
    var style = document.createElement('style');
    style.id = 'hm-html-stream-brush-style';
    style.setAttribute('data-hm-stream-runtime', 'true');
    style.textContent = [
      '.hm-patch-empty-surface{position:fixed;inset:0;min-height:100vh;pointer-events:none}',
      '.hm-patch-pending-reveal{opacity:0!important;filter:blur(7px);clip-path:inset(0 100% 0 0 round 12px)}',
      '.hm-patch-revealing{animation:hmPatchContentReveal var(--hm-patch-reveal-ms,.62s) cubic-bezier(.18,.84,.22,1) both}',
      '.hm-patch-loader{position:fixed;z-index:2147483000;overflow:visible;pointer-events:none}',
      '.hm-patch-loader-outline,.hm-patch-loader-runner{fill:none;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}',
      '.hm-patch-loader-outline{stroke:#345dff;stroke-width:1;filter:drop-shadow(0 0 3px rgba(52,93,255,.24));stroke-dasharray:var(--hm-patch-outline-perimeter,400px) var(--hm-patch-outline-perimeter,400px);animation:hmPatchOutlineDraw var(--hm-patch-outline-ms,.6s) cubic-bezier(.2,.72,.24,1) 1 both}',
      '.hm-patch-loader-runner{stroke:#12d6b5;stroke-width:1.75;filter:drop-shadow(0 0 5px rgba(18,214,181,.42));stroke-dasharray:var(--hm-patch-outline-dash,80px) var(--hm-patch-outline-gap,320px);animation:hmPatchOutlineRunner var(--hm-patch-outline-ms,.6s) cubic-bezier(.2,.72,.24,1) 1 both}',
      '.hm-patch-brush-cursor{position:fixed;top:0;left:0;z-index:2147483001;width:96px;height:72px;opacity:0;pointer-events:none;transform:translate3d(-9999px,-9999px,0);transition:opacity .16s ease}',
      '.hm-patch-brush-cursor.is-visible{opacity:1}',
      '.hm-patch-brush-cursor.is-idle{position:absolute}',
      '.hm-patch-brush-question{position:absolute;top:16px;left:78px;color:#345dff;font:800 17px/1 ui-rounded,"SF Pro Rounded",sans-serif;opacity:0;transform:translateY(7px) rotate(-12deg) scale(.42);transform-origin:50% 100%;filter:drop-shadow(0 2px 3px rgba(52,93,255,.18));transition:opacity .12s ease,transform .16s cubic-bezier(.2,.85,.3,1.25)}',
      '.hm-patch-brush-cursor.is-idle .hm-patch-brush-question{opacity:.82;animation:hmPatchBrushQuestion 2.15s cubic-bezier(.45,.05,.25,1) infinite}',
      '.hm-patch-brush{position:absolute;top:50%;left:calc(50% + 9px);width:44px;height:10px;border-radius:5px 999px 999px 5px;background:linear-gradient(90deg,#f8fbff 0 22%,#12d6b5 23% 47%,#345dff 48% 85%,#121826 86% 100%);box-shadow:0 4px 9px rgba(18,24,38,.18);transform:translateY(-5px) rotate(12deg);transform-origin:-9px 5px}',
      '.hm-patch-brush-cursor.is-idle .hm-patch-brush{background-size:130% 100%;animation:hmPatchBrushPressure 1.15s ease-in-out infinite,hmPatchBrushHighlight 3.2s linear infinite}',
      '.hm-patch-brush::before{position:absolute;top:1px;left:-9px;width:13px;height:8px;clip-path:polygon(100% 0,0 50%,100% 100%);content:"";background:#121826}',
      '@keyframes hmPatchContentReveal{0%{opacity:0;filter:blur(8px);clip-path:inset(0 100% 0 0 round 12px)}100%{opacity:1;filter:blur(0);clip-path:inset(0)}}',
      '@keyframes hmPatchOutlineDraw{0%{opacity:0;stroke-dashoffset:var(--hm-patch-outline-perimeter,400px)}10%{opacity:.86}78%{opacity:.86;stroke-dashoffset:0}92%{opacity:.72;stroke-dashoffset:0}100%{opacity:0;stroke-dashoffset:0}}',
      '@keyframes hmPatchOutlineRunner{0%{opacity:0;stroke-dashoffset:var(--hm-patch-outline-perimeter,400px)}10%{opacity:.9}78%{opacity:.82;stroke-dashoffset:0}92%{opacity:.28;stroke-dashoffset:0}100%{opacity:0;stroke-dashoffset:0}}',
      '@keyframes hmPatchBrushQuestion{0%,100%{opacity:.82;transform:translateY(0) rotate(-5deg) scale(1)}18%{opacity:.92;transform:translateY(-2px) rotate(8deg) scale(1.06)}36%{transform:translateY(0) rotate(-7deg) scale(.97)}54%{transform:translateY(-1px) rotate(5deg) scale(1.02)}72%{transform:translateY(0) rotate(-3deg) scale(1)}86%{transform:translateY(-1px) rotate(2deg) scale(1.01)}}',
      '@keyframes hmPatchBrushPressure{0%,100%{transform:translateY(-5px) rotate(12deg) scale(var(--hm-idle-brush-scale,1),calc(var(--hm-idle-brush-scale,1) * .99));box-shadow:0 4px 8px rgba(18,24,38,.15)}42%{transform:translateY(-4.8px) rotate(10deg) scale(calc(var(--hm-idle-brush-scale,1) * 1.015),calc(var(--hm-idle-brush-scale,1) * .97));box-shadow:0 3px 7px rgba(18,24,38,.18)}72%{transform:translateY(-5.2px) rotate(13deg) scale(calc(var(--hm-idle-brush-scale,1) * .99),calc(var(--hm-idle-brush-scale,1) * 1.01));box-shadow:0 4px 9px rgba(18,24,38,.14)}}',
      '@keyframes hmPatchBrushHighlight{0%{background-position:0 50%}100%{background-position:130% 50%}}'
    ].join('');
    document.head.appendChild(style);
  }

  function sleep(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  function nextPaint() {
    return new Promise(function (resolve) {
      window.requestAnimationFrame(function () { window.requestAnimationFrame(resolve); });
    });
  }

  function isRuntimeElement(element) {
    return !element || !element.tagName ||
      element.hasAttribute('data-hm-stream-runtime') ||
      element.hasAttribute('data-artis-card-html-auto-height') ||
      element.hasAttribute('data-artis-card-html-anchor-navigation-guard') ||
      element.tagName === 'SCRIPT' || element.tagName === 'STYLE' ||
      element.tagName === 'LINK' || element.tagName === 'META' || element.tagName === 'TITLE';
  }

  function hasRenderableBodyContent() {
    return Array.from(document.body.children || []).some(function (element) {
      return !isRuntimeElement(element);
    });
  }

  function ensureEmptySurface() {
    if (hasRenderableBodyContent() || document.querySelector('.' + PATCH_EMPTY_SURFACE_CLASS)) return;
    var surface = document.createElement('div');
    surface.className = PATCH_EMPTY_SURFACE_CLASS;
    surface.setAttribute('data-hm-stream-runtime', 'true');
    surface.setAttribute('data-loading-layout', 'full-card');
    surface.setAttribute('aria-hidden', 'true');
    document.body.appendChild(surface);
  }

  function removeEmptySurface() {
    var surface = document.querySelector('.' + PATCH_EMPTY_SURFACE_CLASS);
    if (surface) surface.remove();
  }

${buildHtmlViewportFreezeRuntimeSource()}

  function collectMutationRevealUnits(mutations) {
    var addedInBatch = typeof WeakSet === 'function' ? new WeakSet() : null;
    var added = [];
    mutations.forEach(function (mutation) {
      Array.from(mutation.addedNodes || []).forEach(function (node) {
        var element = node && node.nodeType === 1 ? node : null;
        if (element === document.body || element === document.documentElement) return;
        if (element && element.tagName === 'STYLE') {
          syncViewportStyleClone(element);
          return;
        }
        if (!element || isRuntimeElement(element)) return;
        added.push(element);
        if (addedInBatch) {
          addedInBatch.add(element);
          Array.from(element.querySelectorAll('*')).forEach(function (descendant) { addedInBatch.add(descendant); });
        }
      });
    });
    var boundaries = added.filter(function (element, index) {
      return added.indexOf(element) === index && (!addedInBatch || !addedInBatch.has(element.parentElement));
    });
    function revealUnitsForBoundary(element, depth) {
      freezeViewportHeightUnits(element);
      var tagName = element.tagName;
      var canSplit = tagName === 'MAIN' || tagName === 'SECTION' || tagName === 'ARTICLE' ||
        tagName === 'DIV';
      if (!canSplit) return [element];
      var children = Array.from(element.children || []).filter(function (child) {
        return !isRuntimeElement(child);
      });
      if (!children.length) return (element.textContent || '').trim() ? [element] : [];
      if (children.length === 1 && depth < 4) return revealUnitsForBoundary(children[0], depth + 1);
      var repeatedSiblingUnits = children.length >= 3 && children.every(function (child) {
        return child.tagName === children[0].tagName;
      });
      if (repeatedSiblingUnits && children.length <= MAX_REVEAL_UNITS) return children;
      if (children.length > 1 && depth < 4) {
        var expanded = children.flatMap(function (child) {
          return revealUnitsForBoundary(child, depth + 1);
        });
        if (expanded.length <= MAX_REVEAL_UNITS) return expanded;
      }
      if (children.length > 1 && children.length <= MAX_REVEAL_UNITS) return children;
      return [element];
    }
    return boundaries.flatMap(function (element) {
      return revealUnitsForBoundary(element, 0);
    });
  }

  function flushMutationRevealUnits() {
    if (mutationTimer) window.clearTimeout(mutationTimer);
    mutationTimer = 0;
    if (observer) pendingMutations = pendingMutations.concat(Array.from(observer.takeRecords()));
    if (!pendingMutations.length) return;
    var mutations = pendingMutations;
    pendingMutations = [];
    collectMutationRevealUnits(mutations).forEach(enqueue);
  }

  function scheduleMutationRevealUnits(mutations) {
    pendingMutations = pendingMutations.concat(mutations);
    if (mutationTimer) window.clearTimeout(mutationTimer);
    mutationTimer = window.setTimeout(flushMutationRevealUnits, MUTATION_SETTLE_MS);
  }

  function commitChunk() {
    flushMutationRevealUnits();
  }

  function markPending(element) {
    if (!element || !element.classList || isRuntimeElement(element)) return;
    if (!element.classList.contains(PATCH_REVEALING_CLASS)) {
      element.classList.add(PATCH_PENDING_REVEAL_CLASS);
    }
  }

  function enqueue(element) {
    if (phase === 'disposed' || phase === 'error') return;
    if (!element || !element.isConnected || isRuntimeElement(element)) return;
    if (queued && queued.has(element)) return;
    if (queue.some(function (candidate) { return candidate === element || candidate.contains(element); })) return;
    if (queued && Array.from(element.querySelectorAll('*')).some(function (descendant) { return queued.has(descendant); })) return;
    stopIdleBrush();
    markPending(element);
    if (queued) queued.add(element);
    queue.push(element);
    drain();
  }

  function ensureCursor() {
    if (cursor && cursor.isConnected) return cursor;
    cursor = document.createElement('div');
    cursor.className = PATCH_BRUSH_CURSOR_CLASS;
    cursor.setAttribute('data-hm-stream-runtime', 'true');
    cursor.setAttribute('aria-hidden', 'true');
    var brush = document.createElement('div');
    brush.className = 'hm-patch-brush';
    cursor.appendChild(brush);
    var question = document.createElement('span');
    question.className = 'hm-patch-brush-question';
    question.textContent = '?';
    cursor.appendChild(question);
    document.body.appendChild(cursor);
    return cursor;
  }

  function loaderFor(element) {
    var loader = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    loader.setAttribute('class', PATCH_LOADER_CLASS);
    loader.setAttribute('data-hm-stream-runtime', 'true');
    loader.setAttribute('aria-hidden', 'true');
    loader.setAttribute('preserveAspectRatio', 'none');
    var outline = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    outline.setAttribute('class', 'hm-patch-loader-outline');
    loader.appendChild(outline);
    var runner = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    runner.setAttribute('class', 'hm-patch-loader-runner');
    loader.appendChild(runner);
    document.body.appendChild(loader);
    var resolveFinished = null;
    var finished = new Promise(function (resolve) { resolveFinished = resolve; });
    outline.addEventListener('animationend', function () { resolveFinished(); }, { once: true });
    var loaderFrame = 0;
    function syncLoaderToTarget() {
      if (!element.isConnected) return;
      var liveRect = element.getBoundingClientRect();
      loader.style.left = liveRect.left + 'px';
      loader.style.top = liveRect.top + 'px';
      loader.style.width = liveRect.width + 'px';
      loader.style.height = liveRect.height + 'px';
      loader.setAttribute('viewBox', '0 0 ' + Math.max(1, liveRect.width) + ' ' + Math.max(1, liveRect.height));
      var inset = 2;
      var outlineWidth = Math.max(0, liveRect.width - inset * 2);
      var outlineHeight = Math.max(0, liveRect.height - inset * 2);
      var computedRadius = window.getComputedStyle(element).borderTopLeftRadius || '0';
      var radiusValue = Number.parseFloat(computedRadius) || 0;
      if (computedRadius.indexOf('%') !== -1) radiusValue = Math.min(outlineWidth, outlineHeight) * radiusValue / 100;
      var outlineRadius = Math.max(0, Math.min(radiusValue, outlineWidth / 2, outlineHeight / 2));
      [outline, runner].forEach(function (shape) {
        shape.setAttribute('x', String(inset));
        shape.setAttribute('y', String(inset));
        shape.setAttribute('width', String(outlineWidth));
        shape.setAttribute('height', String(outlineHeight));
        shape.setAttribute('rx', String(outlineRadius));
        shape.setAttribute('ry', String(outlineRadius));
      });
      var perimeter = Math.max(1, outline.getTotalLength());
      var dashLength = Math.max(56, Math.min(160, perimeter * .16));
      loader.style.setProperty('--hm-patch-outline-perimeter', perimeter + 'px');
      loader.style.setProperty('--hm-patch-outline-dash', dashLength + 'px');
      loader.style.setProperty('--hm-patch-outline-gap', Math.max(1, perimeter - dashLength) + 'px');
      loaderFrame = window.requestAnimationFrame(syncLoaderToTarget);
    }
    syncLoaderToTarget();
    return {
      element: loader,
      finished: finished,
      remove: function () {
        window.cancelAnimationFrame(loaderFrame);
        loader.remove();
      }
    };
  }

  function cursorPointTransform(x, y, rotation) {
    return 'translate3d(' + (x - 48) + 'px,' + (y - 36) + 'px,0) rotate(' + rotation + 'deg)';
  }

  function stopIdleBrush() {
    idleGeneration += 1;
    if (idleTimer) window.clearTimeout(idleTimer);
    idleTimer = 0;
    captureCurrentBrushPoint();
    if (idleAnimation) idleAnimation.cancel();
    idleAnimation = null;
    if (cursor) {
      cursor.classList.remove('is-idle');
      if (idleWorkspace && cursor.parentNode === idleWorkspace) {
        document.body.appendChild(cursor);
        if (lastPoint) cursor.style.transform = cursorPointTransform(lastPoint.x, lastPoint.y, 0);
      }
    }
    if (idleWorkspace) idleWorkspace.remove();
    idleWorkspace = null;
  }

  function scheduleIdleBrush(element) {
    if (idleTimer) window.clearTimeout(idleTimer);
    var generation = idleGeneration;
    idleTimer = window.setTimeout(function () {
      idleTimer = 0;
      if (generation !== idleGeneration || running || queue.length) return;
      startIdleBrush(element);
    }, IDLE_GRACE_MS);
  }

  function getUnitTiming(remainingUnits, travelDistance) {
    var desiredBudget = Math.max(MIN_UNIT_BUDGET_MS, Math.min(MAX_UNIT_BUDGET_MS, TARGET_DRAIN_MS / Math.max(1, remainingUnits)));
    var unitBudget = previousUnitBudget === null
      ? desiredBudget
      : Math.max(previousUnitBudget * .7, Math.min(previousUnitBudget * 1.5, desiredBudget));
    previousUnitBudget = unitBudget;
    var distanceFactor = Math.min(1, travelDistance / 500);
    var travelShare = .24 + distanceFactor * .16;
    var travelDuration = Math.round(unitBudget * travelShare);
    return {
      revealDuration: Math.max(MIN_REVEAL_DURATION_MS, Math.round(unitBudget - travelDuration)),
      travelDuration: travelDuration
    };
  }

  function captureCurrentBrushPoint() {
    if (!cursor || !idleWorkspace || cursor.parentNode !== idleWorkspace) return;
    var rect = cursor.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    lastPoint = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    };
  }

  function captureHandoff() {
    captureCurrentBrushPoint();
    if (cursor && cursor.isConnected) {
      var rect = cursor.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        lastPoint = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
    }
    return lastPoint ? { x: lastPoint.x, y: lastPoint.y } : null;
  }

  function seededIdleRandom(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function idleSeedFor(element, rect) {
    var text = (element.id || element.tagName || '') + ':' + Math.round(rect.left) + ':' + Math.round(rect.top) + ':' + idleCycle;
    var seed = 2166136261;
    for (var index = 0; index < text.length; index += 1) {
      seed ^= text.charCodeAt(index);
      seed = Math.imul(seed, 16777619);
    }
    return seed >>> 0;
  }

  function createIdleBrushPath(element, rect, startPoint) {
    var random = seededIdleRandom(idleSeedFor(element, rect));
    var brushScale = Math.min(1, Math.max(.45, Math.min(rect.width, rect.height) / (BRUSH_SAFE_RADIUS * 2)));
    var safeRadius = BRUSH_SAFE_RADIUS * brushScale;
    var idleInsetX = Math.min(Math.max(safeRadius, rect.width * .14), rect.width * .5);
    var idleInsetY = Math.min(Math.max(safeRadius, rect.height * .16), rect.height * .5);
    var idleWidth = Math.max(0, rect.width - idleInsetX * 2);
    var idleHeight = Math.max(0, rect.height - idleInsetY * 2);
    var count = 5 + Math.floor(random() * 3);
    var points = [];
    if (startPoint) {
      points.push({
        x: Math.max(rect.left + idleInsetX, Math.min(rect.left + idleInsetX + idleWidth, startPoint.x)),
        y: Math.max(rect.top + idleInsetY, Math.min(rect.top + idleInsetY + idleHeight, startPoint.y))
      });
    }
    for (var pointIndex = points.length; pointIndex < count; pointIndex += 1) {
      var point = null;
      for (var attempt = 0; attempt < 5; attempt += 1) {
        var candidate = {
          x: rect.left + idleInsetX + idleWidth * random(),
          y: rect.top + idleInsetY + idleHeight * random()
        };
        var previous = points[points.length - 1];
        var distance = previous ? Math.hypot(candidate.x - previous.x, candidate.y - previous.y) : Infinity;
        point = candidate;
        if (distance >= Math.min(48, Math.max(12, (idleWidth + idleHeight) * .14))) break;
      }
      points.push(point);
    }
    return points;
  }

  function followBrushToTarget(element, brushCursor, duration) {
    return new Promise(function (resolve) {
      var startedAt = performance.now();
      function follow(now) {
        if (!element.isConnected) return resolve();
        var liveRect = element.getBoundingClientRect();
        var progress = Math.min(1, (now - startedAt) / Math.max(1, duration));
        var rotation = Math.sin(progress * Math.PI * 2) * 2.5;
        var centerX = liveRect.left + liveRect.width / 2;
        var centerY = liveRect.top + liveRect.height / 2;
        brushCursor.style.transform = cursorPointTransform(centerX, centerY, rotation);
        if (progress < 1) window.requestAnimationFrame(follow);
        else resolve();
      }
      window.requestAnimationFrame(follow);
    });
  }

  function getIdleBrushSurface() {
    return document.querySelector('[data-loading-layout="full-card"]') ||
      document.querySelector('[data-agent-empty-html]') ||
      document.body;
  }

  function getVisibleIdleRect(element) {
    var rect = element.getBoundingClientRect();
    var viewportWidth = window.innerWidth || document.documentElement.clientWidth || VIEWPORT_WIDTH_BASIS;
    var viewportHeight = window.innerHeight || document.documentElement.clientHeight || VIEWPORT_HEIGHT_BASIS;
    var left = Math.max(0, rect.left);
    var top = Math.max(0, rect.top);
    var right = Math.min(viewportWidth, rect.right);
    var bottom = Math.min(viewportHeight, rect.bottom);
    if (right <= left || bottom <= top) {
      return { left: 0, top: 0, right: viewportWidth, bottom: viewportHeight, width: viewportWidth, height: viewportHeight };
    }
    return { left: left, top: top, right: right, bottom: bottom, width: right - left, height: bottom - top };
  }

  function startIdleBrush(element) {
    stopIdleBrush();
    if (!element || !element.isConnected || phase === 'finalizing' || phase === 'disposed' || phase === 'error') return;
    var rect = getVisibleIdleRect(element);
    if (rect.width <= 0 || rect.height <= 0) return;
    var brushCursor = ensureCursor();
    var workspace = document.createElement('div');
    workspace.setAttribute('data-hm-stream-runtime', 'true');
    workspace.style.position = 'fixed';
    workspace.style.left = rect.left + 'px';
    workspace.style.top = rect.top + 'px';
    workspace.style.width = rect.width + 'px';
    workspace.style.height = rect.height + 'px';
    workspace.style.overflow = 'hidden';
    workspace.style.pointerEvents = 'none';
    workspace.style.zIndex = '2147483001';
    workspace.style.borderRadius = window.getComputedStyle(element).borderRadius;
    workspace.appendChild(brushCursor);
    document.body.appendChild(workspace);
    idleWorkspace = workspace;
    brushCursor.classList.add('is-visible');
    brushCursor.classList.add('is-idle');
    var brushScale = Math.min(1, Math.max(.45, Math.min(rect.width, rect.height) / (BRUSH_SAFE_RADIUS * 2)));
    brushCursor.style.setProperty('--hm-idle-brush-scale', String(brushScale));
    idleCycle += 1;
    var generation = idleGeneration;
    var points = createIdleBrushPath(element, rect, lastPoint);
    var idleTransform = function (x, y, rotation) {
      return 'translate3d(' + (x - rect.left - 48) + 'px,' + (y - rect.top - 36) + 'px,0) rotate(' + rotation + 'deg)';
    };
    var frames = points.map(function (point, index) {
      var nextPoint = points[Math.min(index + 1, points.length - 1)] || point;
      var movementAngle = Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x) * 180 / Math.PI;
      var rotation = Math.max(-18, Math.min(18, movementAngle * .18));
      return {
        easing: 'cubic-bezier(.36,.08,.28,1)',
        offset: points.length > 1 ? index / (points.length - 1) : 0,
        transform: idleTransform(point.x, point.y, rotation)
      };
    });
    if (typeof brushCursor.animate === 'function') {
      idleAnimation = brushCursor.animate(frames, {
        duration: Math.max(1600, Math.min(3200, (rect.width + rect.height) * 2.6)),
        fill: 'both',
        iterations: 1
      });
      idleAnimation.finished.then(function () {
        if (generation !== idleGeneration) return;
        idleAnimation = null;
        startIdleBrush(element);
      }).catch(function () {});
    }
  }

  async function reveal(element) {
    if (!element || !element.isConnected) return;
    stopIdleBrush();
    await nextPaint();
    if (!element.isConnected) return;
    var rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      element.classList.remove(PATCH_PENDING_REVEAL_CLASS);
      return;
    }
    var point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    var brushCursor = ensureCursor();
    brushCursor.classList.add('is-visible');
    var from = lastPoint || { x: Math.max(28, point.x - 90), y: Math.max(28, point.y - 70) };
    var travelPoints = createBrushTravelPath(from, point, {
      width: window.innerWidth || document.documentElement.clientWidth || VIEWPORT_WIDTH_BASIS,
      height: window.innerHeight || document.documentElement.clientHeight || VIEWPORT_HEIGHT_BASIS
    });
    var frames = travelPoints.map(function (travelPoint, index) {
      var nextPoint = travelPoints[Math.min(index + 1, travelPoints.length - 1)] || travelPoint;
      var movementAngle = Math.atan2(nextPoint.y - travelPoint.y, nextPoint.x - travelPoint.x) * 180 / Math.PI;
      var rotation = Math.max(-22, Math.min(22, movementAngle * .12));
      return {
        easing: 'cubic-bezier(.36,.08,.28,1)',
        offset: travelPoints.length > 1 ? index / (travelPoints.length - 1) : 0,
        transform: cursorPointTransform(travelPoint.x, travelPoint.y, rotation)
      };
    });
    var travelDistance = Math.hypot(point.x - from.x, point.y - from.y);
    var timing = getUnitTiming(queue.length + 1, travelDistance);
    if (typeof brushCursor.animate === 'function') {
      var travelAnimation = brushCursor.animate(frames, { duration: timing.travelDuration, fill: 'forwards' });
      await travelAnimation.finished.catch(function () {});
      travelAnimation.cancel();
      brushCursor.style.transform = frames[frames.length - 1].transform;
    } else {
      brushCursor.style.transform = frames[frames.length - 1].transform;
    }
    var loaderHandle = loaderFor(element);
    loaderHandle.element.style.setProperty('--hm-patch-outline-ms', Math.round(timing.revealDuration * .78) + 'ms');
    element.style.setProperty('--hm-patch-reveal-ms', timing.revealDuration + 'ms');
    element.classList.add(PATCH_REVEALING_CLASS);
    element.classList.remove(PATCH_PENDING_REVEAL_CLASS);
    var loaderCompletion = Promise.race([
      loaderHandle.finished,
      sleep(timing.revealDuration + 160)
    ]);
    await Promise.all([
      sleep(timing.revealDuration),
      followBrushToTarget(element, brushCursor, timing.revealDuration),
      loaderCompletion
    ]);
    var finalRect = element.getBoundingClientRect();
    lastPoint = { x: finalRect.left + finalRect.width / 2, y: finalRect.top + finalRect.height / 2 };
    element.classList.remove(PATCH_REVEALING_CLASS);
    element.style.removeProperty('--hm-patch-reveal-ms');
    loaderHandle.remove();
  }

  function drain() {
    if (drainPromise) return drainPromise;
    running = true;
    drainPromise = (async function () {
      while (queue.length) {
        var element = queue.shift();
        await reveal(element);
      }
    }()).finally(function () {
      running = false;
      drainPromise = null;
      if (queue.length) drain();
      else {
        previousUnitBudget = null;
        scheduleIdleBrush(getIdleBrushSurface());
      }
    });
    return drainPromise;
  }

  function complete() {
    if (phase !== 'parsing') return;
    emitStatus('draining');
    var finish = function () {
      removeEmptySurface();
      flushMutationRevealUnits();
      Promise.resolve(drain()).then(function () { emitStatus('complete'); }).catch(function (error) { emitStatus('error', error); });
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', finish, { once: true });
    } else {
      finish();
    }
  }

  function finalize() {
    if (phase === 'disposed' || phase === 'error') return;
    emitStatus('finalizing');
    removeEmptySurface();
    flushMutationRevealUnits();
    Promise.resolve(drain()).then(function () {
      stopIdleBrush();
      if (observer) observer.disconnect();
      restoreViewportStyles();
      document.querySelectorAll('.' + PATCH_PENDING_REVEAL_CLASS).forEach(function (element) {
        element.classList.remove(PATCH_PENDING_REVEAL_CLASS);
      });
      if (cursor) cursor.classList.remove('is-visible');
      emitStatus('disposed');
    }).catch(function (error) { restoreViewportStyles(); emitStatus('error', error); });
  }

  function dispose() {
    if (phase === 'disposed') return;
    phase = 'disposed';
    stopIdleBrush();
    removeEmptySurface();
    if (mutationTimer) window.clearTimeout(mutationTimer);
    mutationTimer = 0;
    pendingMutations = [];
    if (observer) observer.disconnect();
    observer = null;
    restoreViewportStyles();
    document.querySelectorAll('.' + PATCH_PENDING_REVEAL_CLASS).forEach(function (element) {
      element.classList.remove(PATCH_PENDING_REVEAL_CLASS);
    });
    document.querySelectorAll('.' + PATCH_LOADER_CLASS).forEach(function (element) { element.remove(); });
    if (cursor) cursor.remove();
    cursor = null;
  }

  function installRuntime() {
    if (!document.body || observer) return;
    var previousRuntime = window.__HM_HTML_STREAM_BRUSH__;
    if (previousRuntime && typeof previousRuntime.dispose === 'function') previousRuntime.dispose();
    installStyle();
    installViewportFreeze();
    ensureEmptySurface();
    observer = new MutationObserver(function (mutations) {
      var hasAddedContent = mutations.some(function (mutation) {
        return Array.from(mutation.addedNodes || []).some(function (node) {
          var element = node && node.nodeType === 1 ? node : null;
          return element && !isRuntimeElement(element);
        });
      });
      if (hasAddedContent) removeEmptySurface();
      scheduleMutationRevealUnits(mutations);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.__HM_HTML_STREAM_BRUSH__ = { captureHandoff: captureHandoff, commitChunk: commitChunk, complete: complete, dispose: dispose, enqueue: enqueue, finalize: finalize };
    if (document.readyState === 'loading') emitStatus('parsing');
    nextPaint().then(function () {
      if (!running && !queue.length) scheduleIdleBrush(getIdleBrushSurface());
    });
    try {
      window.parent.postMessage({
        payload: { eventName: EVENT_NAME },
        source: MESSAGE_SOURCE,
        type: READY_EVENT_NAME
      }, '*');
    } catch (error) {}
  }

  if (document.body) {
    installRuntime();
  } else {
    document.addEventListener('DOMContentLoaded', installRuntime, { once: true });
  }
}());
`;
}

/** @hidden */
export function buildHtmlPrototypePatchRuntimeScript ({
  eventName,
  logicalViewport,
  messageSource,
  minRevealMs,
  runtimeScriptUrl,
}: {
  eventName: string;
  logicalViewport: { height: number; width: number };
  messageSource: string;
  minRevealMs: number;
  runtimeScriptUrl?: string;
}) {
  if (!logicalViewport || !Number.isFinite(logicalViewport.height) || logicalViewport.height <= 0 ||
      !Number.isFinite(logicalViewport.width) || logicalViewport.width <= 0) {
    throw new Error('logicalViewport must contain positive finite width and height');
  }

  const runtimeConfig = safeJsonForInlineScript({
    eventName,
    logicalViewport,
    messageSource,
    minRevealMs,
    readyEventName: HTML_PROTOTYPE_PATCH_READY_EVENT,
    viewportFreezeAttribute: HTML_VIEWPORT_FREEZE_ATTRIBUTE,
  });
  const configScript = `window.__HM_HTML_STREAM_CONFIG__ = ${runtimeConfig};`;

  if (runtimeScriptUrl) {
    return [
      `<script data-hm-stream-runtime>${configScript}</script>`,
      `<script id="hm-html-prototype-patch-runtime" data-hm-stream-runtime src="${escapeHtmlAttribute(runtimeScriptUrl)}"></script>`,
    ].join('');
  }

  return `<script id="hm-html-prototype-patch-runtime" data-hm-stream-runtime>${configScript}${buildHtmlPrototypePatchRuntimeSource()}</script>`;
}
