import { compareHlc } from "./clock.js";

export function compareStamps(a, b) {
  const byClock = compareHlc(a.hlc, b.hlc);
  if (byClock !== 0) return byClock;
  if (a.clientId !== b.clientId) return a.clientId < b.clientId ? -1 : 1;
  if (a.clientSeq !== b.clientSeq) return a.clientSeq < b.clientSeq ? -1 : 1;
  return 0;
}
