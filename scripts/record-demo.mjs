// Demo video recorder. Needs playwright-core (npm i -D playwright-core) and Edge.
// node scripts/record-demo.mjs http://localhost:3100 <outDir>, then trim/encode with ffmpeg to public/demo.mp4.
// Records a captioned demo of Lifeline (no voice). Usage: node record.mjs <baseUrl> <outDir>
import { chromium } from "playwright-core";

const [, , BASE = "http://localhost:3100", OUT = "."] = process.argv;
const W = 1280, H = 720;

const browser = await chromium.launch({ channel: "msedge" });
const ctx = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  recordVideo: { dir: OUT, size: { width: W, height: H } },
});
const page = await ctx.newPage();
const t0 = Date.now();
const mark = (label) => console.log(`MARK ${label} ${((Date.now() - t0) / 1000).toFixed(2)}`);
const wait = (ms) => page.waitForTimeout(ms);

// ---------- overlays ----------
async function caption(text, top = false) {
  await page.evaluate(([text, top]) => {
    let el = document.getElementById("__cap");
    if (!el) {
      el = document.createElement("div");
      el.id = "__cap";
      el.style.cssText =
        "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;max-width:1000px;" +
        "background:rgba(11,13,16,.92);border:1px solid #2f3640;color:#eceef1;padding:14px 22px;border-radius:12px;" +
        "font:500 21px/1.4 system-ui,'Segoe UI',sans-serif;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.5);" +
        "transition:opacity .3s";
      document.body.appendChild(el);
    }
    el.style.opacity = text ? "1" : "0";
    el.style.bottom = top ? "auto" : "28px";
    el.style.top = top ? "76px" : "auto";
    if (text) el.innerHTML = text;
  }, [text, top]);
}

async function card(html, ms) {
  await page.evaluate((html) => {
    const el = document.createElement("div");
    el.id = "__card";
    el.style.cssText =
      "position:fixed;inset:0;z-index:100000;background:#0b0d10;color:#eceef1;display:flex;flex-direction:column;" +
      "align-items:center;justify-content:center;text-align:center;padding:60px;font-family:system-ui,'Segoe UI',sans-serif;" +
      "opacity:0;transition:opacity .4s";
    el.innerHTML = html;
    document.body.appendChild(el);
    requestAnimationFrame(() => (el.style.opacity = "1"));
  }, html);
  await wait(ms);
  await page.evaluate(() => {
    const el = document.getElementById("__card");
    if (el) {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 400);
    }
  });
  await wait(450);
}

async function highlight(selector) {
  await page.evaluate((sel) => {
    document.querySelectorAll("[data-hl]").forEach((e) => {
      e.style.outline = "";
      e.removeAttribute("data-hl");
    });
    const el = sel && document.querySelector(sel);
    if (el) {
      el.setAttribute("data-hl", "1");
      el.style.outline = "3px solid #7cf3c4";
      el.style.outlineOffset = "4px";
      el.style.borderRadius = "12px";
    }
  }, selector);
}

async function scrollToEl(locator, offset = 80) {
  const box = await locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), Math.max(0, box - offset));
  await wait(1200);
}

const logo =
  '<svg width="72" height="72" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#1a1e25"/>' +
  '<path d="M3 13h4l2-5 3 9 2.5-6 1.5 2H21" fill="none" stroke="#7cf3c4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ---------- pick a live at-risk wallet ----------
const exch = await (await fetch(`${BASE}/api/exchange`)).json();
const pick =
  exch.accounts.find((a) => a.authority && a.riskTier !== "safe" && a.positions?.length === 1) ??
  exch.accounts.find((a) => a.authority);
const wallet = pick.authority;
console.log("demo wallet", wallet, pick.riskTier);

// ---------- 0. title ----------
await page.goto(BASE, { waitUntil: "networkidle" });
await wait(2500);
mark("title");
await card(
  `${logo}<div style="font-size:64px;font-weight:700;margin-top:28px">Lifeline</div>
   <div style="font-size:34px;margin-top:14px">See your liquidation coming.</div>
   <div style="font-size:22px;color:#9aa3ae;margin-top:22px">Live liquidation radar + Telegram alerts for Phoenix perps on Solana</div>`,
  4500,
);

