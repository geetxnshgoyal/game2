const MAP_SIZE = 11;
const REQUIRED_RELICS = 3;
const MAX_LOG = 14;

const TILE_TYPES = {
  WASTE: "waste",
  CAMP: "camp",
  RUIN: "ruin",
  SUPPLY: "supply",
  SURVIVOR: "survivor",
  HAZARD: "hazard",
  SHRINE: "shrine",
  RELIC: "relic",
  GATE: "gate",
};

const TILE_META = {
  [TILE_TYPES.WASTE]: { label: "Wastes", icon: "", className: "tile--waste" },
  [TILE_TYPES.CAMP]: { label: "Shelter", icon: "🏕️", className: "tile--camp" },
  [TILE_TYPES.RUIN]: { label: "Ruined Lot", icon: "🏚️", className: "tile--ruin" },
  [TILE_TYPES.SUPPLY]: { label: "Supply Cache", icon: "📦", className: "tile--supply" },
  [TILE_TYPES.SURVIVOR]: { label: "Stranded Survivors", icon: "🧑‍🤝‍🧑", className: "tile--survivor" },
  [TILE_TYPES.HAZARD]: { label: "Hazard", icon: "☣️", className: "tile--hazard" },
  [TILE_TYPES.SHRINE]: { label: "Shrine", icon: "🕯️", className: "tile--shrine" },
  [TILE_TYPES.RELIC]: { label: "Relic", icon: "🔮", className: "tile--relic" },
  [TILE_TYPES.GATE]: { label: "Dawn Gate", icon: "⛩️", className: "tile--gate" },
};

const STAT_LABELS = {
  health: "Health",
  supplies: "Supplies",
  hope: "Hope",
  survivors: "Survivors",
  relics: "Relics",
};

const STAT_MAX = {
  health: 100,
  supplies: 100,
  hope: 100,
  survivors: 6,
  relics: REQUIRED_RELICS,
};

const state = {
  phase: "title",
  map: [],
  player: { x: 0, y: 0 },
  gate: { x: 0, y: 0 },
  stats: { health: 90, supplies: 55, hope: 45, survivors: 0, relics: 0 },
  turn: 1,
  log: [],
  overlay: null,
  result: null,
  statPulse: {},
  pulseTimer: null,
};

const clamp = (value, min = 0, max = 999) => Math.min(max, Math.max(min, value));
const roll = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function makeTile(type = TILE_TYPES.WASTE) {
  return { type, discovered: false, visited: false };
}

function createWorld() {
  const map = Array.from({ length: MAP_SIZE }, () =>
    Array.from({ length: MAP_SIZE }, () => makeTile(TILE_TYPES.WASTE))
  );
  const start = { x: Math.floor(MAP_SIZE / 2), y: MAP_SIZE - 2 };
  const gate = { x: MAP_SIZE - 2, y: 1 };
  map[start.y][start.x] = { ...makeTile(TILE_TYPES.CAMP), discovered: true, visited: true };
  map[gate.y][gate.x] = makeTile(TILE_TYPES.GATE);

  const placements = [
    { type: TILE_TYPES.RUIN, count: 22 },
    { type: TILE_TYPES.SUPPLY, count: 12 },
    { type: TILE_TYPES.SURVIVOR, count: 6 },
    { type: TILE_TYPES.HAZARD, count: 8 },
    { type: TILE_TYPES.SHRINE, count: 5 },
    { type: TILE_TYPES.RELIC, count: REQUIRED_RELICS + 1 },
  ];

  const blocked = new Set([`${start.x},${start.y}`, `${gate.x},${gate.y}`]);

  placements.forEach(({ type, count }) => {
    let placed = 0;
    while (placed < count) {
      const x = roll(0, MAP_SIZE - 1);
      const y = roll(0, MAP_SIZE - 1);
      const key = `${x},${y}`;
      if (blocked.has(key)) continue;
      if (map[y][x].type !== TILE_TYPES.WASTE) continue;
      map[y][x] = makeTile(type);
      blocked.add(key);
      placed += 1;
    }
  });

  return { map, start, gate };
}

