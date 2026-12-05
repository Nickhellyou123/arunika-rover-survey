// ===== input.js =====
export const ACTION_SCAN = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CONFIRM = 4;
export const ACTION_MAP = 8;
export const ACTION_MUTE = 16;

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let enabled = true;

  const trackedCodes = new Set([
    "KeyW", "ArrowUp",
    "KeyS", "ArrowDown",
    "KeyA", "ArrowLeft",
    "KeyD", "ArrowRight",
    "Space", "KeyE", "KeyP", "Escape", "Enter", "KeyM", "KeyN"
  ]);

  function handleKeyDown(event) {
    if (event.code === "Space" && enabled) {
      event.preventDefault();
    }

    if (!enabled || !trackedCodes.has(event.code) || event.repeat || held.has(event.code)) {
      return;
    }

    held.add(event.code);

    switch (event.code) {
      case "KeyE":
        actions |= ACTION_SCAN;
        break;
      case "KeyP":
      case "Escape":
        actions |= ACTION_PAUSE;
        break;
      case "Enter":
        actions |= ACTION_CONFIRM;
        break;
      case "KeyM":
        actions |= ACTION_MAP;
        break;
      case "KeyN":
        actions |= ACTION_MUTE;
        break;
    }
  }

  function handleKeyUp(event) {
    held.delete(event.code);
  }

  function queueConfirm() {
    if (enabled) {
      actions |= ACTION_CONFIRM;
    }
  }

  if (typeof window !== "undefined") {
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
  }

  if (canvas && typeof canvas.addEventListener === "function") {
    canvas.addEventListener("mousedown", queueConfirm);
    canvas.addEventListener("touchstart", queueConfirm, { passive: true });
  }

  return {
    direction() {
      if (!enabled) {
        return { throttle: 0, steer: 0, brake: false };
      }

      let throttle = 0;
      let steer = 0;

      if (held.has("KeyW")) throttle += 1;
      if (held.has("ArrowUp")) throttle += 1;
      if (held.has("KeyS")) throttle -= 1;
      if (held.has("ArrowDown")) throttle -= 1;

      if (held.has("KeyD")) steer += 1;
      if (held.has("ArrowRight")) steer += 1;
      if (held.has("KeyA")) steer -= 1;
      if (held.has("ArrowLeft")) steer -= 1;

      return {
        throttle: Math.max(-1, Math.min(1, throttle)),
        steer: Math.max(-1, Math.min(1, steer)),
        brake: held.has("Space")
      };
    },

    takeActions() {
      const queued = actions;
      actions = 0;
      return queued;
    },

    setEnabled(value) {
      enabled = Boolean(value);
      if (!enabled) {
        held.clear();
        actions = 0;
      }
    }
  };
}
