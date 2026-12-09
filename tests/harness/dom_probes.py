"""Immediate non-blocking semantic DOM probes for F2, F4, F5, F10, and touch-safe margins."""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Sequence


_FIND_SETTING_JS = r"""
(kind) => {
  const start = document.getElementById('start');
  if (!start) return null;
  const patterns = {
    sensitivity: /sens/i,
    invert_y: /invert/i,
    volume: /vol(ume)?|sound|audio/i,
    mute: /mute/i,
  };
  const pat = patterns[kind];
  if (!pat) return null;

  const isRangeKind = (kind === 'sensitivity' || kind === 'volume');
  const candidates = Array.from(start.querySelectorAll('input, button, select'));

  function getLabelText(el) {
    const parts = [];
    if (el.id) {
      parts.push(el.id);
      const lbl = start.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl) parts.push(lbl.textContent || '');
    }
    if (el.name) parts.push(el.name);
    if (el.getAttribute('aria-label')) parts.push(el.getAttribute('aria-label'));
    if (el.title) parts.push(el.title);
    if (el.textContent) parts.push(el.textContent);
    const parentLabel = el.closest('label');
    if (parentLabel) parts.push(parentLabel.textContent || '');
    const prev = el.previousElementSibling;
    if (prev && prev.tagName !== 'INPUT' && prev.tagName !== 'BUTTON') {
      parts.push(prev.textContent || '');
    }
    const parent = el.parentElement;
    if (parent && parent.id !== 'start' && parent.id !== 'card' && parent.id !== 'opts') {
      if ((parent.textContent || '').length < 80) parts.push(parent.textContent || '');
    }
    return parts.join(' ').trim();
  }

  // First pass: exact type match
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (isRangeKind && !(tag === 'input' && (type === 'range' || type === 'number'))) continue;
    if (!isRangeKind && !(tag === 'button' || (tag === 'input' && type === 'checkbox'))) continue;
    const text = getLabelText(el);
    if (!pat.test(text)) continue;
    // Avoid matching mute button when looking for volume or vice versa
    if (kind === 'volume' && /mute/i.test(text) && !/vol/i.test(text)) continue;
    return {
      idx: i,
      tag,
      type,
      id: el.id || '',
      text,
      value: tag === 'input' ? el.value : null,
      min: el.min || null,
      max: el.max || null,
      step: el.step || null,
      checked: type === 'checkbox' ? Boolean(el.checked) : null,
      pressed: tag === 'button' ? (el.classList.contains('on') || el.getAttribute('aria-pressed') === 'true') : null,
    };
  }
  return null;
}
"""


def find_setting_control(page, kind: str) -> Optional[Dict[str, Any]]:
    """Immediately probe #start for a setting control ('sensitivity', 'invert_y', 'volume', 'mute')."""
    return page.evaluate(_FIND_SETTING_JS, kind)


_SET_SETTING_JS = r"""
({ kind, value }) => {
  const start = document.getElementById('start');
  if (!start) return { ok: false, reason: 'no #start' };
  const patterns = {
    sensitivity: /sens/i,
    invert_y: /invert/i,
    volume: /vol(ume)?|sound|audio/i,
    mute: /mute/i,
  };
  const pat = patterns[kind];
  const isRangeKind = (kind === 'sensitivity' || kind === 'volume');
  const candidates = Array.from(start.querySelectorAll('input, button, select'));

  function getLabelText(el) {
    const parts = [];
    if (el.id) {
      parts.push(el.id);
      const lbl = start.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl) parts.push(lbl.textContent || '');
    }
    if (el.name) parts.push(el.name);
    if (el.getAttribute('aria-label')) parts.push(el.getAttribute('aria-label'));
    if (el.title) parts.push(el.title);
    if (el.textContent) parts.push(el.textContent);
    const parentLabel = el.closest('label');
    if (parentLabel) parts.push(parentLabel.textContent || '');
    const prev = el.previousElementSibling;
    if (prev && prev.tagName !== 'INPUT' && prev.tagName !== 'BUTTON') {
      parts.push(prev.textContent || '');
    }
    const parent = el.parentElement;
    if (parent && parent.id !== 'start' && parent.id !== 'card' && parent.id !== 'opts') {
      if ((parent.textContent || '').length < 80) parts.push(parent.textContent || '');
    }
    return parts.join(' ').trim();
  }

  let target = null;
  for (const el of candidates) {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (isRangeKind && !(tag === 'input' && (type === 'range' || type === 'number'))) continue;
    if (!isRangeKind && !(tag === 'button' || (tag === 'input' && type === 'checkbox'))) continue;
    const text = getLabelText(el);
    if (!pat.test(text)) continue;
    if (kind === 'volume' && /mute/i.test(text) && !/vol/i.test(text)) continue;
    target = el;
    break;
  }
  if (!target) return { ok: false, reason: 'control not found' };

  const tag = target.tagName.toLowerCase();
  const type = (target.getAttribute('type') || '').toLowerCase();
  if (tag === 'input' && (type === 'range' || type === 'number')) {
    const maxNum = Number(target.max);
    let setVal = Number(value);
    // Support percentage sliders (0..100) for volume if input max > 2
    if (kind === 'volume' && Number.isFinite(maxNum) && maxNum > 2 && setVal <= 1.0) {
      setVal = Math.round(setVal * maxNum);
    }
    target.click();
    target.value = String(setVal);
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (tag === 'input' && type === 'checkbox') {
    const want = Boolean(value);
    if (target.checked !== want) {
      target.click();
    } else {
      // Still verify clicking/not closing or toggle twice if needed
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
  } else if (tag === 'button') {
    const want = Boolean(value);
    const cur = target.classList.contains('on') || target.getAttribute('aria-pressed') === 'true';
    if (cur !== want) {
      target.click();
    }
  }
  const startStyle = getComputedStyle(start);
  const startVisible = start.style.display !== 'none' && startStyle.display !== 'none';
  return { ok: true, startVisible };
}
"""