function revealArea(map, cx, cy, radius = 1) {
  return map.map((row, y) =>
    row.map((tile, x) => {
      if (Math.abs(x - cx) <= radius && Math.abs(y - cy) <= radius) {
        if (!tile.discovered) {
          return { ...tile, discovered: true };
        }
      }
      return tile;
    })
  );
}

function updateTile(map, x, y, mutate) {
  return map.map((row, rowIndex) =>
    row.map((tile, colIndex) => {
      if (rowIndex === y && colIndex === x) {
        return mutate(tile);
      }
      return tile;
    })
  );
}

function markVisited(map, x, y) {
  return updateTile(map, x, y, (tile) => ({ ...tile, visited: true }));
}

function schedulePulseClear() {
  if (state.pulseTimer) clearTimeout(state.pulseTimer);
  state.pulseTimer = setTimeout(() => {
    state.statPulse = {};
    render();
  }, 900);
}

function adjustStats(effects = {}) {
  const changes = [];
  Object.entries(effects).forEach(([key, delta]) => {
    if (!delta) return;
    const before = state.stats[key] ?? 0;
    let after = before + delta;
    if (key === "survivors") after = clamp(after, 0, 12);
    if (key === "relics") after = clamp(after, 0, 6);
    if (key === "health" || key === "supplies" || key === "hope") {
      after = clamp(after, 0, 120);
    }
    state.stats[key] = after;
    changes.push({ key, delta, after });
  });

  if (changes.length) {
    changes.forEach(({ key, delta }) => {
      state.statPulse[key] = delta >= 0 ? "up" : "down";
    });
    schedulePulseClear();
  }

  return changes;
}

function appendLog(entry) {
  const enriched = {
    ...entry,
    id: `${Date.now()}-${Math.random()}`,
    turn: Math.max(state.turn, 1),
  };
  state.log.unshift(enriched);
  if (state.log.length > MAX_LOG) {
    state.log.length = MAX_LOG;
  }
}

function consumeSupplies() {
  adjustStats({ supplies: -1 });
  if (state.stats.supplies <= 0) {
    state.stats.supplies = 0;
    adjustStats({ health: -2, hope: -1 });
    appendLog({
      title: "Starvation",
      body: "Supplies have run dry. The camp grows weaker and hope flickers.",
      tone: "warning",
    });
  }
}

function beginGame() {
  const world = createWorld();
  state.map = revealArea(world.map, world.start.x, world.start.y, 2);
  state.map = markVisited(state.map, world.start.x, world.start.y);
  state.player = { ...world.start };
  state.gate = { ...world.gate };
  state.stats = { health: 90, supplies: 55, hope: 45, survivors: 0, relics: 0 };
  state.turn = 1;
  state.log = [
    {
      id: `${Date.now()}-start`,
      title: "Awakening",
      body: "You wake within the shattered sanctuary. The camp looks to you for direction.",
      tone: "neutral",
      turn: 1,
    },
  ];
  state.overlay = null;
  state.result = null;
  state.statPulse = {};
  if (state.pulseTimer) clearTimeout(state.pulseTimer);
  state.phase = "play";
  render();
}

function attemptMove(direction) {
  if (state.phase !== "play" || state.overlay || state.result) return;

  const targetX = clamp(state.player.x + direction.x, 0, MAP_SIZE - 1);
  const targetY = clamp(state.player.y + direction.y, 0, MAP_SIZE - 1);

  if (targetX === state.player.x && targetY === state.player.y) {
    appendLog({
      title: "Stormwall",
      body: "A stormwall bars the way; you cannot pass there.",
      tone: "warning",
    });
    render();
    return;
  }

  consumeSupplies();
  state.turn += 1;

  state.player = { x: targetX, y: targetY };
  state.map = revealArea(state.map, targetX, targetY, 2);
  state.map = markVisited(state.map, targetX, targetY);

  const tileRow = state.map[targetY];
  const tile = tileRow ? tileRow[targetX] : null;
  if (tile) {
    resolveTile(tile, targetX, targetY);
  }

  if (state.phase === "play" && Math.random() < 0.18) {
    const drift = roll(-2, 4);
    adjustStats({ hope: drift });
    appendLog({
      title: "Camp Murmurs",
      body:
        drift >= 0
          ? "Songs rise in the distance. Spirits lift."
          : "Rumours stir unease across the camp.",
      tone: drift >= 0 ? "positive" : "warning",
    });
  }

  if (state.phase === "play") {
    render();
  }
}