// ---------- 1. problem ----------
await card(
  `<div style="font-size:22px;color:#7cf3c4;letter-spacing:.08em">THE PROBLEM</div>
   <div style="font-size:36px;line-height:1.35;margin-top:22px;max-width:980px">Phoenix traders use leverage. If the price moves against them,
   the position is force-closed and their margin is gone.</div>
   <div style="font-size:26px;color:#9aa3ae;margin-top:26px;max-width:900px">On a cross-margin account the liquidation price moves with every other position, with funding and with open orders, so most traders find out after the fact.</div>`,
  8000,
);

// ---------- 2. radar overview ----------
await caption("Lifeline reads <b>every open Phoenix position</b> straight from Solana and runs <b>Phoenix's own margin engine</b> on each account.");
await highlight("main .grid");
await wait(6000);
await highlight(null);

// ---------- 3. ladder ----------
const ladder = page.locator("section", { hasText: "liquidation ladder" }).first();
await scrollToEl(ladder, 70);
await caption("Liquidation ladder: how much gets force-closed at each price. <span style='color:#338ced'>Blue = longs</span>, <span style='color:#e76624'>orange = shorts</span>.");
await wait(3500);
await page.getByRole("button", { name: "±10%" }).click();
await wait(2200);
await page.getByRole("button", { name: "±25%" }).click();
await wait(2000);

// ---------- 4. markets ----------
const markets = page.locator("section", { hasText: "Click a market" }).first();
await scrollToEl(markets, 70);
await caption("All 115 Phoenix markets: crypto, stocks, commodities, FX. Click one to see its ladder.");
await wait(2000);
await markets.locator("tr", { hasText: "BTC" }).first().click();
await wait(800);
await scrollToEl(ladder, 70);
await wait(3500);

// ---------- 5. stress test ----------
const stress = page.locator("section", { hasText: "Stress test the whole exchange" }).first();
await scrollToEl(stress, 70);
await caption("Stress test: shock prices and re-run the margin engine on <b>every account</b>, cross-margin included.");
await wait(3000);
await stress.getByRole("button", { name: /Crypto −25%/ }).click();
await wait(4500);
await caption("Which markets and sides would be liquidated, and how many accounts drop below initial margin.");
await wait(4500);

// ---------- 6. closest to the edge ----------
const edge = page.locator("section", { hasText: "Closest to the edge" }).first();
await scrollToEl(edge, 70);
await caption("Accounts closest to liquidation, ranked by Phoenix's risk score. Any wallet opens its own view.");
await wait(4500);

// ---------- 7. wallet view ----------
await caption("");
await page.goto(`${BASE}/wallet/${wallet}`, { waitUntil: "networkidle" });
await wait(2500);
const subCard = page.locator("section", { hasText: "Risk score" }).first();
await scrollToEl(subCard, 70);
await caption("For any wallet: risk score, buffer before liquidation, and the liquidation price of every position.");
await wait(6000);

// ---------- 8. how to get safe ----------
const safe = page.getByText("How to get safe").first();
if (await safe.count()) {
  await scrollToEl(safe, 260);
  await page.evaluate(() => {
    const h = [...document.querySelectorAll("div")].find((d) => d.textContent?.trim().startsWith("How to get safe") && d.children.length <= 3);
    const box = h?.closest("div.rounded-lg, div.rounded-xl") ?? h?.parentElement;
    document.querySelectorAll("[data-hl]").forEach((e) => { e.style.outline = ""; e.removeAttribute("data-hl"); });
    if (box) { box.setAttribute("data-hl", "1"); box.style.outline = "3px solid #7cf3c4"; box.style.outlineOffset = "4px"; }
  });
  await caption("The exact USDC deposit that moves the liquidation price 20% away.");
  await wait(5500);
  await highlight(null);
}

// ---------- 9. what-if ----------
const slider = page.locator('input[type="range"]').first();
await scrollToEl(slider, 330);
await caption("What-if: drag a price and the whole account re-prices live: tier, buffer, liquidation prices.");
await wait(1200);
const setVal = (v) =>
  slider.evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);
