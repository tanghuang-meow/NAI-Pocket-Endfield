import { TAG_HOLD_MS, WEIGHT_STEP_PX, crossedPoint, tagMotion } from './tag-gesture.js';
import { chipRef, paintChipSelection } from './tag-selection-view.js';

const point = input => ({ x: input.clientX, y: input.clientY });

// One input owner per contact. Touch Events let an established long press
// prevent native panning. Mouse and stylus use Pointer Events instead.
export function bindTagGestures(editor, actions) {
  let active = null;
  let suppressClickUntil = 0;

  function finish(commit) {
    const g = active;
    if (!g) return;
    active = null;
    clearTimeout(g.timer);
    g.listeners.abort();
    if (g.mode === 'pending' && commit) return;
    // Ignore only the compatibility click from this gesture. A fresh press
    // disarms the guard immediately, including rapid follow-up taps.
    suppressClickUntil = performance.now() + 450;
    if (g.mode === 'drag') actions.endDrag(commit);
    if (g.mode === 'weight' && g.previewed) actions.endWeight(g.ref, g.steps, commit);
    if (g.mode === 'sweep') {
      editor.removeAttribute('data-tag-sweep');
      for (const card of g.visited.keys()) card.removeAttribute('data-sweep-preview');
      if (commit && g.card.isConnected && (g.multi || g.visited.size > 1)) {
        actions.applySelection([...g.visited.values()], !g.selected);
      } else {
        for (const [card, ref] of g.visited) paintChipSelection(card, actions.isSelected(ref));
      }
    }
  }

  function cancel() { finish(false); }

  // Highlight changes in this gesture only. Other selections and untouched
  // rows can share the same selected class, especially while deselecting.
  function preview(card, ref, selected) {
    if (actions.isSelected(ref) === selected) return;
    card.setAttribute('data-sweep-preview', '');
    paintChipSelection(card, selected);
  }

  function sweep(g, current) {
    if (!g.visited) {
      g.visited = new Map([[g.card, g.ref]]);
      editor.dataset.tagSweep = g.selected ? 'remove' : 'add';
      // Do not open the batch panel while hit testing. It moves the rows.
      g.targets = [...g.card.parentElement.children]
        .filter(node => node.matches('.tag-chip[data-tag-id]') && node !== g.card)
        .map(card => ({ card, rect: card.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width && rect.height && rect.bottom > 0 && rect.top < innerHeight);
      if (g.multi) preview(g.card, g.ref, !g.selected);
    }
    const hits = [];
    for (const { card, rect } of g.targets) {
      if (g.visited.has(card)) continue;
      const hit = crossedPoint(g.last, current, rect);
      if (hit && card.contains(document.elementFromPoint(hit.x, hit.y))) hits.push(card);
    }
    if (hits.length && !g.multi && g.visited.size === 1) preview(g.card, g.ref, true);
    for (const card of hits) {
      const ref = chipRef(card);
      g.visited.set(card, ref);
      preview(card, ref, !g.selected);
    }
  }

  function move(event, input) {
    const g = active;
    if (!g || !input || !g.card.isConnected) return cancel();
    const current = point(input);
    const dx = current.x - g.start.x, dy = current.y - g.start.y;
    if (g.mode === 'pending') {
      g.mode = tagMotion(dx, dy, g);
      if (g.mode === 'pending') return;
      clearTimeout(g.timer);
    }
    if (g.mode === 'scroll') return;
    if (event.cancelable) event.preventDefault();
    if (g.mode === 'drag') actions.moveDrag(current.x, current.y);
    if (g.mode === 'sweep') sweep(g, current);
    if (g.mode === 'weight') {
      const steps = Math.trunc(dx / WEIGHT_STEP_PX);
      if (steps !== g.steps) {
        g.steps = steps;
        g.previewed = true;
        actions.previewWeight(g.ref, steps);
      }
    }
    g.last = current;
  }

  function begin(event, input, touch) {
    const surface = event.target.closest?.('.tag-copy, .drag-handle');
    const card = surface?.closest('.tag-card[data-tag-id]');
    if (!card || !editor.contains(card)) return;
    const ref = chipRef(card);
    const handle = surface.classList.contains('drag-handle');
    const { multi, quickDelete } = actions.mode();
    const start = point(input);
    const g = {
      card, ref, start, last: start, mode: 'pending', steps: 0,
      handle, multi, quickDelete, selected: actions.isSelected(ref),
      listeners: new AbortController()
    };
    active = g;
    const { signal } = g.listeners;
    const drag = () => {
      if (active !== g || g.mode !== 'pending') return;
      if (!card.isConnected || !actions.startDrag(card, ref, start.x, start.y)) return cancel();
      g.mode = 'drag';
    };
    const canDrag = !multi && !quickDelete && ref.scope !== 'uc';
    if (touch) {
      if (canDrag) g.timer = setTimeout(drag, TAG_HOLD_MS);
      card.addEventListener('touchmove', e => {
        if (e.touches.length !== 1) return cancel();
        move(e, e.touches[0]);
      }, { passive: false, signal });
      card.addEventListener('touchend', e => {
        if (g.mode !== 'pending' && g.mode !== 'scroll' && e.cancelable) e.preventDefault();
        finish(true);
      }, { passive: false, signal });
      card.addEventListener('touchcancel', cancel, { signal });
    } else {
      const owns = e => e.pointerId === event.pointerId;
      window.addEventListener('pointermove', e => {
        if (!owns(e)) return;
        if (!(e.buttons & 1)) return cancel();
        move(e, e);
      }, { signal });
      window.addEventListener('pointerup', e => { if (owns(e)) finish(true); }, { signal });
      window.addEventListener('pointercancel', e => { if (owns(e)) cancel(); }, { signal });
      if (handle && canDrag) { event.preventDefault(); drag(); }
    }
  }

  document.addEventListener('pointerdown', event => {
    suppressClickUntil = 0;
    if (active) { cancel(); return; }
    if (event.pointerType !== 'touch' && event.button === 0 && event.isPrimary) begin(event, event, false);
  }, true);
  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || active) return cancel();
    begin(event, event.touches[0], true);
  }, { capture: true, passive: true });
  document.addEventListener('click', event => {
    if (event.detail && performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClickUntil = 0;
    }
  }, true);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') cancel(); }, true);
  return { cancel };
}
