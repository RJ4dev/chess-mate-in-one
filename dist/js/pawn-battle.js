import {normalizeComputerLevel} from './computer.js';

const files = 'abcdefgh';
const other = side => side === 'w' ? 'b' : 'w';
const direction = side => side === 'w' ? 1 : -1;
const goal = side => side === 'w' ? 8 : 1;
const key = (file, rank) => files[file] && rank >= 1 && rank <= 8 ? files[file] + rank : null;
const moveKey = ({from, to}) => from + to;

function initialPosition() {
 const pieces = {};
 for (const file of files) {
  pieces[file + '2'] = 'w';
  pieces[file + '7'] = 'b';
 }
 return {pieces, turn:'w', pass:null};
}

export function pawnMoves({pieces, turn, pass}, from) {
 const moves = [];
 const step = direction(turn);
 for (const square of from === undefined ? Object.keys(pieces).sort() : [from]) {
  if (pieces[square] !== turn) continue;
  const file = files.indexOf(square[0]), rank = Number(square[1]);
  const next = key(file, rank + step);
  const add = (to, capturedSquare, flags) => moves.push({
   from:square, to, piece:'p', color:turn, flags,
   ...(capturedSquare ? {captured:'p', capturedSquare} : {})
  });
  if (next && !pieces[next]) {
   add(next, null, 'n');
   const start = turn === 'w' ? 2 : 7;
   if (rank === start && !pieces[key(file, rank + 2 * step)])
    add(key(file, rank + 2 * step), null, 'b');
  }
  for (const offset of [-1, 1]) {
   const diagonal = key(file + offset, rank + step);
   if (!diagonal) continue;
   if (pieces[diagonal] === other(turn)) add(diagonal, diagonal, 'c');
   else if (!pieces[diagonal] && pass?.target === diagonal &&
     pass.pawn === key(file + offset, rank) && pieces[pass.pawn] === other(turn))
    add(diagonal, pass.pawn, 'e');
  }
 }
 return moves;
}

function advance(position, move) {
 const {from, to, capturedSquare, flags} = move;
 const {turn} = position, pieces = {...position.pieces};
 delete pieces[from];
 if (capturedSquare) delete pieces[capturedSquare];
 pieces[to] = turn;
 const pass = flags === 'b' ? {target:from[0] + (Number(from[1]) + direction(turn)), pawn:to} : null;
 return {pieces, turn:other(turn), pass};
}

function winner({pieces}) {
 for (const side of ['w', 'b']) {
  if (Object.entries(pieces).some(([square, color]) => color === side && Number(square[1]) === goal(side)))
   return {kind:'pawn-win', winner:side, reason:'rank'};
  if (!Object.values(pieces).includes(other(side)))
   return {kind:'pawn-win', winner:side, reason:'capture'};
 }
 return null;
}

export function pawnOutcome(position) {
 return winner(position) || (pawnMoves(position).length ? {kind:'playing'} : {kind:'draw'});
}

export function playPawn(position, value) {
 if (typeof value !== 'string' || winner(position)) return null;
 const move = pawnMoves(position, value.slice(0, 2)).find(m => moveKey(m) === value);
 return move ? advance(position, move) : null;
}

// Reconstruct the one-turn en passant right from the actual move history.
export function createPawnBattle(saved) {
 let position = initialPosition(), moves = [], restored = true;
 function move(value) {
  const next = playPawn(position, value);
  if (!next) return false;
  position = next;
  moves.push(value);
  return true;
 }
 if (saved !== undefined) {
  // 16 pawns with at most six forward steps each.
  restored = saved?.version === 1 && Array.isArray(saved.moves) &&
   saved.moves.length <= 96 && saved.moves.every(move);
  if (!restored) { position = initialPosition(); moves = []; }
 }
 return {
  restored, move, status:() => pawnOutcome(position), turn:() => position.turn,
  piece:square => position.pieces[square] ? {type:'p', color:position.pieces[square]} : undefined,
  legal:from => winner(position) ? [] : pawnMoves(position, from),
  snapshot:() => ({version:1, moves:[...moves]}),
  position:() => ({pieces:{...position.pieces}, turn:position.turn, pass:position.pass && {...position.pass}})
 };
}

export async function suggestPawnMove(position, {
 isCancelled = () => false, yieldControl = () => new Promise(resolve => setTimeout(resolve, 0))
} = {}) {
 if (isCancelled() || winner(position)) return null;
 const {turn} = position;
 let best = null, bestScore = -Infinity;
 for (const move of pawnMoves(position)) {
  await yieldControl();
  if (isCancelled()) return null;
  const next = advance(position, move);
  if (winner(next)?.winner === turn) return moveKey(move);
  const exposed = pawnMoves(next).some(reply => winner(advance(next, reply))?.winner === next.turn);
  const progress = 7 - Math.abs(goal(turn) - Number(move.to[1]));
  const score = (exposed ? -100 : 0) + (move.captured ? 10 : 0) + progress;
  if (score > bestScore) { best = moveKey(move); bestScore = score; }
 }
 return best;
}

