import { nearestSite, formatClock } from './mission.js';
import { SITE_RADIUS } from './terrain.js';

// The 2D layer: mission clock, resource bars, survey log, scan progress,
// storm banner, the overlays and the survey map. It only mirrors the world
// state onto the DOM — no game rules live here.
export function createHud() {
  const nodes = {
    shell: document.getElementById('hud'),
    timepiece: document.getElementById('clock'),
    sampleCount: document.getElementById('samples'),
    juiceBar: document.getElementById('energyFill'),
    juiceLabel: document.getElementById('energyText'),
    airBar: document.getElementById('o2Fill'),
    airLabel: document.getElementById('o2Text'),
    speedo: document.getElementById('speedText'),
    logList: document.getElementById('logList'),
    scanHint: document.getElementById('prompt'),
    scanBox: document.getElementById('scanWrap'),
    scanBar: document.getElementById('scanFill'),
    scanTag: document.getElementById('scanLabel'),
    stormFlag: document.getElementById('stormBanner'),
    titleCard: document.getElementById('titleScreen'),
    pauseCard: document.getElementById('pauseScreen'),
    overCard: document.getElementById('overScreen'),
    overHead: document.getElementById('overTitle'),
    overBody: document.getElementById('overText'),
    mapCard: document.getElementById('mapOverlay'),
    mapSheet: document.getElementById('mapCanvas'),
    muteKey: document.getElementById('muteBtn'),
  };

  let seenLog = -1;

  // Ground colours for the survey map, from low ground to high ground.
  function hexChannels(hex) {
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
  }
  const groundRamp = ['#6b4a3a', '#8a5f3c', '#c9a37e'].map(hexChannels);

  // Blend two RGB triples and return a CSS colour string.
  function blend(from, to, share) {
    const mixed = from.map((value, i) => Math.round(value + (to[i] - value) * share));
    return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
  }

  // A height's colour on the map ramp: low ground blends toward the middle
  // colour, high ground toward the top colour.
  function shadeFor(height, low, high) {
    const span = high - low;
    const share = span > 0 ? (height - low) / span : 0.5;
    if (share <= 0.5) return blend(groundRamp[0], groundRamp[1], share * 2);
    return blend(groundRamp[1], groundRamp[2], (share - 0.5) * 2);
  }

  // Pull an {x, z} pair out of a mesh, a site, or a plain position object.
  function flat(thing) {
    const pos = thing?.position ?? thing;
    return { x: Number(pos?.x) || 0, z: Number(pos?.z) || 0 };
  }

  // The world stores scanned flags as state.scanned[site.id - 1].
  function done(state, site) {
    return state?.scanned?.[site.id - 1] === true;
  }

  // Show or hide a panel. The stylesheet hides overlays with the .hidden
  // class (display:none !important), which an inline style cannot beat, so
  // flip the class itself and clear any inline display value.
  function flip(el, show) {
    if (el) {
      el.classList.toggle('hidden', !show);
      el.style.display = '';
    }
  }

  function showMute(muted) {
    if (nodes.muteKey) nodes.muteKey.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  }

  // Paint the 2D survey map: a height-shaded ground, the eight sites, the
  // base pad, the rover arrow, a north arrow and the legend. The canvas is
  // 520 by 520 and the world is 400 by 400, centred on the base.
  function paintMap(state) {
    const sheet = nodes.mapSheet;
    if (!sheet) return;
    if (sheet.width !== 520) sheet.width = 520;
    if (sheet.height !== 520) sheet.height = 520;
    const ink = sheet.getContext('2d');
    if (!ink) return;

    const size = 520;
    const cells = 65;
    const cell = size / cells;
    const span = 400;
    const edge = -200;
    const ground = state.terrain;
    const heights = new Array(cells * cells);
    let low = Infinity;
    let high = -Infinity;

    for (let n = 0; n < cells * cells; n += 1) {
      const row = Math.floor(n / cells);
      const col = n % cells;
      const wx = edge + ((col + 0.5) / cells) * span;
      const wz = edge + ((row + 0.5) / cells) * span;
      const h = Number(ground?.heightAt?.(wx, wz, state.seed)) || 0;
      heights[n] = h;
      if (h < low) low = h;
      if (h > high) high = h;
    }

    ink.fillStyle = '#14100e';
    ink.fillRect(0, 0, size, size);

    for (let n = 0; n < cells * cells; n += 1) {
      const row = Math.floor(n / cells);
      const col = n % cells;
      ink.fillStyle = shadeFor(heights[n], low, high);
      ink.fillRect(col * cell, row * cell, cell, cell);
    }

    const project = (p) => ({
      x: ((p.x + 200) / span) * size,
      y: ((200 - p.z) / span) * size,
    });

    const sites = Array.isArray(state.terrain?.sites) ? state.terrain.sites : [];
    const roverAt = flat(state.rover);
    const roverDot = project(roverAt);

    // Ring the nearest site that still needs a scan, pulsing gently.
    let next = null;
    let nextFar = Infinity;
    for (const site of sites) {
      if (done(state, site)) continue;
      const at = flat(site);
      const far = Math.hypot(at.x - roverAt.x, at.z - roverAt.z);
      if (far < nextFar) {
        nextFar = far;
        next = at;
      }
    }

    if (next) {
      const at = project(next);
      const pulse = 10 + Math.sin(Date.now() / 300) * 2;
      ink.beginPath();
      ink.arc(at.x, at.y, pulse, 0, Math.PI * 2);
      ink.strokeStyle = '#ffb03c';
      ink.lineWidth = 2;
      ink.stroke();
    }

    // One numbered dot per site: amber while unscanned, green once surveyed.
    sites.forEach((site, i) => {
      const at = project(flat(site));
      ink.beginPath();
      ink.arc(at.x, at.y, 7, 0, Math.PI * 2);
      ink.fillStyle = done(state, site) ? '#39d98a' : '#ffb03c';
      ink.fill();
      ink.fillStyle = '#211810';
      ink.font = 'bold 9px sans-serif';
      ink.textAlign = 'center';
      ink.textBaseline = 'middle';
      ink.fillText(String(i + 1), at.x, at.y);
    });

    // The base pad: a white square with its label above it.
    const home = project({ x: 0, z: 0 });
    ink.fillStyle = '#ffffff';
    ink.fillRect(home.x - 5, home.y - 5, 10, 10);
    ink.font = 'bold 10px sans-serif';
    ink.textAlign = 'center';
    ink.textBaseline = 'bottom';
    ink.fillText('BASE', home.x, home.y - 7);

    // The rover: an orange arrow pointing along its heading.
    const bearing = Number(state.rover?.heading ?? state.rover?.rotation?.y) || 0;
    ink.save();
    ink.translate(roverDot.x, roverDot.y);
    ink.rotate(bearing);
    ink.beginPath();
    ink.moveTo(0, -10);
    ink.lineTo(7, 8);
    ink.lineTo(0, 5);
    ink.lineTo(-7, 8);
    ink.closePath();
    ink.fillStyle = '#ff7a24';
    ink.fill();
    ink.restore();

    // North arrow in the top-right corner.
    ink.fillStyle = '#ffffff';
    ink.strokeStyle = '#ffffff';
    ink.lineWidth = 2;
    ink.font = 'bold 14px sans-serif';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.fillText('N', 493, 24);
    ink.beginPath();
    ink.moveTo(493, 43);
    ink.lineTo(493, 30);
    ink.lineTo(489, 35);
    ink.moveTo(493, 30);
    ink.lineTo(497, 35);
    ink.stroke();

    // Legend along the bottom edge.
    ink.textBaseline = 'middle';
    ink.textAlign = 'left';
    ink.font = '10px sans-serif';

    ink.beginPath();
    ink.arc(20, 498, 5, 0, Math.PI * 2);
    ink.fillStyle = '#ffb03c';
    ink.fill();
    ink.fillStyle = '#ffffff';
    ink.fillText('UNSCANNED', 30, 498);

    ink.beginPath();
    ink.arc(175, 498, 5, 0, Math.PI * 2);
    ink.fillStyle = '#39d98a';
    ink.fill();
    ink.fillStyle = '#ffffff';
    ink.fillText('SURVEYED', 185, 498);

    ink.save();
    ink.translate(330, 498);
    ink.beginPath();
    ink.moveTo(0, -6);
    ink.lineTo(5, 5);
    ink.lineTo(-5, 5);
    ink.closePath();
    ink.fillStyle = '#ff7a24';
    ink.fill();
    ink.restore();
    ink.fillStyle = '#ffffff';
    ink.fillText('ROVER', 340, 498);
  }

  // Mirror the world state onto the HUD for one frame. `opts` carries the
  // map-open flag and the mute flag from the main loop.
  function refresh(state, screen, opts = {}) {
    const mapShown = Boolean(opts.mapOpen);

    if (nodes.timepiece) {
      nodes.timepiece.textContent = `${formatClock(state.time)} / 04:00`;
    }
    if (nodes.sampleCount) {
      nodes.sampleCount.textContent = `SAMPLES ${state.samples}/8`;
    }

    const juice = Number(state.energy) || 0;
    if (nodes.juiceBar) {
      nodes.juiceBar.style.width = `${juice}%`;
      nodes.juiceBar.style.background = juice > 50 ? '#7fd08a' : juice >= 20 ? '#ffb03c' : '#ff5a3c';
    }
    if (nodes.juiceLabel) {
      nodes.juiceLabel.textContent = `ENERGY ${Math.round(juice)}%`;
    }

    const air = Number(state.o2) || 0;
    if (nodes.airBar) {
      nodes.airBar.style.width = `${air}%`;
      nodes.airBar.style.background = '#7fc8ff';
    }
    if (nodes.airLabel) {
      nodes.airLabel.textContent = `O2 ${Math.round(air)}%`;
    }

    if (nodes.speedo) {
      const road = Number(state.rover?.speed) || 0;
      nodes.speedo.textContent = `${(Math.abs(road) * 3.6).toFixed(0)} km/h`;
    }

    // The log only rebuilds when an entry was added, so it never flickers.
    const entries = Array.isArray(state.log) ? state.log : [];
    if (entries.length !== seenLog) {
      if (nodes.logList) {
        nodes.logList.textContent = '';
        for (const entry of entries.slice(-6)) {
          const line = document.createElement('li');
          line.textContent = `[${formatClock(entry.t)}] ${entry.text}`;
          nodes.logList.appendChild(line);
        }
      }
      seenLog = entries.length;
    }

    // The "press E to scan" hint only appears near an unscanned site.
    let hint = false;
    if (screen === 'play' && !mapShown) {
      const near = nearestSite(state);
      if (near) {
        hint = true;
        if (nodes.scanHint) {
          nodes.scanHint.textContent = `E – SCAN ${near.site.name} (${near.dist.toFixed(0)}m)`;
        }
      }
    }
    flip(nodes.scanHint, hint);

    // The scan progress bar follows the active scan, if there is one.
    const scan = state.scan;
    flip(nodes.scanBox, Boolean(scan));
    if (scan) {
      if (nodes.scanBar) nodes.scanBar.style.width = `${scan.progress * 100}%`;
      if (nodes.scanTag) {
        const label = scan.siteName ?? scan.site?.name ?? scan.name ?? '';
        nodes.scanTag.textContent = `SCANNING ${label}…`;
      }
    }

    const stormy = Number(state.storm?.strength) > 0.25;
    flip(nodes.stormFlag, stormy);
    if (stormy && nodes.stormFlag) {
      nodes.stormFlag.textContent = 'DUST STORM – visibility low';
    }

    flip(nodes.titleCard, screen === 'title');
    flip(nodes.pauseCard, screen === 'paused');

    const finished = screen === 'over' || screen === 'complete';
    flip(nodes.overCard, finished);
    if (finished) {
      const won = screen === 'complete';
      if (nodes.overHead) {
        nodes.overHead.textContent = won ? 'MISSION COMPLETE' : 'MISSION OVER';
      }
      if (nodes.overBody) {
        nodes.overBody.textContent = won
          ? 'All 8 samples secured. Planet Nusa surveyed.'
          : state.o2 <= 0
            ? 'Oxygen depleted.'
            : `Time expired: ${state.samples}/8 samples secured.`;
      }
    }

    flip(nodes.mapCard, mapShown);
    showMute(opts.muted);
  }

  return { update: refresh, drawMap: paintMap, setMuted: showMute };
}