function resolveTile(tile, x, y) {
  const meta = TILE_META[tile.type] || { label: "Unknown" };

  switch (tile.type) {
    case TILE_TYPES.WASTE:
      appendLog({ title: meta.label, body: "Dust skitters across empty streets.", tone: "neutral" });
      break;
    case TILE_TYPES.CAMP:
      adjustStats({ health: 6, hope: 4 });
      appendLog({
        title: "Shelter",
        body: "The shelter mends your wounds and reminds the people you still return home.",
        tone: "positive",
      });
      break;
    case TILE_TYPES.RUIN: {
      if (tile.resolved) {
        appendLog({ title: meta.label, body: "You already ransacked these ruins.", tone: "neutral" });
        break;
      }
      const findSalvage = Math.random() < 0.6;
      if (findSalvage) {
        const salvage = roll(4, 11);
        adjustStats({ supplies: salvage, hope: 1 });
        appendLog({
          title: "Ruined Lot",
          body: `You uncover stashed supplies worth ${salvage} units.`,
          tone: "positive",
        });
      } else {
        appendLog({ title: "Ruined Lot", body: "Only ash remains in this block.", tone: "neutral" });
      }
      state.map = updateTile(state.map, x, y, (t) => ({ ...t, resolved: true }));
      break;
    }
    case TILE_TYPES.SUPPLY: {
      const haul = roll(8, 16);
      adjustStats({ supplies: haul, hope: 2 });
      appendLog({
        title: "Supply Cache",
        body: `You reclaim ${haul} supplies for the camp.`,
        tone: "positive",
      });
      state.map = updateTile(state.map, x, y, () => makeTile(TILE_TYPES.WASTE));
      break;
    }
    case TILE_TYPES.SURVIVOR: {
      const saved = roll(1, 2);
      adjustStats({ survivors: saved, hope: 8 });
      appendLog({
        title: "Rescued",
        body: `${saved} survivor${saved > 1 ? "s" : ""} join your camp, hearts alight with hope.`,
        tone: "positive",
      });
      state.map = updateTile(state.map, x, y, () => makeTile(TILE_TYPES.WASTE));
      break;
    }
    case TILE_TYPES.HAZARD: {
      const harm = roll(8, 16);
      adjustStats({ health: -harm, hope: -4 });
      appendLog({
        title: "Hazard",
        body: "Toxic ash lashes your skin. You push through the pain.",
        tone: "warning",
      });
      state.map = updateTile(state.map, x, y, () => makeTile(TILE_TYPES.WASTE));
      break;
    }
    case TILE_TYPES.SHRINE:
      state.overlay = {
        type: "shrine",
        title: "Ritual Shrine",
        description: "The shrine hums with dormant power. Offer something to reshape fate.",
        tile: { x, y },
        options: buildShrineOptions(),
      };
      appendLog({
        title: "Shrine",
        body: "The shrine's flame flares, awaiting your sacrifice.",
        tone: "neutral",
      });
      break;
    case TILE_TYPES.RELIC:
      state.overlay = {
        type: "relic",
        title: "Relic of the Elder Flame",
        description: "A relic hovers above the rubble. It demands equal sacrifice for its power.",
        tile: { x, y },
        options: buildRelicOptions(),
      };
      appendLog({
        title: "Relic",
        body: "Power crackles around the relic. Choose how to claim it.",
        tone: "neutral",
      });
      break;
    case TILE_TYPES.GATE:
      if (state.stats.relics >= REQUIRED_RELICS) {
        appendLog({
          title: "Ascension",
          body: "The Dawn Gate opens. A new sanctuary awaits.",
          tone: "positive",
        });
        triggerEnd({
          victory: true,
          message: "With relics blazing, you open the Dawn Gate and lead your people toward the light.",
        });
      } else {
        appendLog({
          title: "Dawn Gate",
          body: "The gate remains sealed. More relics are needed.",
          tone: "warning",
        });
      }
      break;
    default:
      appendLog({ title: meta.label, body: "The ruins stretch silent.", tone: "neutral" });
  }
}