def set_setting_control(page, kind: str, value: Any) -> Dict[str, Any]:
    """Interact with a settings control inside #start and report whether #start stayed open."""
    return page.evaluate(_SET_SETTING_JS, {"kind": kind, "value": value})


_FIND_MARKERS_JS = r"""
(keywords) => {
  const EXCLUDE_IDS = new Set([
    'start', 'card', 'hud', 'pill', 'hObj', 'hHull', 'hCh', 'hMore',
    'dock', 'bar', 'wname', 'touch', 'tact', 'tstick', 'tknob',
    'tfire', 'talt', 'tjump', 'tbeam', 'tflare', 'troll',
    'cross', 'msg', 'feed', 'note', 'boss', 'rep', 'replab',
    'hit', 'vig', 'dir', 'lbox', 'flash', 'lock'
  ]);

  function insideExcluded(el) {
    let cur = el;
    while (cur && cur !== document.body) {
      if (cur.id && EXCLUDE_IDS.has(cur.id)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function isVisible(el) {
    if (!el || el.hidden) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const op = parseFloat(cs.opacity);
    if (Number.isFinite(op) && op <= 0.05) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (!Number.isFinite(r.left) || !Number.isFinite(r.top)) return false;
    return true;
  }

  const results = [];
  const all = document.querySelectorAll('body *');
  const kws = Array.isArray(keywords) && keywords.length ? keywords.map(k => k.toLowerCase()) : null;

  for (const el of all) {
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'CANVAS') continue;
    if (insideExcluded(el)) continue;
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    const pos = cs.position;
    if (pos !== 'fixed' && pos !== 'absolute') continue;
    const r = el.getBoundingClientRect();
    // Skip full-screen container wrappers (width > 85% and height > 85% of viewport)
    if (r.width > window.innerWidth * 0.85 && r.height > window.innerHeight * 0.85) continue;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt) continue;
    // Skip parent containers that simply wrap multiple markers
    if (el.children.length > 0) {
      const childAbs = Array.from(el.children).filter(c => {
        const ccs = getComputedStyle(c);
        return (ccs.position === 'absolute' || ccs.position === 'fixed') && isVisible(c);
      });
      if (childAbs.length >= 2) continue;
    }
    if (kws) {
      const low = txt.toLowerCase();
      if (!kws.some(k => low.includes(k))) continue;
    }
    results.push({
      text: txt,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      w: r.width,
      h: r.height,
      id: el.id || '',
      cls: typeof el.className === 'string' ? el.className : '',
    });
  }
  return results;
}
"""


def find_projected_markers(page, keywords: Optional[Sequence[str]] = None) -> List[Dict[str, Any]]:
    """Immediately find visible viewport-projected DOM markers (excluding #start and #hud)."""
    return page.evaluate(_FIND_MARKERS_JS, list(keywords) if keywords else None)


