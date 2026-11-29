// Two-phase Rubik's Cube solver (Kociemba), written from scratch.
// Reads /input/<id>/cube.txt (54-letter Kociemba facelet string),
// writes /output/<id>/solution.txt (half-turn metric moves).
// Deterministic: search is budgeted by node counts, never by the clock.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';

// ---------- facelet layout ----------
function fi(face, n) { return 9 * FACES.indexOf(face) + n - 1; }
const CF = [
  [fi('U', 9), fi('R', 1), fi('F', 3)], [fi('U', 7), fi('F', 1), fi('L', 3)],
  [fi('U', 1), fi('L', 1), fi('B', 3)], [fi('U', 3), fi('B', 1), fi('R', 3)],
  [fi('D', 3), fi('F', 9), fi('R', 7)], [fi('D', 1), fi('L', 9), fi('F', 7)],
  [fi('D', 7), fi('B', 9), fi('L', 7)], [fi('D', 9), fi('R', 9), fi('B', 7)],
];
const EF = [
  [fi('U', 6), fi('R', 2)], [fi('U', 8), fi('F', 2)], [fi('U', 4), fi('L', 2)], [fi('U', 2), fi('B', 2)],
  [fi('D', 6), fi('R', 8)], [fi('D', 2), fi('F', 8)], [fi('D', 4), fi('L', 8)], [fi('D', 8), fi('B', 8)],
  [fi('F', 6), fi('R', 4)], [fi('F', 4), fi('L', 6)], [fi('B', 6), fi('L', 4)], [fi('B', 4), fi('R', 6)],
];
const CCOL = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const ECOL = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Six clockwise quarter turns as cubie permutations (U R F D L B).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

function newCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCube(c) { return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() }; }
function applyBasic(c, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; cp[i] = c.cp[f]; co[i] = (c.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; ep[i] = c.ep[f]; eo[i] = (c.eo[f] + b.eo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
}
function applyMove(c, m) {
  const b = BASIC[(m / 3) | 0];
  const n = (m % 3) + 1;
  for (let k = 0; k < n; k++) applyBasic(c, b);
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CF[i][(n + c.co[i]) % 3]] = CCOL[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EF[i][(n + c.eo[i]) % 2]] = ECOL[c.ep[i]][n];
  return out.join('');
}
function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = newCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CF[i][ori]] !== 'U' && s[CF[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c1 = s[CF[i][(ori + 1) % 3]], c2 = s[CF[i][(ori + 2) % 3]], c0 = s[CF[i][ori]];
    let j = -1;
    for (let k = 0; k < 8; k++) if (CCOL[k][0] === c0 && CCOL[k][1] === c1 && CCOL[k][2] === c2) { j = k; break; }
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EF[i][0]], b = s[EF[i][1]];
    let j = -1, o = 0;
    for (let k = 0; k < 12; k++) if (ECOL[k][0] === a && ECOL[k][1] === b) { j = k; break; }
    if (j < 0) { for (let k = 0; k < 12; k++) if (ECOL[k][0] === b && ECOL[k][1] === a) { j = k; break; } o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// ---------- coordinates ----------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const BINOM = [];
for (let n = 0; n <= 12; n++) { BINOM.push([]); for (let k = 0; k <= 12; k++) BINOM[n].push(k > n ? 0 : (k === 0 || k === n ? 1 : BINOM[n - 1][k - 1] + BINOM[n - 1][k])); }
function Cnk(n, k) { return (k < 0 || k > n || n < 0) ? 0 : BINOM[n][k]; }

function getTwist(c) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function setTwist(c, t) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; s += c.co[i]; t = (t / 3) | 0; }
  c.co[7] = (3 - (s % 3)) % 3;
}
function getFlip(c) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + c.eo[i]; return f; }
function setFlip(c, f) {
  let s = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = f % 2; s += c.eo[i]; f = (f / 2) | 0; }
  c.eo[11] = s % 2;
}
const GOAL_SLICE = 494;
function getSlice(c) {
  let s = 0, k = 1;
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) { s += Cnk(i, k); k++; }
  return s;
}
function setSlice(c, s) {
  const pos = [0, 0, 0, 0];
  let rem = s;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (Cnk(p + 1, k) <= rem) p++;
    pos[k - 1] = p; rem -= Cnk(p, k);
  }
  const isSlice = new Array(12).fill(false);
  for (const p of pos) isSlice[p] = true;
  let a = 0, b = 8;
  for (let i = 0; i < 12; i++) c.ep[i] = isSlice[i] ? b++ : a++;
}
function permCoord(perm) {
  const n = perm.length; let v = 0;
  for (let i = 0; i < n; i++) { let cnt = 0; for (let j = i + 1; j < n; j++) if (perm[j] < perm[i]) cnt++; v += cnt * FACT[n - 1 - i]; }
  return v;
}
function coordPerm(v, n) {
  const avail = []; for (let i = 0; i < n; i++) avail.push(i);
  const out = new Array(n);
  for (let i = 0; i < n; i++) { const f = FACT[n - 1 - i]; const idx = (v / f) | 0; v -= idx * f; out[i] = avail.splice(idx, 1)[0]; }
  return out;
}
function getCornerPerm(c) { return permCoord(c.cp); }
function getUDEdgePerm(c) { return permCoord(c.ep.slice(0, 8)); }
function getSlicePerm(c) { return permCoord(c.ep.slice(8, 12).map(x => x - 8)); }