function buildShrineOptions() {
  const options = [];
  if (state.stats.supplies >= 8) {
    options.push({
      id: "burn_supplies",
      label: "Burn 8 supplies",
      detail: "Hope +8, survivors +1 (someone inspired).",
      effects: { supplies: -8, hope: 8, survivors: 1 },
      tone: "positive",
    });
  }
  if (state.stats.survivors >= 1) {
    options.push({
      id: "offer_survivor",
      label: "Offer one volunteer",
      detail: "Gain 16 supplies, hope -4.",
      effects: { survivors: -1, supplies: 16, hope: -4 },
      tone: "warning",
    });
  }
  if (state.stats.health >= 15) {
    options.push({
      id: "blood_oath",
      label: "Spill your blood (15 health)",
      detail: "Hope +10, relics sense your resolve (no direct relic gain).",
      effects: { health: -15, hope: 10 },
      tone: "neutral",
    });
  }
  options.push({
    id: "leave",
    label: "Leave the shrine",
    detail: "Keep your offerings for later.",
    effects: null,
    tone: "neutral",
  });
  return options;
}

function buildRelicOptions() {
  const options = [];
  if (state.stats.supplies >= 12) {
    options.push({
      id: "supplies",
      label: "Sacrifice 12 supplies",
      detail: "Gain the relic, hope +4.",
      effects: { supplies: -12, relics: 1, hope: 4 },
      tone: "positive",
    });
  }
  if (state.stats.survivors >= 1) {
    options.push({
      id: "survivor",
      label: "Offer a survivor",
      detail: "Gain the relic, hope -6.",
      effects: { survivors: -1, relics: 1, hope: -6 },
      tone: "warning",
    });
  }
  if (state.stats.health >= 20) {
    options.push({
      id: "blood",
      label: "Bleed 20 health",
      detail: "Gain the relic, supplies +5 as the relic reshapes ash into stores.",
      effects: { health: -20, relics: 1, supplies: 5 },
      tone: "neutral",
    });
  }
  options.push({
    id: "leave",
    label: "Leave the relic",
    detail: "Return when you can afford the sacrifice.",
    effects: null,
    tone: "neutral",
  });
  return options;
}

function handleOverlayChoice(optionId) {
  if (!state.overlay) return;
  const option = state.overlay.options.find((opt) => opt.id === optionId);
  if (!option || option.disabled) return;

  if (option.id === "leave" || option.effects === null) {
    state.overlay = null;
    render();
    return;
  }

  adjustStats(option.effects);
  appendLog({
    title: state.overlay.title,
    body: `${option.label}. ${option.detail}`,
    tone: option.tone || "neutral",
  });

  if (state.overlay.type === "relic") {
    const { x, y } = state.overlay.tile;
    state.map = updateTile(state.map, x, y, () => makeTile(TILE_TYPES.WASTE));
  }

  state.overlay = null;
  render();
}

function triggerEnd({ victory, message }) {
  state.result = {
    victory,
    message,
    turns: state.turn,
    relics: state.stats.relics,
    survivors: state.stats.survivors,
  };
  state.overlay = null;
  state.phase = "ended";
  render();
}