_FIND_THREAT_WARNINGS_JS = r"""
() => {
  const pat = /sapper|charge|bomb|c4|tank|breach|threat|fuse|plant|warning|\d+(\.\d+)?s|\d+\s*m/i;
  const EXCLUDE_IDS = new Set([
    'start', 'card', 'hud', 'pill', 'hObj', 'hHull', 'hCh', 'hMore',
    'dock', 'bar', 'wname', 'touch', 'tact', 'tstick', 'tknob',
    'tfire', 'talt', 'tjump', 'tbeam', 'tflare', 'troll',
    'cross', 'msg', 'feed', 'note', 'boss', 'rep', 'replab',
    'hit', 'vig', 'dir', 'lbox', 'flash'
  ]);

  function insideExcluded(el) {
    let cur = el;
    while (cur && cur !== document.body) {
      if (cur.id && EXCLUDE_IDS.has(cur.id)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function isVisible(el) {
    if (!el || el.hidden) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const op = parseFloat(cs.opacity);
    if (Number.isFinite(op) && op <= 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2 && Number.isFinite(r.left) && Number.isFinite(r.top);
  }

  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'CANVAS') continue;
    if (insideExcluded(el)) continue;
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
    const r = el.getBoundingClientRect();
    if (r.width > window.innerWidth * 0.85 && r.height > window.innerHeight * 0.85) continue;
    if (el.children.length > 0) {
      const childAbs = Array.from(el.children).filter(c => {
        const ccs = getComputedStyle(c);
        return (ccs.position === 'absolute' || ccs.position === 'fixed') && isVisible(c);
      });
      if (childAbs.length >= 2) continue;
    }
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt || !pat.test(txt)) continue;
    out.push({
      text: txt,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      w: r.width,
      h: r.height,
      id: el.id || '',
      cls: typeof el.className === 'string' ? el.className : '',
    });
  }
  return out;
}
"""


def find_threat_warnings(page) -> List[Dict[str, Any]]:
    """Immediately find visible threat warning markers/alerts (F5)."""
    return page.evaluate(_FIND_THREAT_WARNINGS_JS)


def find_stress_tact_button(page) -> Optional[Dict[str, Any]]:
    """Immediately find a stress-view toggle button inside #tact (F10)."""
    return page.evaluate(
        r"""() => {
          const tact = document.getElementById('tact');
          if (!tact) return null;
          for (const btn of tact.querySelectorAll('button')) {
            const k = btn.getAttribute('data-k') || '';
            const txt = (btn.textContent || '') + ' ' + (btn.title || '') + ' ' + (btn.getAttribute('aria-label') || '');
            if (k === 'KeyU' || /stress/i.test(txt)) {
              const cs = getComputedStyle(btn);
              const r = btn.getBoundingClientRect();
              return {
                text: (btn.textContent || '').trim(),
                dataK: k,
                hidden: btn.hidden || cs.display === 'none' || cs.visibility === 'hidden',
                visible: !btn.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0,
                on: btn.classList.contains('on'),
              };
            }
          }
          return null;
        }"""
    )


def find_stress_hud_indicator(page) -> Optional[Dict[str, Any]]:
    """Immediately find a visible stress-view HUD indicator (F10)."""
    return page.evaluate(
        r"""() => {
          const start = document.getElementById('start');
          const tact = document.getElementById('tact');
          for (const el of document.querySelectorAll('#hud *, body > div, body > span')) {
            if (el.id === 'hud' || el.id === 'msg') continue;
            if (start && start.contains(el)) continue;
            if (tact && tact.contains(el)) continue;
            if (el.hidden) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const op = parseFloat(cs.opacity);
            if (Number.isFinite(op) && op <= 0.05) continue;
            const txt = (el.innerText || '').trim();
            if (!txt || txt.length > 80) continue;
            if (/stress/i.test(txt)) {
              const r = el.getBoundingClientRect();
              if (r.width > 0 && r.height > 0) {
                return { text: txt, id: el.id || '', cls: typeof el.className === 'string' ? el.className : '' };
              }
            }
          }
          return null;
        }"""
    )


def check_touch_safe_margins(page, marker_rects: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Return any overlaps between marker_rects and visible touch controls (#tact, #tfire, #talt, #tjump, #dock)."""
    return page.evaluate(
        r"""(markers) => {
          const ids = ['tact', 'tfire', 'talt', 'tjump', 'dock', 'tbeam', 'tflare', 'troll'];
          const controls = [];
          for (const id of ids) {
            const el = document.getElementById(id);
            if (!el || el.hidden) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) continue;
            controls.push({ id, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
          }
          const overlaps = [];
          for (const m of markers) {
            for (const c of controls) {
              const ox = Math.min(m.right, c.right) - Math.max(m.left, c.left);
              const oy = Math.min(m.bottom, c.bottom) - Math.max(m.top, c.top);
              if (ox > 2 && oy > 2) {
                overlaps.push({ marker: m.text, control: c.id, ox, oy });
              }
            }
          }
          return overlaps;
        }""",
        marker_rects,
    )