// ---------- tables (generated at runtime) ----------
const PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
let twistMove, flipMove, sliceMove, cornerMove, udEdgeMove, slicePermMove;
let pruneSliceTwist, pruneSliceFlip, pruneCornerSlice, pruneUDEdgeSlice;

function buildMoveTables() {
  twistMove = new Uint16Array(2187 * 18);
  flipMove = new Uint16Array(2048 * 18);
  sliceMove = new Uint16Array(495 * 18);
  cornerMove = new Uint16Array(40320 * 10);
  udEdgeMove = new Uint16Array(40320 * 10);
  slicePermMove = new Uint8Array(24 * 10);
  let c = newCube();
  for (let t = 0; t < 2187; t++) {
    for (let m = 0; m < 18; m++) {
      const d = newCube(); setTwist(d, t); applyMove(d, m); twistMove[t * 18 + m] = getTwist(d);
    }
  }
  for (let f = 0; f < 2048; f++) {
    for (let m = 0; m < 18; m++) {
      const d = newCube(); setFlip(d, f); applyMove(d, m); flipMove[f * 18 + m] = getFlip(d);
    }
  }
  for (let s = 0; s < 495; s++) {
    for (let m = 0; m < 18; m++) {
      const d = newCube(); setSlice(d, s); applyMove(d, m); sliceMove[s * 18 + m] = getSlice(d);
    }
  }
  for (let v = 0; v < 40320; v++) {
    const p = coordPerm(v, 8);
    for (let mi = 0; mi < 10; mi++) {
      const d = newCube(); d.cp = p.slice(); applyMove(d, PHASE2_MOVES[mi]); cornerMove[v * 10 + mi] = getCornerPerm(d);
    }
  }
  for (let v = 0; v < 40320; v++) {
    const p = coordPerm(v, 8);
    for (let mi = 0; mi < 10; mi++) {
      const d = newCube(); for (let i = 0; i < 8; i++) d.ep[i] = p[i]; applyMove(d, PHASE2_MOVES[mi]); udEdgeMove[v * 10 + mi] = getUDEdgePerm(d);
    }
  }
  for (let v = 0; v < 24; v++) {
    const p = coordPerm(v, 4);
    for (let mi = 0; mi < 10; mi++) {
      const d = newCube(); for (let i = 0; i < 4; i++) d.ep[8 + i] = p[i] + 8; applyMove(d, PHASE2_MOVES[mi]); slicePermMove[v * 10 + mi] = getSlicePerm(d);
    }
  }
}