function handleKeyDown(event) {
  const key = event.key.toLowerCase();

  if (state.overlay) {
    if (key === "escape") {
      state.overlay = null;
      render();
      return;
    }
    const number = Number(key);
    if (number >= 1 && state.overlay.options[number - 1]) {
      event.preventDefault();
      handleOverlayChoice(state.overlay.options[number - 1].id);
    }
    return;
  }

  if (state.phase !== "play" || state.result) return;

  const directionMap = {
    arrowup: { x: 0, y: -1 },
    w: { x: 0, y: -1 },
    arrowdown: { x: 0, y: 1 },
    s: { x: 0, y: 1 },
    arrowleft: { x: -1, y: 0 },
    a: { x: -1, y: 0 },
    arrowright: { x: 1, y: 0 },
    d: { x: 1, y: 0 },
  };

  const direction = directionMap[key];
  if (direction) {
    event.preventDefault();
    attemptMove(direction);
  }
}

function render() {
  const root = document.getElementById("root");
  if (!root) return;

  let content = "";
  if (state.phase === "title") {
    content += renderTitleScreen();
  } else {
    content += renderHud();
    content += renderBoard();
  }
  if (state.overlay) {
    content += renderOverlay();
  }
  if (state.result) {
    content += renderEndScreen();
  }
  root.innerHTML = `<div class="app-shell">${content}</div>`;
  bindInteractions();
}

function renderTitleScreen() {
  return `
    <section class="title-screen">
      <div class="title-screen__copy">
        <h1>The Sacrifice Chronicles</h1>
        <p>
          Guide Eden through a reclaimed city of ghosts. Explore the wasteland, rescue survivors, and appease ancient relics. Every
          sacrifice changes the fate of the settlement.
        </p>
        <button class="primary" data-action="start">Enter the Ruins</button>
      </div>
    </section>
  `;
}

function renderHud() {
  const meters = Object.entries(STAT_LABELS)
    .map(([key, label]) => {
      const value = Math.round(state.stats[key] ?? 0);
      const max = STAT_MAX[key] || 100;
      const pct = clamp(Math.round((value / max) * 100), 0, 100);
      const pulse = state.statPulse[key] ? ` meter--${state.statPulse[key]}` : "";
      return `
        <div class="meter${pulse}">
          <div class="meter__label">${label}</div>
          <div class="meter__bar"><span class="meter__fill" style="width: ${pct}%"></span></div>
          <div class="meter__value">${value}</div>
        </div>
      `;
    })
    .join("");

  return `
    <section class="hud">
      <div class="hud__meta">
        <span class="cycle">Cycle ${Math.max(state.turn, 1)}</span>
        <span class="hint">WASD / Arrow Keys to move</span>
      </div>
      <div class="hud__meters">${meters}</div>
    </section>
  `;
}

function renderBoard() {
  return `
    <div class="board">
      <div class="map-panel">
        ${renderMapGrid()}
        ${renderInfoPanel()}
      </div>
      ${renderLogPanel()}
    </div>
  `;
}

function renderMapGrid() {
  if (!state.map.length) {
    return `<div class="map-grid" style="grid-template-columns: repeat(${MAP_SIZE}, 1fr);"></div>`;
  }

  const rows = state.map
    .map((row, y) =>
      row
        .map((tile, x) => {
          const isPlayer = state.player.x === x && state.player.y === y;
          const meta = TILE_META[tile.type] || {};
          const discovered = tile.discovered || isPlayer;
          const classes = ["tile"];
          if (discovered) {
            classes.push(meta.className || "tile--waste");
          } else {
            classes.push("tile--fog");
          }
          if (isPlayer) classes.push("tile--player");
          if (tile.visited) classes.push("tile--visited");
          const iconHTML = isPlayer
            ? '<img src="https://raw.githubusercontent.com/kenneyNL/RPG-Character-Pack/master/PNG/Individual%20Sprites/Adventurer/adventurer_idle.png" alt="Eden" />'
            : discovered
            ? meta.icon || ""
            : "";
          const title = discovered ? meta.label || "Unknown" : "Hidden";
          return `<div class="${classes.join(" ")}" title="${title}"><span class="tile__icon">${iconHTML}</span></div>`;
        })
        .join("")
    )
    .join("");

  return `<div class="map-grid" style="grid-template-columns: repeat(${MAP_SIZE}, 1fr);">${rows}</div>`;
}

