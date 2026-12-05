// main.js — the entrypoint. It reads the URL (a ?shot= name stages one
// frozen frame for the screenshots; no query means the live game), builds
// the world, the renderer, the HUD, the input and the sound, and runs the
// frame loop: actions in, world stepped, mission events turned into sound
// cues, HUD mirrored, frame drawn.
import { createTerrain } from './terrain.js';
import { createWorld } from './world.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import {
  createInput,
  ACTION_SCAN,
  ACTION_PAUSE,
  ACTION_CONFIRM,
  ACTION_MAP,
  ACTION_MUTE,
} from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import {
  EVENT_SCAN,
  EVENT_COMPLETE,
  EVENT_OVER,
  EVENT_STORM,
} from './mission.js';

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') ?? '7', 10) || 7;
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const terrain = createTerrain(seed);
const world = createWorld(seed);
const renderer = createRenderer(canvas, terrain, seed);
const hud = createHud();
const input = createInput(canvas);
const audio = createAudio();

let screen = 'title';
let mapOpen = false;
let muted = false;
let prevScan = null;
let last = performance.now();

const muteButton = document.getElementById('muteBtn');
if (muteButton) {
  muteButton.addEventListener('click', () => {
    muted = !muted;
    audio.setMuted(muted);
    audio.resume();
  });
}

function flipMute() {
  muted = !muted;
  audio.setMuted(muted);
  audio.resume();
}

function startMission() {
  audio.resume();
  audio.click();
  screen = 'play';
}

function backToTitle() {
  world.reset();
  mapOpen = false;
  prevScan = null;
  screen = 'title';
}

// One live frame: read the queued actions, step the world, turn mission
// events into sound, mirror the state onto the HUD, draw the frame.
function frame(now) {
  // Cap the step so a stalled frame (a slow device, a tab switch) never
  // jumps the physics forward by seconds at once. A tenth of a second is
  // the largest step the driving model stays smooth at.
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  const actions = input.takeActions();

  if (screen === 'title') {
    if (actions & ACTION_CONFIRM) startMission();
  } else if (screen === 'paused') {
    if (actions & ACTION_PAUSE) screen = 'play';
    if (actions & ACTION_MUTE) flipMute();
  } else if (screen === 'over' || screen === 'complete') {
    if (actions & ACTION_CONFIRM) backToTitle();
    if (actions & ACTION_MUTE) flipMute();
  } else {
    if (actions & ACTION_PAUSE) {
      screen = 'paused';
    } else {
      if (actions & ACTION_MAP) mapOpen = !mapOpen;
      if (actions & ACTION_MUTE) flipMute();

      const drive = input.direction();
      const events = world.step(dt, {
        throttle: drive.throttle,
        steer: drive.steer,
        brake: drive.brake,
        scan: Boolean(actions & ACTION_SCAN),
      });

      const state = world.state;
      if (state.scan && !prevScan) audio.scanStart();
      prevScan = state.scan;
      if (events & EVENT_SCAN) audio.scanDone();
      if (events & EVENT_STORM) audio.stormStart();
      if (events & EVENT_COMPLETE) {
        audio.complete();
        screen = 'complete';
      } else if (events & EVENT_OVER) {
        audio.over();
        screen = 'over';
      }

      audio.update(state.rover.speed, Boolean(state.scan), state.storm.strength);
    }
  }

  const state = world.state;
  const cam =
    screen === 'title'
      ? { mode: 'orbit' }
      : mapOpen
        ? { mode: 'top' }
        : { mode: 'chase' };
  hud.update(state, screen, { mapOpen, muted });
  if (mapOpen) hud.drawMap(state);
  renderer.draw(state, screen, cam, screen === 'play' ? dt : 0);
  requestAnimationFrame(frame);
}

if (shotName) {
  // Frozen frame for the screenshots: stage the scene, draw it once, and
  // tell the screenshot driver the frame is ready.
  stageShot(shotName, world, renderer, hud);
  document.title = 'ARUNIKA — READY';
} else {
  requestAnimationFrame(frame);
}