function bfsPrune(sizeA, sizeB, moveA, moveB, moves, goalA, goalB) {
  // moveA/moveB: functions (coord, moveIdx) -> coord ; moves: count
  const total = sizeA * sizeB;
  const dist = new Int8Array(total).fill(-1);
  const queue = new Int32Array(total);
  let qh = 0, qt = 0;
  const start = goalA * sizeB + goalB;
  dist[start] = 0; queue[qt++] = start;
  while (qh < qt) {
    const cur = queue[qh++];
    const a = (cur / sizeB) | 0, b = cur % sizeB;
    const d = dist[cur];
    for (let mi = 0; mi < moves; mi++) {
      const na = moveA(a, mi), nb = moveB(b, mi);
      const idx = na * sizeB + nb;
      if (dist[idx] === -1) { dist[idx] = d + 1; queue[qt++] = idx; }
    }
  }
  return dist;
}

function buildPruneTables() {
  pruneSliceTwist = bfsPrune(495, 2187, (s, mi) => sliceMove[s * 18 + mi], (t, mi) => twistMove[t * 18 + mi], 18, GOAL_SLICE, 0);
  pruneSliceFlip = bfsPrune(495, 2048, (s, mi) => sliceMove[s * 18 + mi], (f, mi) => flipMove[f * 18 + mi], 18, GOAL_SLICE, 0);
  pruneCornerSlice = bfsPrune(40320, 24, (v, mi) => cornerMove[v * 10 + mi], (v, mi) => slicePermMove[v * 10 + mi], 10, 0, 0);
  pruneUDEdgeSlice = bfsPrune(40320, 24, (v, mi) => udEdgeMove[v * 10 + mi], (v, mi) => slicePermMove[v * 10 + mi], 10, 0, 0);
}

// ---------- search ----------
function faceOf(m) { return (m / 3) | 0; }
function axisOf(f) { return f % 3; } // U/D->0, R/L->1, F/B->2 with order U R F D L B

function simplify(moves) {
  const out = [];
  for (const m of moves) {
    if (out.length && faceOf(out[out.length - 1]) === faceOf(m)) {
      const prev = out.pop();
      const tot = ((prev % 3) + 1 + (m % 3) + 1) % 4;
      if (tot !== 0) out.push(faceOf(m) * 3 + (tot - 1));
    } else out.push(m);
  }
  return out;
}

// Phase 2 lower bound from pruning tables.
function phase2LB(corner, udEdge, slicePerm) {
  return Math.max(pruneCornerSlice[corner * 24 + slicePerm], pruneUDEdgeSlice[udEdge * 24 + slicePerm]);
}

// Phase 2 IDA*: shortest solution with length <= maxDepth, or null. budget = {nodes, limit}
function searchPhase2(corner, udEdge, slicePerm, maxDepth, budget) {
  if (corner === 0 && udEdge === 0 && slicePerm === 0) return [];
  const lb = phase2LB(corner, udEdge, slicePerm);
  if (lb > maxDepth) return null;
  const path = [];
  function dfs(c, u, s, depth, limit, prevFace) {
    if (budget.nodes > budget.limit) return false;
    budget.nodes++;
    if (c === 0 && u === 0 && s === 0) return depth === limit || true;
    const rem = limit - depth;
    if (rem === 0) return false;
    const h = phase2LB(c, u, s);
    if (h > rem) return false;
    for (let mi = 0; mi < 10; mi++) {
      const m = PHASE2_MOVES[mi];
      const f = faceOf(m);
      if (f === prevFace) continue;
      // avoid commuting duplicates: same axis as previous, enforce face order (smaller face first)
      if (prevFace >= 0 && axisOf(f) === axisOf(prevFace) && f < prevFace) continue;
      path.push(m);
      if (dfs(cornerMove[c * 10 + mi], udEdgeMove[u * 10 + mi], slicePermMove[s * 10 + mi], depth + 1, limit, f)) return true;
      path.pop();
      if (budget.nodes > budget.limit) return false;
    }
    return false;
  }
  for (let limit = lb; limit <= maxDepth; limit++) {
    path.length = 0;
    if (dfs(corner, udEdge, slicePerm, 0, limit, -1)) return path.slice();
    if (budget.nodes > budget.limit) return null;
  }
  return null;
}

