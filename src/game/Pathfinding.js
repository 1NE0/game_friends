import { WORLD_BOUNDS } from '../world/WorldBuilder.js';

const CELL_SIZE = 0.9;
const AGENT_PAD = 0.42;
const COLS = Math.ceil((WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) / CELL_SIZE) + 1;
const ROWS = Math.ceil((WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ) / CELL_SIZE) + 1;
const TOTAL_CELLS = COLS * ROWS;
const MAX_ASTAR_PER_FRAME = 12;

let astarFrameTs = 0;
let astarFrameCount = 0;

function canRunAStarThisFrame() {
  const now = performance.now();
  if (now - astarFrameTs > 14) {
    astarFrameTs = now;
    astarFrameCount = 0;
  }
  if (astarFrameCount >= MAX_ASTAR_PER_FRAME) return false;
  astarFrameCount++;
  return true;
}

const NAV_CACHE = new WeakMap();

// Buffers reutilizables sin asignaciones por consulta (zero-GC)
const gScore = new Float32Array(TOTAL_CELLS);
const cameFrom = new Int32Array(TOTAL_CELLS);
const closedGen = new Uint32Array(TOTAL_CELLS);
const openGen = new Uint32Array(TOTAL_CELLS);
let currentGen = 1;

// Min-heap binario para nodos abiertos (índice de celda + fScore)
const heapIdx = new Int32Array(TOTAL_CELLS);
const heapF = new Float32Array(TOTAL_CELLS);
let heapSize = 0;

function heapPush(cell, f) {
  let i = heapSize++;
  heapIdx[i] = cell;
  heapF[i] = f;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heapF[p] <= f) break;
    heapIdx[i] = heapIdx[p];
    heapF[i] = heapF[p];
    i = p;
  }
  heapIdx[i] = cell;
  heapF[i] = f;
}

function heapPop() {
  const top = heapIdx[0];
  heapSize--;
  if (heapSize > 0) {
    const lastIdx = heapIdx[heapSize];
    const lastF = heapF[heapSize];
    let i = 0;
    const half = heapSize >> 1;
    while (i < half) {
      let child = (i << 1) + 1;
      const right = child + 1;
      if (right < heapSize && heapF[right] < heapF[child]) {
        child = right;
      }
      if (lastF <= heapF[child]) break;
      heapIdx[i] = heapIdx[child];
      heapF[i] = heapF[child];
      i = child;
    }
    heapIdx[i] = lastIdx;
    heapF[i] = lastF;
  }
  return top;
}

function worldToGridX(x) {
  return Math.max(0, Math.min(COLS - 1, Math.floor((x - WORLD_BOUNDS.minX) / CELL_SIZE)));
}

function worldToGridZ(z) {
  return Math.max(0, Math.min(ROWS - 1, Math.floor((z - WORLD_BOUNDS.minZ) / CELL_SIZE)));
}

function gridToWorldX(gx) {
  return WORLD_BOUNDS.minX + (gx + 0.5) * CELL_SIZE;
}

function gridToWorldZ(gz) {
  return WORLD_BOUNDS.minZ + (gz + 0.5) * CELL_SIZE;
}

/**
 * Construye o reutiliza el mapa de navegación 2D a partir de world.colliders.
 */
function getNavGrid(colliders) {
  let entry = NAV_CACHE.get(colliders);
  if (entry && entry.len === colliders.length) {
    return entry.grid;
  }

  const grid = new Uint8Array(TOTAL_CELLS);
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    const r = col.radius + AGENT_PAD;
    const rSq = r * r;
    const minGx = worldToGridX(col.x - r);
    const maxGx = worldToGridX(col.x + r);
    const minGz = worldToGridZ(col.z - r);
    const maxGz = worldToGridZ(col.z + r);

    for (let gz = minGz; gz <= maxGz; gz++) {
      const wz = gridToWorldZ(gz);
      const dz = wz - col.z;
      const dzSq = dz * dz;
      const rowOffset = gz * COLS;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = gridToWorldX(gx);
        const dx = wx - col.x;
        if (dx * dx + dzSq <= rSq) {
          grid[rowOffset + gx] = 1;
        }
      }
    }
  }

  NAV_CACHE.set(colliders, { len: colliders.length, grid });
  return grid;
}