for (let v = 0; v >= -12; v -= 1) {
  await setVal(v);
  await wait(110);
}
await wait(1500);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
await wait(3000);
for (let v = -12; v <= 0; v += 2) await setVal(v);
await wait(800);

// ---------- 10. alerts ----------
const alerts = page.getByText("Liquidation alerts").first();
await scrollToEl(alerts, 120);
await page.evaluate(() => {
  const a = [...document.querySelectorAll("a")].find((x) => x.textContent?.includes("Get Telegram alerts"));
  if (a) { a.style.outline = "3px solid #7cf3c4"; a.style.outlineOffset = "4px"; }
});
await caption("Pick a threshold and tap <b>Get Telegram alerts</b>: the bot watches the wallet 24/7, no login, no keys.");
await wait(5500);

// ---------- 11. telegram message (real format, live numbers) ----------
const w = await (await fetch(`${BASE}/api/wallet/${wallet}`)).json();
const sub = w.subaccounts[0];
const p = sub.positions[0];
const fmt = (n, d = 2) => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const fix = sub.fixes?.find((f) => f.symbol === p.symbol);
const short = `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;
const msg =
  `🚨 <b>${p.symbol} ${p.side} is ${p.distancePct.toFixed(1)}% from liquidation</b> (${short})<br>` +
  `Mark ${fmt(p.markPriceUsd)} → liquidation ${fmt(p.liquidationPriceUsd)}<br>` +
  `Size ${fmt(p.notionalUsd, 0)} · buffer ${fmt(sub.bufferUsd)}<br>` +
  (fix ? `Fix: deposit ${fmt(fix.depositUsd)} USDC to move ${p.symbol} liquidation 20% away.<br>` : "") +
  `<span style="color:#6ab3f3;text-decoration:underline">Open in Lifeline</span>`;
await caption("");
await card(
  `<div style="font-size:22px;color:#7cf3c4;letter-spacing:.08em">WHAT ARRIVES IN TELEGRAM</div>
   <div style="margin-top:26px;width:560px;background:#17212b;border-radius:18px;padding:18px 18px 22px;text-align:left">
     <div style="display:flex;align-items:center;gap:12px;color:#fff;font-size:20px;font-weight:600">
       <div style="width:40px;height:40px;border-radius:50%;background:#1a1e25;display:flex;align-items:center;justify-content:center">${logo.replace(/72/g, "26")}</div>
       Lifeline Alerts <span style="color:#6d7f8f;font-weight:400;font-size:16px">bot</span>
     </div>
     <div style="margin-top:14px;background:#182533;border-radius:12px;padding:14px 16px;color:#e9eef2;font-size:19px;line-height:1.5">${msg}</div>
   </div>
   <div style="font-size:20px;color:#9aa3ae;margin-top:22px">Alert built from live numbers for this wallet. It fires once per condition and says when the position recovers.</div>`,
  8500,
);

// ---------- 12. why solana ----------
await page.goto(`${BASE}/#how`, { waitUntil: "networkidle" });
await wait(1500);
await page.locator("#how").evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "start" }));
await wait(1200);
await caption("Why Solana: Phoenix's order book is fully on-chain, so every account's margin is public and live. A centralized exchange would never show this.", true);
await wait(8000);

// ---------- 13. trust + end ----------
await caption("");
await card(
  `<div style="font-size:22px;color:#7cf3c4;letter-spacing:.08em">BUILT TO BE TRUSTED</div>
   <div style="font-size:30px;line-height:1.5;margin-top:22px;max-width:960px">
   Checked against Phoenix's trader API: positions and funding match exactly, margin within 1%.<br>
   Read-only: never asks for keys or signatures.</div>`,
  6000,
);
await card(
  `${logo}<div style="font-size:56px;font-weight:700;margin-top:24px">Lifeline</div>
   <div style="font-size:28px;margin-top:12px">See your liquidation coming.</div>
   <div style="font-size:24px;color:#7cf3c4;margin-top:26px">lifeline-one-kappa.vercel.app</div>`,
  4500,
);
mark("end");

const video = page.video();
await ctx.close();
await browser.close();
console.log("video", await video.path());