// Solve one cube: enumerate phase-1 solutions by increasing depth; for each,
// solve phase 2 optimally (IDA*) under the current best total; keep the
// shortest complete solution found within a fixed node budget.
const NODE_BUDGET_PER_CUBE = 25000000;
function solveCube(cube) {
  if (isSolved(cube)) return [];
  const twist = getTwist(cube), flip = getFlip(cube), slice = getSlice(cube);
  const lb1 = Math.max(pruneSliceTwist[slice * 2187 + twist], pruneSliceFlip[slice * 2048 + flip]);
  const budget = { nodes: 0, limit: NODE_BUDGET_PER_CUBE };
  let best = null; // simplified move list
  let bestLen = 23; // we only accept totals <= 22
  const seenPhase1 = new Set();

  function considerPhase1(path) {
    const key = path.join(',');
    if (seenPhase1.has(key)) return;
    seenPhase1.add(key);
    const c2 = cloneCube(cube);
    for (const m of path) applyMove(c2, m);
    const cp = getCornerPerm(c2), up = getUDEdgePerm(c2), sp = getSlicePerm(c2);
    const lb2 = phase2LB(cp, up, sp);
    // merged boundary can save at most 1; require strict improvement potential
    if (path.length + lb2 - 1 >= bestLen) return;
    const limit2 = bestLen - 1 - path.length + 1; // +1 allows a boundary merge to still improve
    const p2 = searchPhase2(cp, up, sp, Math.min(limit2, 22), budget);
    if (p2 === null) return;
    const full = simplify(path.concat(p2));
    if (full.length < bestLen) { best = full; bestLen = full.length; }
  }

  function phase1Enumerate(d1Limit) {
    const path = [];
    function dfs(t, f, s, depth, prevFace) {
      if (budget.nodes > budget.limit) return;
      budget.nodes++;
      if (t === 0 && f === 0 && s === GOAL_SLICE) { considerPhase1(path); return; }
      const rem = d1Limit - depth;
      if (rem === 0) return;
      const h = Math.max(pruneSliceTwist[s * 2187 + t], pruneSliceFlip[s * 2048 + f]);
      if (h > rem) return;
      // prune: even shortest phase2 (>=0) cannot beat best if depth+h already >= bestLen
      if (depth + h >= bestLen) return;
      for (let m = 0; m < 18; m++) {
        const fc = faceOf(m);
        if (fc === prevFace) continue;
        if (prevFace >= 0 && axisOf(fc) === axisOf(prevFace) && fc < prevFace) continue;
        path.push(m);
        dfs(twistMove[t * 18 + m], flipMove[f * 18 + m], sliceMove[s * 18 + m], depth + 1, fc);
        path.pop();
        if (budget.nodes > budget.limit) return;
      }
    }
    dfs(twist, flip, slice, 0, -1);
  }

  for (let d1 = lb1; d1 <= 13; d1++) {
    phase1Enumerate(d1);
    if (budget.nodes > budget.limit) break;
    // lower bound on any total with longer phase 1: d1+1 (phase2 >= 0, merge -1)
    if (best !== null && d1 + 1 - 1 >= bestLen) break;
  }
  return best ?? [];
}

function moveName(m) { return FACES[faceOf(m)] + ['', '2', "'"][m % 3]; }

buildMoveTables();
buildPruneTables();

let ids = [];
try { ids = readdirSync(IN_DIR).sort(); } catch { ids = []; }
for (const id of ids) {
  let text = '';
  try { text = readFileSync(join(IN_DIR, id, 'cube.txt'), 'utf8').trim(); } catch { continue; }
  const cube = fromFacelets(text);
  let sol = [];
  if (cube !== null) {
    sol = solveCube(cube);
    // safety: verify; if somehow wrong, fall back to empty (still in format)
    const chk = cloneCube(cube);
    for (const m of sol) applyMove(chk, m);
    if (!isSolved(chk)) sol = [];
  }
  mkdirSync(join(OUT_DIR, id), { recursive: true });
  writeFileSync(join(OUT_DIR, id, 'solution.txt'), sol.map(moveName).join(' ') + '\n');
}
