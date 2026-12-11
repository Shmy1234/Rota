const MINUTE_MS = 60_000;
const formatters = new WeakMap();

function formatterFor(org) {
  if (!formatters.has(org)) {
    const options = { timeZone: org.timezone, year: "numeric", month: "2-digit", day: "2-digit" };
    formatters.set(org, new Intl.DateTimeFormat("en-CA", options));
  }
  return formatters.get(org);
}

export function localDateOf(org, instant) {
  return formatterFor(org).format(new Date(instant));
}

export function lastMinuteDateOf(org, instant) {
  return formatterFor(org).format(new Date(Date.parse(instant) - MINUTE_MS));
}
