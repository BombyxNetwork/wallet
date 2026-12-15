import { chromium } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const raw = resolve("store/raw");
const img = (n: string) => "data:image/png;base64," + readFileSync(`${raw}/${n}.png`).toString("base64");
const logo = "data:image/svg+xml;base64," + readFileSync("public/bombyx.svg").toString("base64");
const silk = "data:image/svg+xml;base64," + readFileSync("public/silk.svg").toString("base64");
const font = "data:font/woff2;base64," + readFileSync("public/fonts/inter-variable.woff2").toString("base64");
const slides = [
  ["1-home", "home", "All you hold,<br>at a glance.", "Balances, BRC-1 tokens and recent activity for every account."],
  ["2-review", "token-review", "Check before<br>you send.", "Full recipient address, exact amount and network fee on every transfer."],
  ["3-contract", "approve-call", "Know what a<br>contract will do.", "Each call is simulated first. See the instruction and your token changes."],
  ["4-connect", "approve-connect", "You choose what<br>each site sees.", "Connect one account per site. Every signature needs your approval."],
  ["5-activity", "activity", "Every transfer,<br>in one place.", "Follow payments as they confirm. Add accounts from the same 24 words."],
] as const;
const css = `@font-face{font-family:I;src:url(${font});font-weight:100 900}*{box-sizing:border-box}body{margin:0;font-family:I,Arial;-webkit-font-smoothing:antialiased}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage();
mkdirSync("store", { recursive: true });
for (const [file, shot, title, sub] of slides) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<style>${css}
body{width:1280px;height:800px;overflow:hidden;position:relative;background:radial-gradient(ellipse at 78% 46%,#2c2823 0,#12110f 58%,#080807 100%);color:#f6f3ec;display:flex;align-items:center;justify-content:space-between;padding:0 120px 0 112px}
body:before{content:"";position:absolute;inset:120px -80px 120px 520px;background:center/100% 100% no-repeat url(${silk});filter:invert(1);opacity:.16;mask-image:linear-gradient(90deg,transparent,#000 30%,#000 70%,transparent)}
section{width:560px;position:relative}
.b{display:flex;align-items:center;gap:12px;font-size:21px;font-weight:560;color:#d7bd8a;letter-spacing:-.02em}
.b img{width:30px;filter:invert(1)}
h1{font-size:68px;line-height:1.04;letter-spacing:-.055em;font-weight:600;margin:34px 0 26px}
p{font-size:23px;line-height:1.45;color:#bdb6aa;margin:0;letter-spacing:-.015em;max-width:500px}
.f{position:relative;border-radius:34px;padding:10px;background:#ffffff14;box-shadow:0 40px 120px #000a,0 0 0 1px #ffffff1c}
.f img{display:block;width:375px;height:600px;border-radius:26px}
</style><section><div class="b"><img src="${logo}">Bombyx Wallet</div><h1>${title}</h1><p>${sub}</p></section><div class="f"><img src="${img(shot)}"></div>`);
  await page.screenshot({ path: `store/${file}.png` });
}
await page.setViewportSize({ width: 440, height: 280 });
await page.setContent(`<style>${css}
body{width:440px;height:280px;overflow:hidden;position:relative;background:radial-gradient(ellipse at 70% 40%,#2c2823,#0c0b0a 70%);color:#f6f3ec;display:flex;flex-direction:column;justify-content:center;padding:0 40px}
body:before{content:"";position:absolute;inset:40px -40px;background:center/100% 100% no-repeat url(${silk});filter:invert(1);opacity:.2;mask-image:linear-gradient(90deg,transparent,#000 50%)}
img{width:46px;filter:invert(1);position:relative}
h1{font-size:40px;letter-spacing:-.05em;font-weight:600;margin:18px 0 8px;position:relative}h1 span{font-weight:380}
p{margin:0;font-size:16px;color:#c9c1b3;position:relative;letter-spacing:-.01em}
</style><img src="${logo}"><h1>Bombyx <span>Wallet</span></h1><p>Post-quantum wallet for BOMX and tokens</p>`);
await page.screenshot({ path: "store/promo-440x280.png" });
await browser.close();