/**
 * Busca la celda transitable más cercana si el inicio o destino cayó dentro de un collider.
 */
function findNearestWalkable(grid, gx, gz, maxRadius = 5) {
  if (grid[gz * COLS + gx] === 0) return gz * COLS + gx;
  let bestCell = -1;
  let bestDistSq = Infinity;

  for (let r = 1; r <= maxRadius; r++) {
    for (let oz = -r; oz <= r; oz++) {
      const nz = gz + oz;
      if (nz < 0 || nz >= ROWS) continue;
      for (let ox = -r; ox <= r; ox++) {
        if (Math.abs(ox) !== r && Math.abs(oz) !== r) continue;
        const nx = gx + ox;
        if (nx < 0 || nx >= COLS) continue;
        const cell = nz * COLS + nx;
        if (grid[cell] === 0) {
          const dSq = ox * ox + oz * oz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCell = cell;
          }
        }
      }
    }
    if (bestCell !== -1) return bestCell;
  }
  return -1;
}

/**
 * Verifica línea de vista directa en el grid (supercover DDA) para evitar zig-zags.
 */
function hasGridLineOfSight(grid, x0, z0, x1, z1) {
  const gx0 = worldToGridX(x0);
  const gz0 = worldToGridZ(z0);
  const gx1 = worldToGridX(x1);
  const gz1 = worldToGridZ(z1);

  let dx = Math.abs(gx1 - gx0);
  let dz = Math.abs(gz1 - gz0);
  let x = gx0;
  let z = gz0;
  const sx = gx1 > gx0 ? 1 : -1;
  const sz = gz1 > gz0 ? 1 : -1;

  if (dx === 0 && dz === 0) return grid[z * COLS + x] === 0;

  let err = dx - dz;
  while (true) {
    if (grid[z * COLS + x] !== 0) return false;
    if (x === gx1 && z === gz1) break;
    const e2 = 2 * err;
    if (e2 > -dz && e2 < dx) {
      // Paso diagonal: comprobar también las dos celdas adyacentes para no rozar esquinas
      if (grid[z * COLS + (x + sx)] !== 0 || grid[(z + sz) * COLS + x] !== 0) {
        return false;
      }
      err -= dz;
      err += dx;
      x += sx;
      z += sz;
    } else if (e2 > -dz) {
      err -= dz;
      x += sx;
    } else {
      err += dx;
      z += sz;
    }
  }
  return true;
}

export function isLineBlockedInGrid(x0, z0, x1, z1, colliders) {
  if (!colliders || colliders.length === 0) return false;
  const grid = getNavGrid(colliders);
  return !hasGridLineOfSight(grid, x0, z0, x1, z1);
}

export function isWalkablePoint(x, z, colliders) {
  if (!colliders || colliders.length === 0) return true;
  const grid = getNavGrid(colliders);
  return grid[worldToGridZ(z) * COLS + worldToGridX(x)] === 0;
}

export function findNearestWalkablePoint(x, z, colliders, maxRadius = 10) {
  if (!colliders || colliders.length === 0) return { x, z };
  const grid = getNavGrid(colliders);
  const cell = findNearestWalkable(grid, worldToGridX(x), worldToGridZ(z), maxRadius);
  if (cell === -1) return null;
  return {
    x: gridToWorldX(cell % COLS),
    z: gridToWorldZ(Math.floor(cell / COLS)),
  };
}

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * Calcula una ruta A* suavizada desde (startX, startZ) hasta (goalX, goalZ).
 */
