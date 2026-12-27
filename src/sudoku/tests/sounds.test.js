import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeParam {
  constructor() {
    this.events = [];
  }
  setValueAtTime(value, time) {
    this.events.push({ kind: 'set', value, time });
  }
  exponentialRampToValueAtTime(value, time) {
    this.events.push({ kind: 'ramp', value, time });
  }
}

class FakeOscillator {
  constructor() {
    this.frequency = new FakeParam();
    this.type = 'sine';
    this.startAt = null;
    this.stopAt = null;
  }
  connect(node) {
    return node;
  }
  start(time) {
    this.startAt = time;
  }
  stop(time) {
    this.stopAt = time;
  }
}

class FakeGain {
  constructor() {
    this.gain = new FakeParam();
  }
  connect(node) {
    return node;
  }
}

const NOW = 2;

function installFakeAudio({ state = 'running' } = {}) {
  const contexts = [];
  class FakeAudioContext {
    constructor() {
      this.currentTime = NOW;
      this.state = state;
      this.destination = {};
      this.oscillators = [];
      this.resumes = 0;
      contexts.push(this);
    }
    createOscillator() {
      const osc = new FakeOscillator();
      this.oscillators.push(osc);
      return osc;
    }
    createGain() {
      return new FakeGain();
    }
    resume() {
      this.resumes++;
      this.state = 'running';
    }
  }
  globalThis.AudioContext = FakeAudioContext;
  return contexts;
}

const EFFECTS = ['place', 'note', 'wrong', 'erase', 'hint', 'win'];

afterEach(() => {
  delete globalThis.AudioContext;
  delete globalThis.webkitAudioContext;
  vi.resetModules();
});

describe('playSound', () => {
  it('does nothing when the platform has no AudioContext', async () => {
    delete globalThis.AudioContext;
    delete globalThis.webkitAudioContext;
    const { playSound } = await import('../src/ui/sounds.js');
    expect(() => playSound('place')).not.toThrow();
  });

  it('plays an enveloped note for every effect in the catalogue', async () => {
    for (const name of EFFECTS) {
      vi.resetModules();
      const contexts = installFakeAudio();
      const { playSound } = await import('../src/ui/sounds.js');
      playSound(name);
      expect(contexts, name).toHaveLength(1);
      expect(contexts[0].oscillators.length, name).toBeGreaterThan(0);
      for (const osc of contexts[0].oscillators) {
        expect(osc.startAt, name).toBeGreaterThanOrEqual(NOW);
        expect(osc.stopAt, name).toBeGreaterThan(osc.startAt);
        expect(osc.frequency.events[0], name).toMatchObject({ kind: 'set' });
      }
      delete globalThis.AudioContext;
    }
  });

  it('reuses one AudioContext across effects', async () => {
    const contexts = installFakeAudio();
    const { playSound } = await import('../src/ui/sounds.js');
    playSound('place');
    playSound('note');
    expect(contexts).toHaveLength(1);
    expect(contexts[0].oscillators.length).toBeGreaterThan(1);
  });

  it('resumes a suspended context before playing', async () => {
    const contexts = installFakeAudio({ state: 'suspended' });
    const { playSound } = await import('../src/ui/sounds.js');
    playSound('place');
    expect(contexts[0].resumes).toBe(1);
    expect(contexts[0].oscillators.length).toBeGreaterThan(0);
  });

  it('ignores names it does not know', async () => {
    const contexts = installFakeAudio();
    const { playSound } = await import('../src/ui/sounds.js');
    playSound('nope');
    expect(contexts).toHaveLength(0);
  });

  it('ends a solved puzzle on a rising run', async () => {
    const contexts = installFakeAudio();
    const { playSound } = await import('../src/ui/sounds.js');
    playSound('win');
    const freqs = contexts[0].oscillators.map((osc) => osc.frequency.events[0].value);
    expect(freqs.length).toBeGreaterThan(1);
    for (let n = 1; n < freqs.length; n++) expect(freqs[n]).toBeGreaterThan(freqs[n - 1]);
  });
});
