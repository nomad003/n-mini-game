export interface GameTuning {
  enemyCount: number;
  playerHp: number;
  reload: number;
  moveSpeed: number;
}

export const DEFAULT_TUNING: GameTuning = {
  enemyCount: 1,
  playerHp: 1,
  reload: 1,
  moveSpeed: 1,
};

export interface BestRecord {
  score: number;
  kills: number;
  seconds: number;
}

export interface SavedState {
  best: BestRecord | null;
  board: number[];
}

export interface BoardRow {
  label: string;
  score: number;
}

export interface HostLib {
  getUserGameState?: () => Promise<unknown> | unknown;
  saveUserGameState?: (state: unknown) => Promise<unknown> | unknown;
  addPlayerScoreToLeaderboard?: (score: number, count: number) => Promise<unknown> | unknown;
  getTopNEntriesFromLeaderboard?: (count: number) => Promise<unknown> | unknown;
  haptics?: { play?: (style: string) => void };
  log?: (...args: unknown[]) => void;
}

export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export const RECORD_KEY = "ridge-tanks-record";
const BOARD_LIMIT = 20;

const HAPTIC: Record<"fire" | "hit" | "bounce" | "destroy" | "hurt", string> = {
  fire: "light",
  hit: "medium",
  bounce: "light",
  destroy: "heavy",
  hurt: "heavy",
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function mergeTuning(raw: unknown): GameTuning {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    enemyCount: clampInt(src.enemyCount, 1, 7, DEFAULT_TUNING.enemyCount),
    playerHp: clampNum(src.playerHp, 0.25, 4, DEFAULT_TUNING.playerHp),
    reload: clampNum(src.reload, 0.25, 4, DEFAULT_TUNING.reload),
    moveSpeed: clampNum(src.moveSpeed, 0.25, 3, DEFAULT_TUNING.moveSpeed),
  };
}

export function currentTuning(): GameTuning {
  const raw = (globalThis as { gameConfig?: unknown }).gameConfig;
  return mergeTuning(raw);
}

export function hostLib(): HostLib | null {
  const lib = (globalThis as { lib?: HostLib }).lib;
  return lib ?? null;
}

export function hostLog(...args: unknown[]): void {
  try {
    hostLib()?.log?.(...args);
  } catch {
    // A broken logger must not take the game down.
  }
}

export function matchScore(input: { kills: number; dealt: number; seconds: number; result: "win" | "loss" | "draw" }): number {
  const timeBonus = input.result === "win" ? Math.max(0, 240 - input.seconds) * 5 : 0;
  const winBonus = input.result === "win" ? 500 : 0;
  return Math.max(0, Math.round(input.kills * 1000 + input.dealt + timeBonus + winBonus));
}

export function emptyState(): SavedState {
  return { best: null, board: [] };
}

function asRecord(raw: unknown): BestRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const score = Number(src.score);
  const kills = Number(src.kills);
  const seconds = Number(src.seconds);
  if (!Number.isFinite(score) || !Number.isFinite(kills) || !Number.isFinite(seconds)) return null;
  return { score, kills, seconds };
}

export function parseState(raw: unknown): SavedState {
  if (!raw || typeof raw !== "object") return emptyState();
  const src = raw as Record<string, unknown>;
  const best = asRecord(src.best);
  const board = Array.isArray(src.board) ? src.board.map(Number).filter((n) => Number.isFinite(n)) : [];
  return { best, board };
}

export function applyResult(state: SavedState, next: BestRecord, limit = BOARD_LIMIT): { state: SavedState; rank: number } {
  const best = !state.best || next.score > state.best.score ? next : state.best;
  const all = [...state.board, next.score].sort((a, b) => b - a);
  const rank = all.filter((score) => score > next.score).length + 1;
  return { state: { best, board: all.slice(0, limit) }, rank };
}

export function parseBoard(raw: unknown): BoardRow[] | null {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { entries?: unknown }).entries) ? (raw as { entries: unknown[] }).entries : null;
  if (!list) return null;
  const rows: BoardRow[] = [];
  for (const item of list) {
    if (typeof item === "number" && Number.isFinite(item)) {
      rows.push({ label: "", score: item });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const src = item as Record<string, unknown>;
    const score = Number(src.score ?? src.points);
    if (!Number.isFinite(score)) continue;
    const label = String(src.name ?? src.username ?? src.player ?? "").trim();
    rows.push({ label, score });
  }
  return rows;
}

