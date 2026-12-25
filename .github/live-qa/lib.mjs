import { mkdirSync, writeFileSync } from "node:fs";

export const BASE = (process.env.BASE_URL ?? "http://127.0.0.1:3100").replace(/\/$/, "");
export const PUBLIC_ORIGIN = "https://nisan-sinai-technologies.vercel.app";
export const OUT = process.env.OUT_DIR ?? "/tmp/qa/out";
mkdirSync(OUT, { recursive: true });

const HEBREW = [
  "/", "/blog", "/blog/business-search-ai-visibility", "/blog/website-cost-israel",
  "/blog/website-accessibility-israel", "/blog/custom-system-or-off-the-shelf",
  "/privacy", "/accessibility", "/services/website-development", "/services/custom-business-software",
];
/** Same problem on many pages: one line, with where it was seen. */
export function groupFailures(rows) {
  const groups = new Map();
  for (const row of rows.filter((row) => row.status === "FAIL")) {
    const [, what, where] = row.id.match(/^(.*?) ((?:\/|[a-z]+ \/).*)$/) ?? [null, row.id, ""];
    for (const detail of Array.isArray(row.detail) ? row.detail : [row.detail]) {
      const key = `${what} | ${typeof detail === "string" ? detail : JSON.stringify(detail)}`;
      groups.set(key, [...(groups.get(key) ?? []), where]);
    }
  }
  return [...groups].map(([key, places]) => `${key}  <- ${places.length}: ${places.slice(0, 6).join(", ")}`);
}

export const PAGES = HEBREW.flatMap((path) => [path, path === "/" ? "/en" : `/en${path}`]);

export function reporter(name) {
  const rows = [];
  const started = Date.now();
  return {
    rows,
    check(id, pass, detail = "") {
      rows.push({ id, status: pass ? "pass" : "FAIL", detail });

    },
    info(id, detail) {
      rows.push({ id, status: "info", detail });
      console.log(`info ${id} ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1500));
    },
    done() {
      const count = (status) => rows.filter((row) => row.status === status).length;
      writeFileSync(`${OUT}/${name}.json`, JSON.stringify(rows, null, 1));
      for (const line of groupFailures(rows)) console.log(`FAIL ${line}`.slice(0, 700));
      console.log(`== ${name}: ${count("pass")} passed, ${count("FAIL")} failed, ${count("info")} info, ${((Date.now() - started) / 1000).toFixed(0)}s`);
    },
  };
}

/** Runs jobs a few at a time, so the site sees light traffic. */
export async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}
