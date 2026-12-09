const runPending = process.env.ACCEPTANCE_RUN_PENDING === "1";

export function pendingUntil(milestone, options = {}) {
  if (runPending) return { ...options };
  return { ...options, expectFailure: `pending: ${milestone} is not implemented yet` };
}