export function findPath(startX, startZ, goalX, goalZ, colliders, maxIterations = 6500) {
  if (!colliders || colliders.length === 0) {
    return [{ x: goalX, z: goalZ }];
  }

  const grid = getNavGrid(colliders);

  // Vía rápida: si no hay ningún obstáculo en línea recta, ir directo
  if (hasGridLineOfSight(grid, startX, startZ, goalX, goalZ)) {
    return [{ x: goalX, z: goalZ }];
  }

  const startCell = findNearestWalkable(grid, worldToGridX(startX), worldToGridZ(startZ), 8);
  const goalCell = findNearestWalkable(grid, worldToGridX(goalX), worldToGridZ(goalZ), 8);

  if (startCell === -1 || goalCell === -1 || startCell === goalCell) {
    return [{ x: goalX, z: goalZ }];
  }

  const goalGx = goalCell % COLS;
  const goalGz = Math.floor(goalCell / COLS);

  currentGen++;
  if (currentGen >= 0xfffffffe) {
    closedGen.fill(0);
    openGen.fill(0);
    currentGen = 1;
  }

  heapSize = 0;
  gScore[startCell] = 0;
  cameFrom[startCell] = -1;
  openGen[startCell] = currentGen;

  const startGx = startCell % COLS;
  const startGz = Math.floor(startCell / COLS);
  const h0 = Math.hypot(goalGx - startGx, goalGz - startGz);
  heapPush(startCell, h0);

  let bestCell = startCell;
  let bestH = h0;
  let iterations = 0;
  let found = false;

  while (heapSize > 0 && iterations < maxIterations) {
    iterations++;
    const curr = heapPop();
    if (curr === goalCell) {
      bestCell = curr;
      found = true;
      break;
    }
    if (closedGen[curr] === currentGen) continue;
    closedGen[curr] = currentGen;

    const cx = curr % COLS;
    const cz = Math.floor(curr / COLS);
    const currG = gScore[curr];

    for (let i = 0; i < 8; i++) {
      const [ox, oz, cost] = DIRS[i];
      const nx = cx + ox;
      const nz = cz + oz;
      if (nx < 0 || nx >= COLS || nz < 0 || nz >= ROWS) continue;

      const nCell = nz * COLS + nx;
      if (grid[nCell] !== 0 || closedGen[nCell] === currentGen) continue;

      // Evitar cortar esquinas en diagonal
      if (ox !== 0 && oz !== 0) {
        if (grid[cz * COLS + nx] !== 0 || grid[nz * COLS + cx] !== 0) continue;
      }

      const tentativeG = currG + cost;
      if (openGen[nCell] !== currentGen || tentativeG < gScore[nCell]) {
        cameFrom[nCell] = curr;
        gScore[nCell] = tentativeG;
        openGen[nCell] = currentGen;
        const h = Math.hypot(goalGx - nx, goalGz - nz);
        if (h < bestH) {
          bestH = h;
          bestCell = nCell;
        }
        heapPush(nCell, tentativeG + h * 1.05);
      }
    }
  }

  // Reconstruir ruta (completa o hasta el nodo más cercano alcanzable)
  const raw = [];
  let trace = found ? goalCell : bestCell;
  while (trace !== -1 && trace !== startCell) {
    const gx = trace % COLS;
    const gz = Math.floor(trace / COLS);
    raw.push({ x: gridToWorldX(gx), z: gridToWorldZ(gz) });
    trace = cameFrom[trace];
  }
  raw.reverse();

  if (found) {
    raw.push({ x: goalX, z: goalZ });
  }
  if (raw.length === 0) {
    return [{ x: goalX, z: goalZ }];
  }

  // Suavizado (string-pulling) acotado para evitar O(N^2) en rutas largas
  const smoothed = [];
  let anchorX = startX;
  let anchorZ = startZ;
  let idx = 0;
  while (idx < raw.length) {
    let furthest = idx;
    const maxLook = Math.min(raw.length - 1, idx + 16);
    for (let j = maxLook; j > idx; j--) {
      if (hasGridLineOfSight(grid, anchorX, anchorZ, raw[j].x, raw[j].z)) {
        furthest = j;
        break;
      }
    }
    smoothed.push(raw[furthest]);
    anchorX = raw[furthest].x;
    anchorZ = raw[furthest].z;
    idx = furthest + 1;
  }

  return smoothed;
}

export function createPathState() {
  return {
    waypoints: [],
    index: 0,
    repathTimer: Math.random() * 0.25,
    lastGoalX: Infinity,
    lastGoalZ: Infinity,
    stuckTimer: 0,
    lastCheckX: 0,
    lastCheckZ: 0,
    checkTimer: 0,
    sidestepDir: 0,
    sidestepTimer: 0,
  };
}

