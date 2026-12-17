import { isMovementCode, movementCode } from "./keys";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(movementCode({ code: "KeyD", key: "d" }) === "KeyD", "physical D");
assert(movementCode({ code: "KeyA", key: "a" }) === "KeyA", "physical A");
assert(movementCode({ code: "", key: "d" }) === "KeyD", "letter d without a code");
assert(movementCode({ code: "", key: "D" }) === "KeyD", "letter D without a code");
assert(movementCode({ code: "Unidentified", key: "d", keyCode: 68 }) === "KeyD", "unidentified D");
assert(movementCode({ code: "", key: "Process", keyCode: 229 }) === "", "IME composition is not a steer key");
assert(movementCode({ code: "KeyD", key: "Process", keyCode: 229 }) === "KeyD", "physical D still counts during composition");
assert(movementCode({ code: "", key: "d", keyCode: 68 }) === "KeyD", "keyCode 68 agrees with the letter");
assert(isMovementCode("KeyD") && isMovementCode("KeyA") && isMovementCode("ArrowRight") && isMovementCode("Space"), "hull keys are movement");
assert(!isMovementCode("KeyM") && !isMovementCode("KeyC"), "mute and zoom are not movement");

console.log("key checks ok");
