export function firstReason(checks) {
  for (const check of checks) {
    const reason = check();
    if (reason) return reason;
  }
  return null;
}

export const accepted = (model) => ({ ok: true, model });
export const rejected = (verdict) =>
  typeof verdict === "string" ? { ok: false, reason: verdict } : { ok: false, ...verdict };