export function boardLines(rows: BoardRow[], limit = 5): string[] {
  return rows.slice(0, limit).map((row, index) => (row.label ? `${index + 1}. ${row.label} ${row.score}` : `${index + 1}. ${row.score}`));
}

export function memoryStore(seed: Record<string, string> = {}): Store {
  const data = { ...seed };
  return {
    get: (key) => (key in data ? data[key] : null),
    set: (key, value) => {
      data[key] = value;
    },
  };
}

export function browserStore(): Store {
  return {
    get: (key) => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set: (key, value) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        // Private mode still plays; the record just stays in memory for this visit.
      }
    },
  };
}

function readSaved(store: Store): SavedState {
  try {
    const raw = store.get(RECORD_KEY);
    return raw ? parseState(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

function writeSaved(store: Store, state: SavedState): void {
  try {
    store.set(RECORD_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors.
  }
}

export function previewResult(store: Store, next: BestRecord): { best: BestRecord; rank: number; lines: string[] } {
  const applied = applyResult(readSaved(store), next);
  const best = applied.state.best ?? next;
  return { best, rank: applied.rank, lines: boardLines(applied.state.board.map((score) => ({ label: "", score }))) };
}

export function localResult(store: Store, next: BestRecord): { best: BestRecord; rank: number; lines: string[] } {
  const applied = applyResult(readSaved(store), next);
  writeSaved(store, applied.state);
  const best = applied.state.best ?? next;
  return { best, rank: applied.rank, lines: boardLines(applied.state.board.map((score) => ({ label: "", score }))) };
}

export async function publishResult(lib: HostLib | null | undefined, store: Store, next: BestRecord): Promise<{ best: BestRecord; rank: number | null; lines: string[] }> {
  let applied = applyResult(readSaved(store), next);
  writeSaved(store, applied.state);
  try {
    const remote = await lib?.getUserGameState?.();
    if (remote) {
      applied = applyResult(parseState(remote), next);
      writeSaved(store, applied.state);
    }
  } catch (err) {
    try { lib?.log?.("getUserGameState", err); } catch { /* ignore */ }
  }
  const best = applied.state.best ?? next;
  try {
    await lib?.saveUserGameState?.(applied.state);
  } catch (err) {
    try { lib?.log?.("saveUserGameState", err); } catch { /* ignore */ }
  }
  try {
    await lib?.addPlayerScoreToLeaderboard?.(next.score, BOARD_LIMIT);
  } catch (err) {
    try { lib?.log?.("addPlayerScoreToLeaderboard", err); } catch { /* ignore */ }
  }
  let lines = boardLines(applied.state.board.map((score) => ({ label: "", score })));
  let rank: number | null = applied.rank;
  try {
    const remoteBoard = await lib?.getTopNEntriesFromLeaderboard?.(BOARD_LIMIT);
    const parsed = parseBoard(remoteBoard);
    if (parsed && parsed.length) {
      lines = boardLines(parsed);
      const index = parsed.findIndex((row) => row.score === next.score);
      if (index >= 0) rank = index + 1;
    }
  } catch (err) {
    try { lib?.log?.("getTopNEntriesFromLeaderboard", err); } catch { /* ignore */ }
  }
  return { best, rank, lines };
}

export function deadline<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

export function pulseHaptic(kind: keyof typeof HAPTIC, lib: HostLib | null | undefined = hostLib()): void {
  try {
    lib?.haptics?.play?.(HAPTIC[kind]);
  } catch (err) {
    try { lib?.log?.("haptic", err); } catch { /* ignore */ }
  }
}

/** Removes every subscription once, and ignores a second call. */
export class Subscriptions {
  private offs: Array<() => void> = [];

  add(off: () => void): void {
    this.offs.push(off);
  }

  get size(): number {
    return this.offs.length;
  }

  dispose(): void {
    const batch = this.offs;
    this.offs = [];
    for (const off of batch) off();
  }
}
