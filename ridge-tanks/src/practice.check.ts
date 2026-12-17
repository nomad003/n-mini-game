import { BOT_SPOTS, ENEMY_DEFAULT, botRoster, readEnemyCount, resolveEnemyCount } from "./practice";
import { circleBlocked } from "./terrain";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(ENEMY_DEFAULT === 1, "a first visit faces one enemy");
assert(readEnemyCount(null) === 1, "missing storage is one enemy");
assert(readEnemyCount("") === 1, "blank storage is one enemy");
assert(readEnemyCount("0") === 1 && readEnemyCount("8") === 1, "counts outside 1–7 fall back to one");
assert(readEnemyCount("3") === 3 && readEnemyCount("7") === 7, "a saved count from 1 to 7 is kept");
assert(resolveEnemyCount(null, 4) === 4 && resolveEnemyCount("", 5) === 5, "a configured default is used when nothing is saved");
assert(resolveEnemyCount("2", 4) === 2, "a saved count beats the configured default");
assert(botRoster("medium", 1).length === 1, "one slot stays one slot");
assert(botRoster("heavy", 7).length === 7, "seven is the match cap besides the player");
assert(BOT_SPOTS.length === 7, "there is one pad per enemy slot");

for (let i = 0; i < BOT_SPOTS.length; i++) {
  const spot = BOT_SPOTS[i];
  assert(!circleBlocked(spot.x, spot.z, 2.3), `pad ${i} is clear of cover`);
  assert(Math.hypot(spot.x, spot.z + 40) > 20, `pad ${i} is not on the player`);
  for (let j = i + 1; j < BOT_SPOTS.length; j++) {
    const other = BOT_SPOTS[j];
    const dist = Math.hypot(spot.x - other.x, spot.z - other.z);
    assert(dist >= 14, `pads ${i} and ${j} overlap (${dist.toFixed(1)}m)`);
  }
}

console.log("practice checks ok");