const levelKey = 'mate-pawn-level-v1';
export function loadPawnLevel(storage) {
 try { return normalizeComputerLevel(storage?.getItem(levelKey)); }
 catch { return 'student'; }
}
export function savePawnLevel(storage, level) {
 if (!storage || level !== normalizeComputerLevel(level)) return false;
 try { storage.setItem(levelKey, level); return true; }
 catch { return false; }
}

const WIN = 100000;
function evaluate(position, side) {
 let total = 0;
 const entries = Object.entries(position.pieces);
 for (const [square,color] of entries) {
  const file = files.indexOf(square[0]), rank = Number(square[1]), step = direction(color);
  const progress = 7 - Math.abs(goal(color) - rank);
  const passed = !entries.some(([enemy,owner]) => owner !== color &&
   Math.abs(files.indexOf(enemy[0]) - file) <= 1 && (Number(enemy[1]) - rank) * step > 0);
  const defended = [-1,1].some(offset => position.pieces[key(file+offset,rank-step)] === color);
  const blocked = position.pieces[key(file,rank+step)];
  const threat = [-1,1].some(offset => position.pieces[key(file+offset,rank+step)] === other(color));
  const score = 28 + progress * progress + (passed ? 4 * progress : 0) +
   (defended ? 5 : 0) + (threat ? 6 : 0) - (blocked ? 10 : 0);
  total += color === side ? score : -score;
 }
 return total;
}

export async function choosePawnMove(position, {
 level = 'student', seed = 0, isCancelled = () => false,
 yieldControl = () => new Promise(resolve => setTimeout(resolve,0))
} = {}) {
 if (isCancelled() || winner(position)) return null;
 const moves = pawnMoves(position);
 if (!moves.length) return null;
 level = normalizeComputerLevel(level);
 await yieldControl();
 if (isCancelled()) return null;
 if (level === 'beginner') {
  const value = Math.imul((Number.isSafeInteger(seed) ? seed : 0) ^ 0x9e3779b9, 0x85ebca6b);
  return moveKey(moves[(value >>> 0) % moves.length]);
 }
 const side = position.turn;
 let nodes = 0;
 const exhausted = Symbol('search budget');
 const cancelled = Symbol('cancelled search');
 function outcomeScore(end, depth) {
  return end.winner === side ? WIN + depth : -WIN - depth;
 }
 async function search(state, depth, alpha, beta) {
  if (isCancelled()) throw cancelled;
  if (++nodes > 2400) throw exhausted;
  if (nodes % 48 === 0) {
   await yieldControl();
   if (isCancelled()) throw cancelled;
  }
  const end = winner(state);
  if (end) return outcomeScore(end, depth);
  const replies = pawnMoves(state);
  if (!replies.length) return 0;
  if (!depth) return evaluate(state,side);
  const max = state.turn === side;
  let value = max ? -Infinity : Infinity;
  for (const move of replies) {
   const score = await search(advance(state,move),depth-1,alpha,beta);
   if (max) { value=Math.max(value,score); alpha=Math.max(alpha,value); }
   else { value=Math.min(value,score); beta=Math.min(beta,value); }
   if (alpha >= beta) break;
  }
  return value;
 }
 let best = moves[0], bestScore = -Infinity;
 for (const move of moves) {
  const next = advance(position,move);
  if (winner(next)?.winner === side) return isCancelled() ? null : moveKey(move);
  const progress = 7 - Math.abs(goal(side) - Number(move.to[1]));
  let value = (move.captured ? 10 : 0) + progress;
  if (level !== 'student') {
   const replies = pawnMoves(next);
   if (replies.some(reply => winner(advance(next,reply))?.winner === next.turn)) value -= WIN;
   else if (replies.some(reply => reply.capturedSquare === move.to)) value -= 16;
  }
  if (value > bestScore) { best=move;bestScore=value; }
 }
 if (level === 'master') {
  // Update the fallback only after every root candidate at this depth was compared.
  try {
   for (const depth of [1,2,3]) {
    let candidate = best, score = -Infinity;
    for (const move of [best,...moves.filter(m=>m!==best)]) {
     const value = await search(advance(position,move),depth,score,Infinity);
     if (value > score) { candidate=move;score=value; }
    }
    best = candidate;
   }
  } catch (error) {
   if (error === cancelled) return null;
   if (error !== exhausted) throw error;
  }
 }
 return isCancelled() ? null : moveKey(best);
}
