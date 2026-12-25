// What does the browser itself do, without any framework: to which line does "back" return when the address holds a section?
import { createRequire } from "node:module"; import http from "node:http";
const pw = createRequire(process.env.PW_FROM ?? "/tmp/")("playwright");
const engine = process.argv[2] || "chromium";
const html = (extra) => `<!doctype html><style>html{scroll-behavior:${extra.smooth ? "smooth" : "auto"}}div{height:2000px;border:1px solid}</style><a id=la href="#a">a</a> <a id=lb href="#b">b</a><div>0</div><div id=a>a</div><div id=b>b</div><div>end</div><script>${extra.script ?? ""}</script>`;
const variants = {
  "plain": {}, "smooth": { smooth: true },
  "note written on popstate": { script: "addEventListener('popstate', e => { if (!e.state) history.replaceState({ note: 1 }, '') })" },
  "note written on hashchange": { script: "addEventListener('hashchange', e => { if (!history.state) history.replaceState({ note: 1 }, '') })" },
};
const server = http.createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end(html(variants[decodeURIComponent(req.url.slice(1))] ?? {})); }).listen(3199);
const browser = await pw[engine].launch();
for (const name of Object.keys(variants)) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  await page.goto("http://127.0.0.1:3199/" + encodeURIComponent(name));
  const y = () => page.evaluate(() => Math.round(scrollY));
  await page.evaluate(() => la.click()); await page.waitForTimeout(1200); const a = await y();
  await page.evaluate(() => scrollBy({ top: 700, behavior: "instant" })); await page.waitForTimeout(500); const left = await y();
  await page.evaluate(() => lb.click()); await page.waitForTimeout(1200); const b = await y();
  await page.goBack(); await page.waitForTimeout(1200); const back = await y();
  await page.goBack(); await page.waitForTimeout(1200); const top = await y();
  await page.goForward(); await page.waitForTimeout(1200); const forward = await y();
  console.log(engine, name.padEnd(28), `#a at ${a}, left it from ${left}, #b at ${b}; back to #a: ${back}; back to the start: ${top}; forward to #a: ${forward}`);
  await page.close();
}
await browser.close(); server.close();
