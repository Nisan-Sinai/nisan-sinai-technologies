import { BASE, PAGES, PUBLIC_ORIGIN, pool, reporter } from "./lib.mjs";

const r = reporter("http");
const live = BASE.startsWith("https://");
const UA = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36" };
const get = (url, init = {}) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(25_000), ...init, headers: { ...UA, ...init.headers } });
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
const decode = (text) => text?.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const toBase = (url) => url.replace(PUBLIC_ORIGIN, BASE);

function secure(headers, where) {
  const csp = headers.get("content-security-policy") ?? "";
  r.check(`security headers ${where}`, csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'")
    && headers.get("x-frame-options") === "DENY" && headers.get("x-content-type-options") === "nosniff"
    && headers.get("referrer-policy") === "strict-origin-when-cross-origin" && Boolean(headers.get("permissions-policy"))
    && (!live || /max-age=\d{7,}/.test(headers.get("strict-transport-security") ?? "")), Object.fromEntries(headers));
}

// 1. Every public page
const documents = new Map();
const titles = new Map();
const descriptions = new Map();
const external = new Map();
const internal = new Map();
await pool(PAGES, 4, async (path) => {
  const response = await get(BASE + path);
  const html = await response.text();
  documents.set(path, html);
  r.check(`200 ${path}`, response.status === 200, response.status);
  secure(response.headers, path);
  if (live) r.check(`compressed ${path}`, /br|gzip|zstd/.test(response.headers.get("content-encoding") ?? ""), response.headers.get("content-encoding"));
  const english = path === "/en" || path.startsWith("/en/");
  const root = html.match(/<html[^>]*>/)[0];
  r.check(`lang and dir ${path}`, attr(root, "lang") === (english ? "en" : "he") && attr(root, "dir") === (english ? "ltr" : "rtl"), root);

  const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1]) ?? "";
  const metas = [...html.matchAll(/<meta [^>]*>/g)].map((match) => match[0]);
  const meta = (key) => decode(attr(metas.find((tag) => attr(tag, "name") === key || attr(tag, "property") === key) ?? "", "content"));
  const description = meta("description") ?? "";
  r.check(`title present ${path}`, title.length > 0, title);
  if (!/ניסן סיני|Nisan Sinai/.test(title)) r.info(`title without the business name ${path}`, title);
  if (title.length > 70) r.info(`long title ${path}`, `${title.length}: ${title}`);
  if (description.length > 170 || description.length < 60) r.info(`description length ${path}`, `${description.length}: ${description}`);
  r.check(`unique title ${path}`, !titles.has(title), `same as ${titles.get(title)}`);
  r.check(`unique description ${path}`, !descriptions.has(description), `same as ${descriptions.get(description)}`);
  titles.set(title, path); descriptions.set(description, path);

  const links = [...html.matchAll(/<link [^>]*>/g)].map((match) => match[0]);
  const canonical = attr(links.find((tag) => attr(tag, "rel") === "canonical") ?? "", "href");
  const expected = PUBLIC_ORIGIN + (path === "/" ? "" : path);
  r.check(`canonical ${path}`, canonical === expected || canonical === `${expected}/`, canonical);
  const alternates = Object.fromEntries(links.filter((tag) => /hreflang="/i.test(tag)).map((tag) => [tag.match(/hreflang="([^"]+)"/i)[1], attr(tag, "href").replace(/\/$/, "")]));
  const hebrew = english ? path.slice(3) : path === "/" ? "" : path;
  r.check(`hreflang ${path}`, alternates.he === PUBLIC_ORIGIN + hebrew && alternates.en === `${PUBLIC_ORIGIN}/en${hebrew}` && alternates["x-default"] === PUBLIC_ORIGIN + hebrew, alternates);
  r.check(`share card ${path}`, Boolean(meta("og:title") && meta("og:description") && meta("twitter:card")) && meta("og:image") === `${PUBLIC_ORIGIN}/${english ? "og-en" : "og"}.png`
    && (meta("og:url") ?? "").replace(/\/$/, "") === expected, { title: meta("og:title"), image: meta("og:image"), url: meta("og:url") });
  r.check(`indexable ${path}`, /^index/.test(meta("robots") ?? "") && !response.headers.get("x-robots-tag"), meta("robots"));

  const body = html.slice(html.indexOf("<body"));
  const visible = body.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ");
  r.check(`one h1 ${path}`, (visible.match(/<h1[\s>]/g) ?? []).length === 1);
  const text = decode(visible.replace(/<[^>]+>/g, " "));
  r.check(`no placeholders ${path}`, !/undefined|\bnull\b|\bNaN\b|\[object|\{email\}|[Ll]orem|TODO|Invalid Date/.test(text), text.match(/.{20}(undefined|\bnull\b|\bNaN\b|\[object|\{email\}|[Ll]orem|TODO|Invalid Date).{20}/)?.[0]);
  const ids = [...visible.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  r.check(`unique ids ${path}`, new Set(ids).size === ids.length, ids.filter((id, index) => ids.indexOf(id) !== index));
  r.check(`images have alt ${path}`, [...visible.matchAll(/<img [^>]*>/g)].every((match) => /\salt="[^"]+"/.test(match[0])));
  const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => match[1]);
  let parsed = true;
  try { schemas.forEach((schema) => JSON.parse(schema)); } catch { parsed = false; }
  r.check(`structured data parses ${path}`, schemas.length > 0 && parsed, schemas.length);

  for (const match of visible.matchAll(/<a [^>]*>/g)) {
    const href = decode(attr(match[0], "href"));
    if (!href) { r.check(`link has an address ${path}`, false, match[0]); continue; }
    if (/^(mailto|tel):/.test(href)) { external.set(href, path); continue; }
    if (href.startsWith("http") && !href.startsWith(PUBLIC_ORIGIN)) {
      external.set(href, path);
      if (/target="_blank"/.test(match[0])) r.check(`new tab is isolated ${path} ${href}`, /rel="[^"]*noopener/.test(match[0]), match[0]);
      continue;
    }
    const target = new URL(href, BASE + path);
    internal.set(target.pathname + target.hash, path);
  }
});

