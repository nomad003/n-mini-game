export interface KeyLike {
  code?: string;
  key?: string;
  keyCode?: number;
}

const CODE_BY_LETTER: Record<string, string> = {
  w: "KeyW",
  a: "KeyA",
  s: "KeyS",
  d: "KeyD",
  " ": "Space",
};

const CODE_BY_KEY_CODE: Record<number, string> = {
  87: "KeyW",
  65: "KeyA",
  83: "KeyS",
  68: "KeyD",
  32: "Space",
  37: "ArrowLeft",
  38: "ArrowUp",
  39: "ArrowRight",
  40: "ArrowDown",
};

/** Physical movement key. Falls back to the typed letter when `code` is blank. */
export function movementCode(event: KeyLike): string {
  const code = event.code ?? "";
  if (code && code !== "Unidentified") return code;
  const letter = CODE_BY_LETTER[(event.key ?? "").toLowerCase()];
  if (letter) return letter;
  const keyCode = event.keyCode ?? 0;
  if (keyCode === 229) return "";
  return CODE_BY_KEY_CODE[keyCode] ?? "";
}

export function isMovementCode(code: string): boolean {
  return code === "KeyW" || code === "KeyA" || code === "KeyS" || code === "KeyD" || code === "Space" || code.startsWith("Arrow");
}