/**
 * Devuelve el siguiente punto de dirección { x, z } usando ruta A* en caché
 * y detección automática de atascos.
 */
export function getNextPathWaypoint(pos, goal, colliders, state, dt) {
  if (!state) return goal;

  state.repathTimer -= dt;
  state.checkTimer += dt;

  if (state.sidestepTimer > 0) {
    state.sidestepTimer -= dt;
  }

  // Detección de atasco: si casi no avanzó en 0.35s, forzar recálculo + desvío lateral breve
  if (state.checkTimer >= 0.35) {
    const moved = Math.hypot(pos.x - state.lastCheckX, pos.z - state.lastCheckZ);
    state.lastCheckX = pos.x;
    state.lastCheckZ = pos.z;
    state.checkTimer = 0;

    const distToGoal = Math.hypot(goal.x - pos.x, goal.z - pos.z);
    if (moved < 0.18 && distToGoal > 1.2) {
      state.stuckTimer += 0.35;
      if (state.stuckTimer >= 0.35) {
        state.repathTimer = 0;
        if (state.sidestepTimer <= 0) {
          state.sidestepDir = state.sidestepDir === 0 ? (Math.random() < 0.5 ? 1 : -1) : -state.sidestepDir;
          state.sidestepTimer = 0.45;
        }
      }
    } else {
      state.stuckTimer = 0;
    }
  }

  const goalMoved = Math.hypot(goal.x - state.lastGoalX, goal.z - state.lastGoalZ);
  const needRepath =
    state.waypoints.length === 0 ||
    state.index >= state.waypoints.length ||
    state.repathTimer <= 0 ||
    goalMoved > 3.5;

  if (needRepath) {
    const grid = colliders && colliders.length > 0 ? getNavGrid(colliders) : null;
    const directClear = !grid || hasGridLineOfSight(grid, pos.x, pos.z, goal.x, goal.z);
    if (directClear) {
      state.waypoints = [{ x: goal.x, z: goal.z }];
      state.index = 0;
      state.repathTimer = 0.55 + Math.random() * 0.35;
      state.lastGoalX = goal.x;
      state.lastGoalZ = goal.z;
    } else if (canRunAStarThisFrame()) {
      state.waypoints = findPath(pos.x, pos.z, goal.x, goal.z, colliders);
      state.index = 0;
      state.repathTimer = 0.65 + Math.random() * 0.45;
      state.lastGoalX = goal.x;
      state.lastGoalZ = goal.z;
    } else {
      // Presupuesto de A* agotado en este frame: reintentar muy pronto usando la ruta actual
      state.repathTimer = 0.06 + Math.random() * 0.06;
    }
  }

  while (state.index < state.waypoints.length - 1) {
    const wp = state.waypoints[state.index];
    if (Math.hypot(wp.x - pos.x, wp.z - pos.z) < 0.95) {
      state.index++;
    } else {
      break;
    }
  }

  const currentWp = state.waypoints[state.index] || goal;

  // Si sigue atascado contra otro actor/esquina, deslizar tangencialmente hacia una celda libre
  if (state.sidestepTimer > 0 && state.stuckTimer >= 0.35) {
    const dx = currentWp.x - pos.x;
    const dz = currentWp.z - pos.z;
    const len = Math.hypot(dx, dz) || 1;
    const grid = colliders && colliders.length > 0 ? getNavGrid(colliders) : null;
    for (const dir of [state.sidestepDir || 1, -(state.sidestepDir || 1)]) {
      const perpX = (-dz / len) * dir * 1.8;
      const perpZ = (dx / len) * dir * 1.8;
      const candX = pos.x + perpX;
      const candZ = pos.z + perpZ;
      const gx = worldToGridX(candX);
      const gz = worldToGridZ(candZ);
      if (!grid || grid[gz * COLS + gx] === 0) {
        state.sidestepDir = dir;
        return { x: candX, z: candZ };
      }
    }
  }

  return currentWp;
}