// 2. Internal links, with the place on the page they point at
await pool(internal, 4, async ([href, from]) => {
  const target = new URL(href, BASE);
  if (!documents.has(target.pathname)) {
    const response = await get(BASE + target.pathname);
    documents.set(target.pathname, response.status === 200 ? await response.text() : "");
    r.check(`internal link ${target.pathname}`, response.status === 200, `${response.status}, linked from ${from}`);
  }
  if (target.hash) r.check(`anchor ${href}`, documents.get(target.pathname).includes(`id="${decodeURIComponent(target.hash.slice(1))}"`), `linked from ${from}`);
});
r.info("internal links", internal.size);

// 3. External links
const outside = [...external].filter(([href]) => href.startsWith("http"));
r.info("mail and phone links", [...external.keys()].filter((href) => !href.startsWith("http")));
if (live) await pool(outside, 4, async ([href, from]) => {
  try {
    const response = await fetch(href, { headers: { ...UA, "accept-language": "he,en;q=0.8", accept: "text/html" }, signal: AbortSignal.timeout(25_000) });
    const page = await response.text();
    const title = page.match(/<title[^>]*>([^<]*)/)?.[1]?.trim();
    // Some networks refuse every automated visitor, which says nothing about the link.
    const refusesRobots = [401, 403, 405, 429, 999].includes(response.status);
    if (refusesRobots) r.info(`external link refuses robots ${href}`, response.status);
    else r.check(`external link ${href}`, response.ok, `${response.status}, linked from ${from}`);
    r.info(`external target ${href}`, `${response.status} ${response.url} "${title}"`);
  } catch (error) { r.check(`external link ${href}`, false, `${error.cause?.code ?? error.name}, linked from ${from}`); }
});

// 4. Search files
const sitemap = await (await get(`${BASE}/sitemap.xml`)).text();
const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname);
r.check("sitemap lists exactly the public pages", listed.length === PAGES.length && PAGES.every((path) => listed.includes(path)), { listed: listed.length, missing: PAGES.filter((path) => !listed.includes(path)), extra: listed.filter((path) => !PAGES.includes(path)) });
const robots = await (await get(`${BASE}/robots.txt`)).text();
r.check("robots.txt", robots.includes("Allow: /") && robots.includes(`${PUBLIC_ORIGIN}/sitemap.xml`), robots);
for (const file of ["/llms.txt", "/llms-full.txt"]) {
  const response = await get(BASE + file);
  const text = await response.text();
  r.check(`${file} is public text`, response.status === 200 && /text\/(plain|markdown)/.test(response.headers.get("content-type")) && !/undefined|\{email\}/.test(text), response.headers.get("content-type"));
}
const manifest = await (await get(`${BASE}/site.webmanifest`)).json();
await pool([...manifest.icons.map((icon) => icon.src), "/favicon.ico", "/apple-touch-icon.png", "/og.png", "/og-en.png", "/app-icon-192.png"], 4, async (file) => {
  const response = await get(BASE + file);
  const bytes = (await response.arrayBuffer()).byteLength;
  r.check(`file ${file}`, response.status === 200 && /^image\//.test(response.headers.get("content-type")), `${response.status} ${response.headers.get("content-type")}`);
  if (file.startsWith("/og")) r.check(`share image is under 300 KB ${file}`, bytes < 300_000, bytes);
});

// 5. Addresses that must not exist, and addresses written slightly differently
await pool(["/no-such-page", "/en/no-such-page", "/blog/no-such-post", "/en/blog/no-such-post", "/services/no-such-service", "/en/services/no-such-service", "/en/a/b/c", "/%D7%A9%D7%9C%D7%95%D7%9D",
  "/.env", "/.git/config", "/package.json", "/supabase/config.toml", "/wp-login.php", "/api/no-such-api", "/BLOG"], 4, async (path) => {
  const response = await get(BASE + path);
  const html = await response.text();
  r.check(`404 ${path}`, response.status === 404, response.status);
  secure(response.headers, `404 ${path}`);
  const english = path.startsWith("/en/");
  r.check(`404 page content ${path}`, html.includes(english ? "Page not found" : "העמוד לא נמצא") && /<meta name="robots" content="[^"]*noindex/.test(html), html.slice(0, 160));
});
for (const [from, to] of [["/blog/", "/blog"], ["/en/", "/en"]]) {
  const response = await get(BASE + from);
  r.check(`one address per page ${from}`, response.status === 308 && new URL(response.headers.get("location"), BASE).pathname === to, `${response.status} ${response.headers.get("location")}`);
}
const query = await (await get(`${BASE}/?utm_source=facebook&fbclid=abc`)).text();
r.check("a link with campaign tags keeps the clean canonical", query.includes(`rel="canonical" href="${PUBLIC_ORIGIN}`) && !/rel="canonical" href="[^"]*utm/.test(query));

