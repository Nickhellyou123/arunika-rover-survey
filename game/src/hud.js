import { formatClock, nearestSite } from './mission.js';
import { SITE_RADIUS } from './terrain.js';

export function createHud() {
  const elements = {
    hud: document.getElementById('hud'),
    clock: document.getElementById('clock'),
    samples: document.getElementById('samples'),
    energyFill: document.getElementById('energyFill'),
    energyText: document.getElementById('energyText'),
    o2Fill: document.getElementById('o2Fill'),
    o2Text: document.getElementById('o2Text'),
    speedText: document.getElementById('speedText'),
    logList: document.getElementById('logList'),
    prompt: document.getElementById('prompt'),
    scanWrap: document.getElementById('scanWrap'),
    scanFill: document.getElementById('scanFill'),
    scanLabel: document.getElementById('scanLabel'),
    stormBanner: document.getElementById('stormBanner'),
    titleScreen: document.getElementById('titleScreen'),
    pauseScreen: document.getElementById('pauseScreen'),
    overScreen: document.getElementById('overScreen'),
    overTitle: document.getElementById('overTitle'),
    overText: document.getElementById('overText'),
    mapOverlay: document.getElementById('mapOverlay'),
    mapCanvas: document.getElementById('mapCanvas'),
    muteBtn: document.getElementById('muteBtn'),
  };

  let lastLogLength = -1;

  function setVisible(element, visible) {
    // index.html hides overlays with the .hidden class (display:none
    // !important), which an inline style cannot override — so toggle the
    // class itself and clear any inline display.
    if (element) {
      element.classList.toggle('hidden', !visible);
      element.style.display = '';
    }
  }

  function setMuted(muted) {
    if (elements.muteBtn) {
      elements.muteBtn.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    }
  }

  function getXZ(object) {
    const position = object?.position ?? object;
    return {
      x: Number(position?.x) || 0,
      z: Number(position?.z) || 0,
    };
  }

  // The world keeps scanned flags as state.scanned[site.id - 1].
  function isScanned(state, site) {
    return state?.scanned?.[site.id - 1] === true;
  }

  function hexToRgb(hex) {
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
  }

  const terrainColors = [
    hexToRgb('#6b4a3a'),
    hexToRgb('#8a5f3c'),
    hexToRgb('#c9a37e'),
  ];

  function mixColor(from, to, amount) {
    const channels = from.map((value, index) =>
      Math.round(value + (to[index] - value) * amount)
    );
    return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
  }

  function colorForHeight(height, minHeight, maxHeight) {
    const range = maxHeight - minHeight;
    const amount = range > 0 ? (height - minHeight) / range : 0.5;

    if (amount <= 0.5) {
      return mixColor(terrainColors[0], terrainColors[1], amount * 2);
    }

    return mixColor(terrainColors[1], terrainColors[2], (amount - 0.5) * 2);
  }

  function drawMap(state) {
    const canvas = elements.mapCanvas;
    if (!canvas) return;

    if (canvas.width !== 520) canvas.width = 520;
    if (canvas.height !== 520) canvas.height = 520;

    const context = canvas.getContext('2d');
    if (!context) return;

    const size = 520;
    const gridSize = 65;
    const cellSize = size / gridSize;
    const worldSize = 400;
    const worldMin = -200;
    const terrain = state.terrain;
    const heights = new Array(gridSize * gridSize);

    let minHeight = Infinity;
    let maxHeight = -Infinity;

    for (let row = 0; row < gridSize; row += 1) {
      for (let column = 0; column < gridSize; column += 1) {
        const worldX = worldMin + ((column + 0.5) / gridSize) * worldSize;
        const worldZ = worldMin + ((row + 0.5) / gridSize) * worldSize;
        const height = Number(terrain?.heightAt?.(worldX, worldZ, state.seed)) || 0;
        const index = row * gridSize + column;

        heights[index] = height;
        minHeight = Math.min(minHeight, height);
        maxHeight = Math.max(maxHeight, height);
      }
    }

    context.fillStyle = '#14100e';
    context.fillRect(0, 0, size, size);

    for (let row = 0; row < gridSize; row += 1) {
      for (let column = 0; column < gridSize; column += 1) {
        const height = heights[row * gridSize + column];
        context.fillStyle = colorForHeight(height, minHeight, maxHeight);
        context.fillRect(
          column * cellSize,
          row * cellSize,
          cellSize,
          cellSize
        );
      }
    }

    const toCanvas = ({ x, z }) => ({
      x: ((x + 200) / worldSize) * size,
      y: ((200 - z) / worldSize) * size,
    });

    const sites = Array.isArray(state.terrain?.sites) ? state.terrain.sites : [];
    const roverPosition = getXZ(state.rover);
    const roverCanvasPosition = toCanvas(roverPosition);

    let nearestUnscanned = null;
    let nearestDistance = Infinity;

    for (const site of sites) {
      if (isScanned(state, site)) continue;

      const position = getXZ(site);
      const distance = Math.hypot(
        position.x - roverPosition.x,
        position.z - roverPosition.z
      );

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestUnscanned = position;
      }
    }

    if (nearestUnscanned) {
      const position = toCanvas(nearestUnscanned);
      const pulse = 10 + Math.sin(Date.now() / 300) * 2;

      context.beginPath();
      context.arc(position.x, position.y, pulse, 0, Math.PI * 2);
      context.strokeStyle = '#ffb03c';
      context.lineWidth = 2;
      context.stroke();
    }

    sites.forEach((site, index) => {
      const position = toCanvas(getXZ(site));

      context.beginPath();
      context.arc(position.x, position.y, 7, 0, Math.PI * 2);
      context.fillStyle = isScanned(state, site) ? '#39d98a' : '#ffb03c';
      context.fill();

      context.fillStyle = '#211810';
      context.font = 'bold 9px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(index + 1), position.x, position.y);
    });

    const basePosition = toCanvas({ x: 0, z: 0 });
    context.fillStyle = '#ffffff';
    context.fillRect(basePosition.x - 5, basePosition.y - 5, 10, 10);
    context.font = 'bold 10px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'bottom';
    context.fillText('BASE', basePosition.x, basePosition.y - 7);

    const heading =
      Number(state.rover?.heading ?? state.rover?.rotation?.y) || 0;

    context.save();
    context.translate(roverCanvasPosition.x, roverCanvasPosition.y);
    context.rotate(heading);
    context.beginPath();
    context.moveTo(0, -10);
    context.lineTo(7, 8);
    context.lineTo(0, 5);
    context.lineTo(-7, 8);
    context.closePath();
    context.fillStyle = '#ff7a24';
    context.fill();
    context.restore();

    context.fillStyle = '#ffffff';
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2;
    context.font = 'bold 14px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('N', 493, 24);
    context.beginPath();
    context.moveTo(493, 43);
    context.lineTo(493, 30);
    context.lineTo(489, 35);
    context.moveTo(493, 30);
    context.lineTo(497, 35);
    context.stroke();

    context.textBaseline = 'middle';
    context.textAlign = 'left';
    context.font = '10px sans-serif';

    context.beginPath();
    context.arc(20, 498, 5, 0, Math.PI * 2);
    context.fillStyle = '#ffb03c';
    context.fill();
    context.fillStyle = '#ffffff';
    context.fillText('UNSCANNED', 30, 498);

    context.beginPath();
    context.arc(175, 498, 5, 0, Math.PI * 2);
    context.fillStyle = '#39d98a';
    context.fill();
    context.fillStyle = '#ffffff';
    context.fillText('SURVEYED', 185, 498);

    context.save();
    context.translate(330, 498);
    context.beginPath();
    context.moveTo(0, -6);
    context.lineTo(5, 5);
    context.lineTo(-5, 5);
    context.closePath();
    context.fillStyle = '#ff7a24';
    context.fill();
    context.restore();
    context.fillStyle = '#ffffff';
    context.fillText('ROVER', 340, 498);
  }

  function update(state, screen, opts = {}) {
    const mapOpen = Boolean(opts.mapOpen);

    if (elements.clock) {
      elements.clock.textContent = `${formatClock(state.time)} / 04:00`;
    }

    if (elements.samples) {
      elements.samples.textContent = `SAMPLES ${state.samples}/8`;
    }

    const energy = Number(state.energy) || 0;
    if (elements.energyFill) {
      elements.energyFill.style.width = `${energy}%`;
      elements.energyFill.style.background =
        energy > 50 ? '#7fd08a' : energy >= 20 ? '#ffb03c' : '#ff5a3c';
    }
    if (elements.energyText) {
      elements.energyText.textContent = `ENERGY ${Math.round(energy)}%`;
    }

    const o2 = Number(state.o2) || 0;
    if (elements.o2Fill) {
      elements.o2Fill.style.width = `${o2}%`;
      elements.o2Fill.style.background = '#7fc8ff';
    }
    if (elements.o2Text) {
      elements.o2Text.textContent = `O2 ${Math.round(o2)}%`;
    }

    if (elements.speedText) {
      const speed = Number(state.rover?.speed) || 0;
      elements.speedText.textContent = `${(Math.abs(speed) * 3.6).toFixed(0)} km/h`;
    }

    const log = Array.isArray(state.log) ? state.log : [];
    if (log.length !== lastLogLength) {
      if (elements.logList) {
        elements.logList.textContent = '';

        for (const entry of log.slice(-6)) {
          const item = document.createElement('li');
          item.textContent = `[${formatClock(entry.t)}] ${entry.text}`;
          elements.logList.appendChild(item);
        }
      }

      lastLogLength = log.length;
    }

    let showPrompt = false;
    if (screen === 'play' && !mapOpen) {
      const near = nearestSite(state);

      if (near) {
        showPrompt = true;
        if (elements.prompt) {
          elements.prompt.textContent =
            `E – SCAN ${near.site.name} (${near.dist.toFixed(0)}m)`;
        }
      }
    }
    setVisible(elements.prompt, showPrompt);

    const scan = state.scan;
    setVisible(elements.scanWrap, Boolean(scan));
    if (scan) {
      if (elements.scanFill) {
        elements.scanFill.style.width = `${scan.progress * 100}%`;
      }
      if (elements.scanLabel) {
        const siteName =
          scan.siteName ?? scan.site?.name ?? scan.name ?? '';
        elements.scanLabel.textContent = `SCANNING ${siteName}…`;
      }
    }

    const stormActive = Number(state.storm?.strength) > 0.25;
    setVisible(elements.stormBanner, stormActive);
    if (stormActive && elements.stormBanner) {
      elements.stormBanner.textContent = 'DUST STORM – visibility low';
    }

    setVisible(elements.titleScreen, screen === 'title');
    setVisible(elements.pauseScreen, screen === 'paused');

    const missionOver = screen === 'over' || screen === 'complete';
    setVisible(elements.overScreen, missionOver);
    if (missionOver) {
      const complete = screen === 'complete';
      if (elements.overTitle) {
        elements.overTitle.textContent = complete
          ? 'MISSION COMPLETE'
          : 'MISSION OVER';
      }
      if (elements.overText) {
        elements.overText.textContent = complete
          ? 'All 8 samples secured. Planet Nusa surveyed.'
          : state.o2 <= 0
            ? 'Oxygen depleted.'
            : `Time expired: ${state.samples}/8 samples secured.`;
      }
    }

    setVisible(elements.mapOverlay, mapOpen);
    setMuted(opts.muted);
  }

  return { update, drawMap, setMuted };
}
