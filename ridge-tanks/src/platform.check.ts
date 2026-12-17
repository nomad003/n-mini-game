import {
  DEFAULT_TUNING,
  Subscriptions,
  applyResult,
  deadline,
  emptyState,
  localResult,
  matchScore,
  memoryStore,
  mergeTuning,
  parseBoard,
  publishResult,
  pulseHaptic,
} from "./platform";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const blank = mergeTuning(undefined);
assert(blank.enemyCount === 1 && blank.playerHp === 1 && blank.reload === 1 && blank.moveSpeed === 1, "missing config keeps the defaults");
assert(blank.enemyCount === DEFAULT_TUNING.enemyCount, "default enemy count is 1");

const tuned = mergeTuning({ enemyCount: 4, playerHp: 2, reload: 0.5, moveSpeed: 1.5, extra: true });
assert(tuned.enemyCount === 4 && tuned.playerHp === 2 && tuned.reload === 0.5 && tuned.moveSpeed === 1.5, "config overrides the four tuning fields");
assert(mergeTuning({ enemyCount: 0 }).enemyCount === 1, "enemy count stays at least 1");
assert(mergeTuning({ enemyCount: 9 }).enemyCount === 7, "enemy count stays at most 7");
assert(mergeTuning({ playerHp: 99 }).playerHp === 4, "hp multiplier is capped");

const win = matchScore({ kills: 5, dealt: 1000, seconds: 40, result: "win" });
const loss = matchScore({ kills: 1, dealt: 100, seconds: 40, result: "loss" });
assert(win > loss, "a win scores higher than a short loss");
assert(matchScore({ kills: 2, dealt: 0, seconds: 10, result: "draw" }) === 2000, "kills are worth 1000 each");

const first = applyResult(emptyState(), { score: 100, kills: 1, seconds: 20 });
assert(first.state.best?.score === 100 && first.rank === 1, "the first score is the best and rank 1");
const second = applyResult(first.state, { score: 50, kills: 0, seconds: 30 });
assert(second.state.best?.score === 100 && second.rank === 2, "a lower score keeps the old best");
const third = applyResult(second.state, { score: 400, kills: 3, seconds: 15 });
assert(third.state.best?.score === 400 && third.rank === 1 && third.state.board[0] === 400, "a higher score replaces the best and leads the board");

const store = memoryStore();
const local = localResult(store, { score: 80, kills: 1, seconds: 12 });
assert(local.best.score === 80 && local.rank === 1 && local.lines[0] === "1. 80", "no lib falls back to the local store");
const again = localResult(store, { score: 40, kills: 0, seconds: 20 });
assert(again.best.score === 80 && again.rank === 2, "the stored best survives a worse run");

const calls: string[] = [];
const lib = {
  getUserGameState: () => ({ best: { score: 10, kills: 0, seconds: 1 }, board: [10] }),
  saveUserGameState: (state: unknown) => {
    calls.push("save");
    void state;
  },
  addPlayerScoreToLeaderboard: (score: number, count: number) => {
    calls.push(`add:${score}:${count}`);
  },
  getTopNEntriesFromLeaderboard: () => [{ name: "垚", score: 900 }, { score: 80 }],
  haptics: { play: (style: string) => calls.push(`hap:${style}`) },
  log: (...args: unknown[]) => calls.push(`log:${String(args[0])}`),
};
const remote = await publishResult(lib, memoryStore(), { score: 80, kills: 1, seconds: 12 });
assert(calls.includes("save") && calls.includes("add:80:20"), "a lib receives the save and the leaderboard add");
assert(remote.rank === 2 && remote.lines[0] === "1. 垚 900", "remote board rows become the end-screen lines");
assert(remote.best.score === 80, "80 replaces a remote best of 10");

const broken = {
  getUserGameState: () => {
    throw new Error("nope");
  },
  saveUserGameState: () => {
    throw new Error("nope");
  },
  addPlayerScoreToLeaderboard: () => {
    throw new Error("nope");
  },
  getTopNEntriesFromLeaderboard: () => {
    throw new Error("nope");
  },
  haptics: { play: () => { throw new Error("nope"); } },
  log: () => {
    throw new Error("log broke");
  },
};
const fallen = await publishResult(broken, memoryStore(), { score: 15, kills: 0, seconds: 3 });
assert(fallen.best.score === 15 && fallen.rank === 1, "a throwing lib falls back to local scoring");
pulseHaptic("fire", broken);
pulseHaptic("destroy", null);

const late = deadline(new Promise<string>(() => undefined), 20, "local");
assert(await late === "local", "a hanging lib call gives up and uses the local result");

const subs = new Subscriptions();
let n = 0;
subs.add(() => { n += 1; });
subs.add(() => { n += 1; });
assert(subs.size === 2, "subscriptions track each listener");
subs.dispose();
subs.dispose();
assert(n === 2 && subs.size === 0, "dispose runs each cleanup once");

assert(parseBoard([3, 1])?.[0].score === 3, "a numeric board still parses");

console.log("platform checks ok");