// 6. The enquiry address: only requests it must refuse, so nothing is stored
const good = { name: "QA", phone: "050-0000000", message: "QA check, must be refused.", consent: "accepted" };
const post = (body, type = "application/json") => get(`${BASE}/api/leads`, { method: "POST", headers: { "content-type": type }, body });
for (const [name, status, response] of [
  ["GET is refused", 405, await get(`${BASE}/api/leads`)],
  ["plain text is refused", 415, await post("hello", "text/plain")],
  ["a browser form post is refused", 415, await post("name=x", "application/x-www-form-urlencoded")],
  ["broken JSON is refused", 400, await post("{")],
  ["a list is refused", 400, await post("[]")],
  ["null is refused", 400, await post("null")],
  ["a huge message is refused", 413, await post(JSON.stringify({ ...good, message: "x".repeat(13_000) }))],
  ["an empty form is refused", 422, await post("{}")],
  ["no consent is refused", 422, await post(JSON.stringify({ ...good, consent: "" }))],
  ["letters as a phone are refused", 422, await post(JSON.stringify({ ...good, phone: "call me please" }))],
  ["a short message is refused", 422, await post(JSON.stringify({ ...good, message: "hi" }))],
  ["a bad email is refused", 422, await post(JSON.stringify({ ...good, email: "a@b" }))],
  ["an unknown service is refused", 422, await post(JSON.stringify({ ...good, service: "hack" }))],
  ["numbers instead of text are refused", 422, await post(JSON.stringify({ ...good, name: 12345 }))],
  ["a long name is refused", 422, await post(JSON.stringify({ ...good, name: "x".repeat(81) }))],
]) {
  r.check(`API: ${name}`, response.status === status, response.status);
  if (status !== 405) secure(response.headers, `API: ${name}`);
  r.check(`API: ${name}, closed to other sites`, !response.headers.get("access-control-allow-origin"));
}

// 7. Release, region, admin
const health = await get(`${BASE}/api/health`);
r.info("release", `${JSON.stringify(await health.json())} x-vercel-id=${health.headers.get("x-vercel-id")} cache=${health.headers.get("cache-control")}`);
const admin = await get(`${BASE}/admin`);
const adminHtml = await admin.text();
r.check("admin is not indexed", /<meta name="robots" content="noindex, nofollow"/.test(adminHtml));
secure(admin.headers, "/admin");
r.check("admin page holds no secret key", !/sb_secret_|service_role|re_[A-Za-z0-9]{8}/.test(adminHtml));
const relay = await get(`${BASE}/admin/preview?host=evil.example&sig=abc`);
r.check("sign-in relay cannot be sent elsewhere", relay.status === 307 && new URL(relay.headers.get("location"), BASE).pathname === "/admin" && !relay.headers.get("location").includes("evil"), relay.headers.get("location"));

// 8. Scripts: no secrets, no source maps
const scripts = new Set([...documents.values(), adminHtml].flatMap((html) => [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)/g)].map((match) => match[1])));
let scriptBytes = 0;
await pool(scripts, 6, async (file) => {
  const response = await get(BASE + file);
  const code = await response.text();
  scriptBytes += code.length;
  r.check(`script loads ${file.split("/").pop()}`, response.status === 200, response.status);
  r.check(`script holds no secret ${file.split("/").pop()}`, !/sb_secret_|service_role|re_[A-Za-z0-9]{12,}|-----BEGIN/.test(code));
  if (live) r.check(`script is cached ${file.split("/").pop()}`, /immutable/.test(response.headers.get("cache-control") ?? ""), response.headers.get("cache-control"));
  const map = await get(`${BASE}${file}.map`);
  r.check(`no source map ${file.split("/").pop()}`, map.status === 404, map.status);
});
r.info("scripts", `${scripts.size} files, ${(scriptBytes / 1024).toFixed(0)} KB before compression`);
if (live) {
  const plain = await get(BASE.replace("https:", "http:"));
  r.check("http goes to https", [301, 307, 308].includes(plain.status) && plain.headers.get("location")?.startsWith("https://"), `${plain.status} ${plain.headers.get("location")}`);
}
r.done();
