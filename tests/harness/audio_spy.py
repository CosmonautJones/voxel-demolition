"""Browser-standard Web Audio API spy injected via context.add_init_script()."""

from __future__ import annotations

from typing import Any, Dict

AUDIO_SPY_SCRIPT = r"""
(() => {
  if (window.__AUDIO_SPY__) return;

  let nextId = 1;
  const nodeMeta = new WeakMap();
  const paramOwner = new WeakMap();
  const nodesById = new Map();
  const outgoing = new Map(); // id -> Set<toId | 'DESTINATION'>

  const state = {
    contexts: [],
    resumeCalls: 0,
    voices: [],
    oscCount: 0,
    bufCount: 0,
    gains: [],
    panners: [],
    filters: [],
  };

  function tagNode(node, kind, ctxId) {
    if (!node || typeof node !== 'object') return 0;
    if (nodeMeta.has(node)) return nodeMeta.get(node).id;
    const id = nextId++;
    const meta = {
      id,
      kind,
      ctxId: ctxId || 0,
      node,
      connectedToDest: false,
      lastTarget: null,
      peakTarget: null,
      events: [],
      lastPan: null,
      filterType: null,
      filterFreq: null,
      filterQ: null,
      oscType: null,
      oscFreq: null,
      bufDur: null,
    };
    nodeMeta.set(node, meta);
    nodesById.set(id, meta);
    outgoing.set(id, new Set());
    if (kind === 'GainNode') {
      try {
        meta.lastTarget = node.gain.value;
        meta.peakTarget = node.gain.value;
        paramOwner.set(node.gain, { id, param: 'gain' });
      } catch (_) {}
      state.gains.push(meta);
    } else if (kind === 'StereoPannerNode') {
      try {
        meta.lastPan = node.pan.value;
        paramOwner.set(node.pan, { id, param: 'pan' });
      } catch (_) {}
      state.panners.push(meta);
    } else if (kind === 'BiquadFilterNode') {
      try {
        meta.filterType = node.type;
        meta.filterFreq = node.frequency.value;
        meta.filterQ = node.Q.value;
        paramOwner.set(node.frequency, { id, param: 'frequency' });
        paramOwner.set(node.Q, { id, param: 'Q' });
      } catch (_) {}
      state.filters.push(meta);
    } else if (kind === 'OscillatorNode') {
      try {
        meta.oscType = node.type;
        meta.oscFreq = node.frequency.value;
        paramOwner.set(node.frequency, { id, param: 'oscFreq' });
      } catch (_) {}
    }
    return id;
  }

  function recordParam(param, fn, val) {
    const own = paramOwner.get(param);
    if (!own) return;
    const meta = nodesById.get(own.id);
    if (!meta) return;
    const num = Number(val);
    if (!Number.isFinite(num)) return;
    const now = performance.now();
    if (own.param === 'gain') {
      meta.lastTarget = num;
      if (meta.peakTarget === null || num > meta.peakTarget) meta.peakTarget = num;
      if (meta.events.length < 200) meta.events.push({ fn, val: num, t: now });
    } else if (own.param === 'pan') {
      meta.lastPan = num;
      if (meta.events.length < 200) meta.events.push({ fn, val: num, t: now });
    } else if (own.param === 'frequency') {
      meta.filterFreq = num;
    } else if (own.param === 'Q') {
      meta.filterQ = num;
    } else if (own.param === 'oscFreq') {
      meta.oscFreq = num;
    }
  }

  // Wrap AudioParam methods and .value setter
  if (typeof AudioParam !== 'undefined' && AudioParam.prototype) {
    for (const fnName of [
      'setValueAtTime',
      'setTargetAtTime',
      'linearRampToValueAtTime',
      'exponentialRampToValueAtTime',
    ]) {
      const orig = AudioParam.prototype[fnName];
      if (typeof orig === 'function') {
        AudioParam.prototype[fnName] = function (val, ...rest) {
          recordParam(this, fnName, val);
          return orig.call(this, val, ...rest);
        };
      }
    }
    const desc = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
    if (desc && typeof desc.set === 'function' && typeof desc.get === 'function') {
      Object.defineProperty(AudioParam.prototype, 'value', {
        configurable: true,
        enumerable: desc.enumerable,
        get() {
          return desc.get.call(this);
        },
        set(v) {
          recordParam(this, 'value', v);
          return desc.set.call(this, v);
        },
      });
    }
  }

  // Wrap AudioNode.prototype.connect
  if (typeof AudioNode !== 'undefined' && AudioNode.prototype && AudioNode.prototype.connect) {
    const origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      try {
        const fromId = tagNode(this, this.constructor ? this.constructor.name : 'AudioNode', 0);
        const set = outgoing.get(fromId);
        if (dest && dest.constructor && dest.constructor.name === 'AudioDestinationNode') {
          if (set) set.add('DESTINATION');
          const m = nodesById.get(fromId);
          if (m) m.connectedToDest = true;
        } else if (dest && typeof dest === 'object') {
          const toId = tagNode(dest, dest.constructor ? dest.constructor.name : 'AudioNode', 0);
          if (set) set.add(toId);
        }
      } catch (_) {}
      return origConnect.call(this, dest, ...rest);
    };
  }

  function inspectDownstream(startId) {
    let pan = null;
    let voiceGain = null;
    let filterType = null;
    let filterFreq = null;
    const visited = new Set([startId]);
    const queue = [startId];
    let steps = 0;
    while (queue.length && steps < 24) {
      steps++;
      const cur = queue.shift();
      const edges = outgoing.get(cur);
      if (!edges) continue;
      for (const nxt of edges) {
        if (nxt === 'DESTINATION' || visited.has(nxt)) continue;
        visited.add(nxt);
        const m = nodesById.get(nxt);
        if (!m) continue;
        if (m.kind === 'StereoPannerNode' && pan === null) {
          try {
            pan = m.lastPan !== null ? m.lastPan : m.node.pan.value;
          } catch (_) {
            pan = m.lastPan;
          }
        }
        if (m.kind === 'GainNode' && !m.connectedToDest && voiceGain === null) {
          try {
            const curV = m.node.gain.value;
            voiceGain = m.peakTarget !== null ? Math.max(m.peakTarget, curV) : curV;
          } catch (_) {
            voiceGain = m.peakTarget;
          }
        }
        if (m.kind === 'BiquadFilterNode' && filterType === null) {
          try {
            filterType = m.node.type;
            filterFreq = m.filterFreq !== null ? m.filterFreq : m.node.frequency.value;
          } catch (_) {
            filterType = m.filterType;
            filterFreq = m.filterFreq;
          }
        }
        queue.push(nxt);
      }
    }
    return { pan, voiceGain, filterType, filterFreq };
  }

  if (typeof OscillatorNode !== 'undefined' && OscillatorNode.prototype && OscillatorNode.prototype.start) {
    const origOscStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      try {
        const id = tagNode(this, 'OscillatorNode', 0);
        const m = nodesById.get(id);
        const ds = inspectDownstream(id);
        state.oscCount++;
        if (state.voices.length < 400) {
          state.voices.push({
            kind: 'osc',
            t: performance.now(),
            oscType: this.type,
            freq: m && m.oscFreq !== null ? m.oscFreq : this.frequency.value,
            pan: ds.pan,
            gain: ds.voiceGain,
            filterType: ds.filterType,
            filterFreq: ds.filterFreq,
          });
        }
      } catch (_) {}
      return origOscStart.apply(this, args);
    };
  }

  if (typeof AudioBufferSourceNode !== 'undefined' && AudioBufferSourceNode.prototype && AudioBufferSourceNode.prototype.start) {
    const origBufStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      try {
        const id = tagNode(this, 'AudioBufferSourceNode', 0);
        const ds = inspectDownstream(id);
        state.bufCount++;
        let dur = null;
        try {
          if (this.buffer) dur = this.buffer.duration;
        } catch (_) {}
        if (state.voices.length < 400) {
          state.voices.push({
            kind: 'buf',
            t: performance.now(),
            bufDur: dur,
            loop: Boolean(this.loop),
            pan: ds.pan,
            gain: ds.voiceGain,
            filterType: ds.filterType,
            filterFreq: ds.filterFreq,
          });
        }
      } catch (_) {}
      return origBufStart.apply(this, args);
    };
  }

  // Wrap BaseAudioContext/AudioContext methods
  const BaseCtx = typeof BaseAudioContext !== 'undefined' ? BaseAudioContext : AudioContext;
  if (BaseCtx && BaseCtx.prototype) {
    const wrapFactory = (method, kind) => {
      const orig = BaseCtx.prototype[method];
      if (typeof orig !== 'function') return;
      BaseCtx.prototype[method] = function (...args) {
        const node = orig.apply(this, args);
        tagNode(node, kind, this.__spyCtxId || 0);
        return node;
      };
    };
    wrapFactory('createGain', 'GainNode');
    wrapFactory('createStereoPanner', 'StereoPannerNode');
    wrapFactory('createBiquadFilter', 'BiquadFilterNode');
    wrapFactory('createOscillator', 'OscillatorNode');
    wrapFactory('createBufferSource', 'AudioBufferSourceNode');
    wrapFactory('createDynamicsCompressor', 'DynamicsCompressorNode');
  }

  if (typeof AudioContext !== 'undefined' && AudioContext.prototype && AudioContext.prototype.resume) {
    const origResume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function (...args) {
      state.resumeCalls++;
      return origResume.apply(this, args);
    };
  }

  const OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    const WrappedAC = new Proxy(OrigAC, {
      construct(target, args, newTarget) {
        const ctx = Reflect.construct(target, args, newTarget);
        const cid = state.contexts.length + 1;
        ctx.__spyCtxId = cid;
        state.contexts.push(ctx);
        return ctx;
      },
    });
    window.AudioContext = WrappedAC;
    if (window.webkitAudioContext) window.webkitAudioContext = WrappedAC;
  }

  window.__AUDIO_SPY__ = {
    resetEvents() {
      state.voices = [];
      state.oscCount = 0;
      state.bufCount = 0;
      state.resumeCalls = 0;
      for (const g of state.gains) {
        g.events = [];
        try {
          g.peakTarget = g.node.gain.value;
        } catch (_) {}
      }
      for (const p of state.panners) {
        p.events = [];
      }
    },
    getContexts() {
      return state.contexts;
    },
    snapshot() {
      const gainsOut = state.gains.map((g) => {
        let cur = null;
        try {
          cur = g.node.gain.value;
        } catch (_) {}
        return {
          id: g.id,
          connectedToDest: g.connectedToDest,
          value: cur,
          lastTarget: g.lastTarget,
          peakTarget: g.peakTarget,
          events: g.events.slice(-20),
        };
      });
      const pannersOut = state.panners.map((p) => {
        let cur = null;
        try {
          cur = p.node.pan.value;
        } catch (_) {}
        return {
          id: p.id,
          pan: cur,
          lastPan: p.lastPan,
          eventsCount: p.events.length,
        };
      });
      return {
        ctxCount: state.contexts.length,
        states: state.contexts.map((c) => c.state),
        resumeCalls: state.resumeCalls,
        terminalGainNodes: gainsOut.filter((g) => g.connectedToDest),
        allGainNodes: gainsOut,
        panners: pannersOut,
        voices: state.voices.slice(-200),
        voiceCount: state.oscCount + state.bufCount,
        oscCount: state.oscCount,
        bufCount: state.bufCount,
      };
    },
  };
})();
"""


def get_audio_snapshot(page) -> Dict[str, Any]:
    """Return a JSON snapshot of the Web Audio spy state."""
    return page.evaluate("() => window.__AUDIO_SPY__ ? window.__AUDIO_SPY__.snapshot() : null")


def reset_audio_events(page) -> None:
    """Clear recorded audio voice/param events while preserving graph topology."""
    page.evaluate("() => { if (window.__AUDIO_SPY__) window.__AUDIO_SPY__.resetEvents(); }")
