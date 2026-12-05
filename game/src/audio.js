// ===== audio.js =====
export function createAudio() {
  let context = null;
  let failed = false;
  let initialized = false;
  let muted = false;

  let masterGain = null;
  let engineOscillator = null;
  let engineGain = null;
  let windGain = null;
  let noiseBuffer = null;

  let engineSpeed = 0;
  let stormLevel = 0;

  function clamp01(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 0;
  }

  function applyEngine() {
    if (!context || failed || !engineOscillator || !engineGain || !windGain) {
      return;
    }

    try {
      engineOscillator.frequency.value = 55 + engineSpeed * 45;

      const gain = muted || (engineSpeed === 0 && stormLevel === 0)
        ? 0
        : 0.02 + engineSpeed * 0.05;

      engineGain.gain.value = gain;
      windGain.gain.value = stormLevel * 0.12;
    } catch {
      // Ignore unavailable or invalid audio parameters.
    }
  }

  function initialize() {
    if (failed) return false;
    if (initialized) return true;

    try {
      const AudioContextConstructor =
        globalThis.AudioContext || globalThis.webkitAudioContext;

      if (typeof AudioContextConstructor !== "function") {
        throw new Error("AudioContext is unavailable");
      }

      context = new AudioContextConstructor();

      masterGain = context.createGain();
      masterGain.gain.value = muted ? 0 : 1;
      masterGain.connect(context.destination);

      engineOscillator = context.createOscillator();
      const engineFilter = context.createBiquadFilter();
      engineGain = context.createGain();

      engineOscillator.type = "sawtooth";
      engineOscillator.frequency.value = 55;
      engineFilter.type = "lowpass";
      engineFilter.frequency.value = 600;
      engineGain.gain.value = 0;

      engineOscillator.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(masterGain);

      noiseBuffer = context.createBuffer(
        1,
        Math.max(1, Math.floor(context.sampleRate * 2)),
        context.sampleRate
      );

      const noiseData = noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseData.length; i += 1) {
        noiseData[i] = Math.random() * 2 - 1;
      }

      const windSource = context.createBufferSource();
      const windFilter = context.createBiquadFilter();
      windGain = context.createGain();

      windSource.buffer = noiseBuffer;
      windSource.loop = true;
      windFilter.type = "bandpass";
      windFilter.frequency.value = 400;
      windFilter.Q.value = 0.8;
      windGain.gain.value = 0;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(masterGain);

      applyEngine();
      engineOscillator.start();
      windSource.start();

      initialized = true;
      return true;
    } catch {
      failed = true;
      context = null;
      masterGain = null;
      engineOscillator = null;
      engineGain = null;
      windGain = null;
      noiseBuffer = null;
      return false;
    }
  }

  function playTone(frequency, startTime, duration, peakGain) {
    if (!initialized || failed || !context || !masterGain) {
      return;
    }

    try {
      const oscillator = context.createOscillator();
      const gainNode = context.createGain();
      const gain = gainNode.gain;

      oscillator.type = "sine";
      oscillator.frequency.value = frequency;

      gain.setValueAtTime(0, startTime);
      gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
      gain.linearRampToValueAtTime(0, startTime + duration);

      oscillator.connect(gainNode);
      gainNode.connect(masterGain);
      oscillator.start(startTime);
      oscillator.stop(startTime + duration + 0.01);
    } catch {
      // Ignore audio scheduling failures.
    }
  }

  return {
    resume() {
      if (!initialize() || failed || !context) {
        return;
      }

      try {
        if (context.state === "suspended") {
          const result = context.resume();
          if (result && typeof result.catch === "function") {
            return result.catch(() => {});
          }
          return result;
        }
      } catch {
        // Resume can fail when audio is unavailable or blocked.
      }
    },

    setMuted(value) {
      if (failed) return;

      muted = Boolean(value);

      if (masterGain && context) {
        try {
          masterGain.gain.value = muted ? 0 : 1;
        } catch {
          // Ignore unavailable or invalid audio parameters.
        }
      }

      applyEngine();
    },

    engine(speed01, storm01) {
      if (failed) return;

      engineSpeed = clamp01(speed01);
      stormLevel = clamp01(storm01);
      applyEngine();
    },

    beep() {
      if (!initialized || failed || !context) return;

      const now = context.currentTime;
      playTone(880, now, 0.07, 0.08);
      playTone(1320, now + 0.08, 0.07, 0.08);
    },

    chime() {
      if (!initialized || failed || !context) return;

      const now = context.currentTime;
      playTone(523, now, 0.12, 0.1);
      playTone(659, now + 0.09, 0.12, 0.1);
      playTone(784, now + 0.18, 0.12, 0.1);
    },

    stormStart() {
      if (!initialized || failed || !context || !noiseBuffer || !masterGain) {
        return;
      }

      try {
        const source = context.createBufferSource();
        const filter = context.createBiquadFilter();
        const gainNode = context.createGain();
        const now = context.currentTime;

        source.buffer = noiseBuffer;
        filter.type = "lowpass";
        filter.frequency.value = 350;
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(0.15, now + 0.6);
        gainNode.gain.linearRampToValueAtTime(0, now + 1.2);

        source.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(masterGain);
        source.start(now);
        source.stop(now + 1.2);
      } catch {
        // Ignore audio scheduling failures.
      }
    },

    click() {
      if (!initialized || failed || !context) return;

      playTone(1200, context.currentTime, 0.04, 0.07);
    }
  };
}
