import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const out = join(process.cwd(), "public", "brand");
const useCaseOut = join(process.cwd(), "public", "use-cases");
mkdirSync(out, { recursive: true });
mkdirSync(useCaseOut, { recursive: true });

const readRun = (id) => JSON.parse(readFileSync(join(process.cwd(), "data", "runs", `${id}.json`), "utf8"));
const race = readRun("sync-race-4-phones-order-1");
const full = readRun("schedule-35h-daily");
const tight = readRun("schedule-30h-daily");
const swap = readRun("sync-swap-accept-first");

const markSvg = (size) => `<!doctype html>
<html><body style="margin:0;width:${size}px;height:${size}px;overflow:hidden;background:#fff5e7;display:grid;place-items:center">
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="7" fill="#fff5e7"/>
  <path d="M6 20a10 10 0 0 1 20 0z" fill="#e9824f"/>
  <rect x="3" y="22" width="8" height="3" rx="1.5" fill="#a34c30"/>
  <rect x="12" y="22" width="8" height="3" rx="1.5" fill="#362a20"/>
  <rect x="21" y="22" width="8" height="3" rx="1.5" fill="#a34c30"/>
</svg>
</body></html>`;

const ogHtml = `<!doctype html>
<html><body style="margin:0;width:1200px;height:630px;overflow:hidden;font-family:Georgia,serif;background:linear-gradient(180deg,#f3c9a0 0%,#fff1dc 52%,#fff5e7 100%);color:#362a20;position:relative">
  <svg width="1200" height="630" viewBox="0 0 1200 630" style="position:absolute;inset:0">
    <circle cx="930" cy="430" r="150" fill="#e9824f" opacity="0.9"/>
    <path d="M0 490 Q320 410 660 465 T1200 450 L1200 630 L0 630 Z" fill="#ecc9a6"/>
    <path d="M0 540 Q380 475 760 520 T1200 505 L1200 630 L0 630 Z" fill="#d9a582"/>
    <rect x="0" y="575" width="1200" height="55" fill="#a8735a"/>
  </svg>
  <div style="position:relative;padding:72px 84px;max-width:780px">
    <div style="display:flex;align-items:center;gap:18px;margin-bottom:34px">
      <svg width="56" height="56" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="7" fill="#fff5e7"/>
        <path d="M6 20a10 10 0 0 1 20 0z" fill="#e9824f"/>
        <rect x="3" y="22" width="8" height="3" rx="1.5" fill="#a34c30"/>
        <rect x="12" y="22" width="8" height="3" rx="1.5" fill="#362a20"/>
        <rect x="21" y="22" width="8" height="3" rx="1.5" fill="#a34c30"/>
      </svg>
      <span style="font-size:38px;letter-spacing:-0.02em">Rota</span>
    </div>
    <p style="font-family:system-ui,sans-serif;font-size:22px;font-weight:600;color:#a34c30;margin:0 0 18px">Offline shift scheduling with one verdict per claim</p>
    <h1 style="font-size:56px;line-height:1.08;font-weight:400;margin:0 0 22px">Two offline phones can claim the last shift. Only one gets it.</h1>
    <p style="font-family:system-ui,sans-serif;font-size:23px;line-height:1.45;color:#6e5e50;margin:0">Durable phone logs, one server ledger, and a seeded cafe week solved with CP-SAT.</p>
  </div>
</body></html>`;

const cardShell = (eyebrow, heading, rows) => `<!doctype html>
<html><body style="margin:0;width:800px;height:480px;overflow:hidden;font-family:system-ui,sans-serif;background:#fff5e7;color:#362a20;padding:32px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between">
  <div>
    <div style="font-size:15px;font-weight:600;color:#a34c30;margin-bottom:8px">${eyebrow}</div>
    <div style="font-family:Georgia,serif;font-size:30px;line-height:1.15;margin-bottom:22px">${heading}</div>
    <div style="display:flex;flex-direction:column;gap:12px">
      ${rows.map(([left, right, bg, fg]) => `
        <div style="display:flex;align-items:center;justify-content:space-between;background:#ffffff;border:1px solid #e5d5c2;border-radius:12px;padding:14px 18px">
          <span style="font-size:17px;font-weight:600">${left}</span>
          <span style="font-size:14px;font-weight:600;padding:5px 12px;border-radius:999px;background:${bg};color:${fg}">${right}</span>
        </div>`).join("")}
    </div>
  </div>
  <div style="font-size:13px;color:#6e5e50">Seeded run output from @rota/sync and rota_solver.py</div>
</body></html>`;

const finalOps = (run) =>
  (run.frames.at(-1)?.phones ?? []).flatMap((p) =>
    p.ops.map((op) => ({ name: p.name, label: op.label, status: op.status, seq: op.seq, reason: op.reason }))
  );

const raceRows = finalOps(race).slice(0, 4).map((o) => [
  `${o.name} · ${o.seq ? `seq #${o.seq}` : o.label}`,
  o.status === "confirmed" || o.status === "accepted" ? "Confirmed" : `Rejected (${o.reason ?? o.status})`,
  o.status === "confirmed" || o.status === "accepted" ? "#e3eedf" : "#f8e1d8",
  o.status === "confirmed" || o.status === "accepted" ? "#2c6246" : "#963b2a",
]);

const scheduleRows = [
  ["Solver status", full.solver.status, "#e3eedf", "#2c6246"],
  ["Slots filled", `${full.totals.filled} of ${full.totals.slots}`, "#e3eedf", "#2c6246"],
  ["Weekly cap", `${full.settings.weeklyHours} hours / person`, "#fbecd9", "#362a20"],
  ["Late shift spread", `within ${full.solver.metrics.undesirableSpread} per person`, "#fbecd9", "#362a20"],
];

const tightRows = [
  ["Solver status", tight.solver.status, "#f8e1d8", "#963b2a"],
  ["Weekly cap", `${tight.settings.weeklyHours} hours / person`, "#f7e5bf", "#775021"],
  ["Filled slots", `${tight.totals.filled} of ${tight.totals.slots}`, "#fbecd9", "#362a20"],
  ["Open for claims", `${tight.totals.open} open slots`, "#f7e5bf", "#775021"],
];

const swapRows = finalOps(swap).slice(0, 4).map((o) => [
  `${o.name} · ${o.label}`,
  o.status === "confirmed" || o.status === "accepted" ? "Confirmed" : `Rejected (${o.reason ?? o.status})`,
  o.status === "confirmed" || o.status === "accepted" ? "#e3eedf" : "#f8e1d8",
  o.status === "confirmed" || o.status === "accepted" ? "#2c6246" : "#963b2a",
]);

const browser = await chromium.launch();
const page = await browser.newPage();

for (const [name, size] of [
  ["favicon-16.png", 16],
  ["favicon-32.png", 32],
  ["apple-touch-icon.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(markSvg(size));
  await page.screenshot({ path: join(out, name) });
}

await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(ogHtml);
await page.screenshot({ path: join(out, "og.png") });

await page.setViewportSize({ width: 800, height: 480 });
for (const [name, html] of [
  ["race.png", cardShell("Offline sync race", "Four phones claim the last slot", raceRows)],
  ["schedule.png", cardShell("CP-SAT schedule run", "Full cafe week under a 35-hour cap", scheduleRows)],
  ["shifts.png", cardShell("Tight cap run", "Open shifts left for staff claims", tightRows)],
  ["swap.png", cardShell("Offline swap conflict", "Accept and withdraw arrive out of order", swapRows)],
]) {
  await page.setContent(html);
  await page.screenshot({ path: join(useCaseOut, name) });
}

await browser.close();
console.log("brand and use-case assets written");
