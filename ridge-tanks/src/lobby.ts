export interface SeatClaim {
  userId: string;
  lead: number;
}

/** Highest lead wins. Equal leads break toward the smaller id so every peer agrees. */
export function electHost(seats: SeatClaim[]): string | null {
  if (seats.length === 0) return null;
  let best = seats[0];
  for (const seat of seats) {
    if (seat.lead > best.lead || (seat.lead === best.lead && seat.userId < best.userId)) best = seat;
  }
  return best.userId;
}

export function lobbyStatus(code: string, count: number, host: boolean, max = 8): string {
  const head = `房间 ${code} · ${count}/${max}`;
  if (host && count < 2) return `${head} · 还差一名玩家才能开始`;
  if (host) return `${head} · 你是房主，点「开始战斗」`;
  return `${head} · 等待房主开始`;
}