function renderInfoPanel() {
  return `
    <div class="info-panel">
      <h2>How to Play</h2>
      <ul>
        <li>Use WASD or Arrow Keys to explore the grid.</li>
        <li>Each move consumes supplies; running out bleeds health and hope.</li>
        <li>Rescue survivors, harvest supplies, and brave hazards to find relics.</li>
        <li>At shrines and relics, choose offerings with the number keys or mouse.</li>
        <li>Collect ${REQUIRED_RELICS} relics and reach the Dawn Gate to win.</li>
        <li>If health or hope drops to zero, the chronicle ends.</li>
      </ul>
    </div>
  `;
}

function renderLogPanel() {
  const entries = state.log
    .map(
      (entry) => `
        <li class="log-entry log-entry--${entry.tone}">
          <span class="log-entry__turn">Cycle ${entry.turn}</span>
          <span class="log-entry__title">${entry.title}</span>
          <span class="log-entry__body">${entry.body}</span>
        </li>
      `
    )
    .join("");

  return `
    <aside class="log-panel">
      <h3>Chronicle Log</h3>
      <ul>${entries}</ul>
    </aside>
  `;
}

function renderOverlay() {
  const options = state.overlay.options
    .map(
      (option, index) => `
        <button class="overlay__option" data-option="${option.id}" ${option.disabled ? "disabled" : ""}>
          <span class="overlay__option-key">[${index + 1}]</span>
          <div>
            <strong>${option.label}</strong>
            <p>${option.detail}</p>
          </div>
        </button>
      `
    )
    .join("");

  return `
    <div class="overlay">
      <div class="overlay__content">
        <button class="overlay__close" data-action="overlay-close" aria-label="Close dialog">×</button>
        <h2>${state.overlay.title}</h2>
        <p>${state.overlay.description}</p>
        <div class="overlay__options">${options}</div>
        <p class="overlay__hint">Press number keys or click to choose. Esc to cancel.</p>
      </div>
    </div>
  `;
}

function renderEndScreen() {
  return `
    <div class="overlay overlay--ending">
      <div class="overlay__content">
        <h2>${state.result.victory ? "Dawn Breaks" : "Chronicle Ends"}</h2>
        <p>${state.result.message}</p>
        <ul class="ending-list">
          <li>Cycles endured: ${state.result.turns}</li>
          <li>Relics carried: ${state.result.relics}</li>
          <li>Survivors sheltered: ${state.result.survivors}</li>
        </ul>
        <button class="primary" data-action="restart">Begin Anew</button>
      </div>
    </div>
  `;
}

function bindInteractions() {
  const startBtn = document.querySelector("[data-action='start']");
  if (startBtn) startBtn.addEventListener("click", beginGame);

  const restartBtn = document.querySelector("[data-action='restart']");
  if (restartBtn) restartBtn.addEventListener("click", beginGame);

  const overlayClose = document.querySelector("[data-action='overlay-close']");
  if (overlayClose) overlayClose.addEventListener("click", () => {
    state.overlay = null;
    render();
  });

  const optionButtons = document.querySelectorAll("[data-option]");
  optionButtons.forEach((btn) => {
    btn.addEventListener("click", () => handleOverlayChoice(btn.getAttribute("data-option")));
  });
}

function tick() {
  if (state.phase === "play" && !state.result) {
    if (state.stats.health <= 0) {
      triggerEnd({
        victory: false,
        message: "Your body gives out and the settlement loses its guardian.",
      });
    } else if (state.stats.hope <= 0) {
      triggerEnd({
        victory: false,
        message: "Despair eclipses the camp; no one dares to continue.",
      });
    }
  }
}

window.addEventListener("keydown", handleKeyDown);
setInterval(tick, 250);

document.addEventListener("DOMContentLoaded", () => {
  render();
});
