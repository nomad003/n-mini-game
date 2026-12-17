import { electHost, lobbyStatus } from "./lobby";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(electHost([]) === null, "empty room has no host");
assert(electHost([{ userId: "a", lead: 0 }]) === "a", "the only player hosts even without a claim");
assert(
  electHost([
    { userId: "joiner", lead: 1 },
    { userId: "creator", lead: 2 },
  ]) === "creator",
  "creating the room outranks a solo claim",
);
assert(
  electHost([
    { userId: "b", lead: 2 },
    { userId: "a", lead: 2 },
  ]) === "a",
  "two creators resolve to the smaller id",
);
assert(
  electHost([
    { userId: "b", lead: 0 },
    { userId: "a", lead: 0 },
  ]) === "a",
  "nobody claimed, so the smaller id hosts",
);

const alone = lobbyStatus("1111", 1, true);
assert(alone.includes("还差一名玩家"), "a lone host is told another player is required");
assert(!alone.includes("等待房主开始"), "a lone host is not told to wait for a host");
assert(lobbyStatus("1111", 3, true).includes("开始战斗"), "a host with a full enough room is told to start");
assert(lobbyStatus("1111", 3, false).includes("等待房主开始"), "a guest still waits for the host");

console.log("lobby checks ok");
