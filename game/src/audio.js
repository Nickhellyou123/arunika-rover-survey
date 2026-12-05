// audio.js — every sound is synthesized with WebAudio: the engine hum
// follows the rover's speed, the wind rises with the dust storm, and the
// scan chimes and mission stings are short oscillator phrases. No audio
// files, no network. The context is created lazily on the first user
// gesture, so the screenshot driver (no gesture, no sound) never trips
// over it — every method simply does nothing until the context exists.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let engineOscA = null;
  let engineOscB = null;
  let engineGain = null;
  let engineFilter = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;

  // Build the context and the two looping layers (engine + wind) once.
  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      ctx = new AudioContext();

      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);

      engineOscA = ctx.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscA.frequency.value = 52;
      engineOscA.connect(engineFilter);
      engineOscA.start();
      engineOscB = ctx.createOscillator();
      engineOscB.type = 'sawtooth';
      engineOscB.frequency.value = 78;
      engineOscB.connect(engineFilter);
      engineOscB.start();

      // A two-second loop of white noise, band-passed, for the wind.
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      windSource = ctx.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0.015;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      windSource.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  // One short note: an oscillator that swells in and fades out.
  function tone(freq, dur, type = 'sine', level = 0.12, delay = 0) {
    if (!ctx || muted) return;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.05);
    } catch {
      // A stray audio error must never break the game loop.
    }
  }

  return {
    // Call from a user gesture (Enter, a click) to unlock sound.
    resume() {
      ensure();
    },

    setMuted(value) {
      muted = Boolean(value);
      if (engineGain && ctx) {
        engineGain.gain.value = muted ? 0 : engineGain.gain.value;
      }
      if (windGain && ctx) {
        windGain.gain.value = muted ? 0 : windGain.gain.value;
      }
    },

    // Per frame: engine pitch and loudness track speed, wind tracks the
    // storm. Silent while muted or before the first gesture.
    update(speed, scanning, stormStrength) {
      if (!ctx || muted) return;
      const road = Math.abs(Number(speed) || 0);
      if (engineOscA && engineOscB && engineGain) {
        const hum = 46 + road * 7;
        engineOscA.frequency.value = hum;
        engineOscB.frequency.value = hum * 1.5;
        const loud = scanning ? 0.055 : 0.02 + Math.min(0.05, road * 0.006);
        engineGain.gain.setTargetAtTime(loud, ctx.currentTime, 0.1);
      }
      if (windGain && windFilter) {
        const gust = 0.015 + (Number(stormStrength) || 0) * 0.14;
        windGain.gain.setTargetAtTime(gust, ctx.currentTime, 0.3);
        windFilter.frequency.value = 380 + (Number(stormStrength) || 0) * 500;
      }
    },

    click() {
      tone(660, 0.08, 'square', 0.05);
    },

    scanStart() {
      tone(880, 0.12, 'sine', 0.1);
      tone(1174, 0.14, 'sine', 0.08, 0.09);
    },

    scanDone() {
      tone(523, 0.14, 'sine', 0.12);
      tone(659, 0.14, 'sine', 0.12, 0.1);
      tone(784, 0.22, 'sine', 0.12, 0.2);
    },

    stormStart() {
      tone(110, 0.5, 'sawtooth', 0.06);
      tone(165, 0.5, 'sawtooth', 0.05, 0.15);
    },

    complete() {
      tone(523, 0.18, 'triangle', 0.12);
      tone(659, 0.18, 'triangle', 0.12, 0.14);
      tone(784, 0.18, 'triangle', 0.12, 0.28);
      tone(1046, 0.4, 'triangle', 0.12, 0.42);
    },

    over() {
      tone(392, 0.3, 'triangle', 0.1);
      tone(311, 0.45, 'triangle', 0.1, 0.25);
    },
  };
}
