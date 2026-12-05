import { createWorld, STEP, EVENT_HIT } from './world.js';
import {
  EVENT_SCAN,
  EVENT_COMPLETE,
  EVENT_OVER,
  EVENT_STORM
} from './mission.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import {
  createInput,
  ACTION_SCAN,
  ACTION_PAUSE,
  ACTION_CONFIRM,
  ACTION_MAP,
  ACTION_MUTE
} from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

function boot() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seedParam = parseInt(params.get('seed') ?? '', 10);
  const seed = Number.isInteger(seedParam) ? seedParam : 7;

  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const world = createWorld(seed);

  let renderer;
  try {
    renderer = createRenderer(canvas, world.state.terrain, seed);
  } catch {
    status.textContent = 'WebGL is not available in this browser.';
    return;
  }

  const hud = createHud();
  const input = createInput(canvas);
  const audio = createAudio();

  function runShot(name) {
    const staged = stageShot(name, world, renderer, hud);
    let paints = 0;

    function paint() {
      renderer.draw(world.state, 'play', staged.cam, 0);
      paints += 1;

      if (paints < 2) {
        requestAnimationFrame(paint);
      } else {
        document.title = 'ARUNIKA — READY';
        window.__shotReady = true;
      }
    }

    requestAnimationFrame(paint);
  }

  function runGame() {
    let screen = 'title';
    let best = 0;
    let accumulator = 0;
    let last = performance.now();
    let mapOpen = false;
    let muted = false;
    let mapFrameCount = 0;

    try {
      const savedBest = parseInt(window.localStorage.getItem('arunika-best') ?? '', 10);
      if (Number.isInteger(savedBest) && savedBest >= 0) best = savedBest;
    } catch {
      // Storage may be unavailable.
    }

    function announce(msg) {
      status.textContent = msg;
    }

    function saveBest() {
      try {
        window.localStorage.setItem('arunika-best', String(best));
      } catch {
        // Storage may be unavailable.
      }
    }

    function startGame() {
      world.reset();
      accumulator = 0;
      screen = 'play';
      mapOpen = false;
      mapFrameCount = 0;
      announce('Playing. Survey 8 sites before your oxygen runs out.');
    }

    function endGame(complete) {
      screen = complete ? 'complete' : 'over';

      if (complete) {
        best = Math.max(best, world.state.samples);
        saveBest();
      }

      announce(
        complete
          ? 'Mission complete. All 8 samples secured.'
          : `Mission over. ${world.state.samples} of 8 samples secured.`
      );
    }

    function step(scanPulse) {
      if (screen === 'title') {
        world.step(STEP, {
          throttle: 0,
          steer: 0,
          brake: false,
          scan: false
        });
        return;
      }

      if (screen !== 'play' || mapOpen) return;

      const dir = input.direction();
      const events = world.step(STEP, {
        throttle: dir.throttle,
        steer: dir.steer,
        brake: dir.brake,
        scan: scanPulse
      });

      if (events & EVENT_SCAN) audio.chime();
      if (events & EVENT_HIT) audio.beep();
      if (events & EVENT_STORM) audio.stormStart();
      if (events & EVENT_COMPLETE) {
        endGame(true);
      } else if (events & EVENT_OVER) {
        endGame(false);
      }
    }

    function frame(now) {
      requestAnimationFrame(frame);

      const elapsed = Math.max(0, (now - last) / 1000);
      const dt = Math.min(elapsed, 0.25);
      accumulator += dt;
      last = now;

      const actions = input.takeActions();
      const scanPulse = (actions & ACTION_SCAN) !== 0;

      if (
        (actions & ACTION_CONFIRM) &&
        (screen === 'title' || screen === 'over' || screen === 'complete')
      ) {
        audio.resume();
        audio.click();
        startGame();
      }

      if (actions & ACTION_PAUSE) {
        if (screen === 'play') {
          screen = 'paused';
          announce('Paused.');
        } else if (screen === 'paused') {
          screen = 'play';
          announce('Playing.');
        }
      }

      if ((actions & ACTION_MAP) && screen === 'play') {
        mapOpen = !mapOpen;
        mapFrameCount = 0;
        if (mapOpen) hud.drawMap(world.state);
      }

      if (actions & ACTION_MUTE) {
        muted = !muted;
        audio.setMuted(muted);
        hud.setMuted(muted);
      }

      while (accumulator >= STEP && (screen === 'title' || screen === 'play')) {
        step(scanPulse);
        accumulator -= STEP;
      }

      if (screen === 'paused' || screen === 'over' || screen === 'complete') {
        accumulator = 0;
      }

      const roverSpeed = Number(
        world.state.rover?.speed ?? world.state.speed ?? 0
      );
      const stormStrength = Number(world.state.storm?.strength ?? 0);
      audio.engine(
        screen === 'play' && Number.isFinite(roverSpeed)
          ? Math.abs(roverSpeed) / 14
          : 0,
        Number.isFinite(stormStrength) ? stormStrength : 0
      );

      if (mapOpen) {
        mapFrameCount += 1;
        if (mapFrameCount >= 10) {
          hud.drawMap(world.state);
          mapFrameCount = 0;
        }
      }

      let cam = screen === 'title' ? { mode: 'orbit' } : { mode: 'chase' };
      if (mapOpen) cam = { mode: 'top' };

      renderer.draw(world.state, screen, cam, dt);
      hud.update(world.state, screen, { mapOpen, muted });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && screen === 'play') {
        screen = 'paused';
        announce('Paused.');
      }
    });

    announce('ARUNIKA. Press Enter or click to start.');
    requestAnimationFrame(frame);
  }

  if (shot) {
    runShot(shot);
  } else {
    runGame();
  }
}

boot();
