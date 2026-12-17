/** Astrocade build stand-in. No signaling, no trystero. */

export function randomRoomCode(): string {
  return "BOTS";
}

export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}

export class RoomClient {
  readonly code: string;
  host: boolean;
  connected = false;
  slot: number | null = null;

  constructor(code: string, host: boolean, _handlers: object) {
    this.code = code;
    this.host = host;
  }

  get userId(): string {
    return "";
  }

  send(_msg: unknown): void {}

  sendReady(_id: string): void {}

  sendAgain(_id: string): void {}

  begin(): void {}

  close(): void {}
}
