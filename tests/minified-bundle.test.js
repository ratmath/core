// Core must work when an app bundles and minifies it. Bundlers may rename
// classes (Bun 1.4 does even with keepNames) and drop modules a narrow import
// does not name, so Integer is recognised by a mark, not by constructor.name,
// and src/integer.js is declared a side effect (it registers itself with
// Rational). Found by the external QA review: 16 docs bundles failed these.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "ratmath-bundle-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function bundle(exports) {
  const entry = join(dir, `entry-${exports.length}.js`);
  writeFileSync(entry, `export { ${exports.join(", ")} } from ${JSON.stringify(resolve(import.meta.dir, "../index.js"))};\n`);
  const out = await Bun.build({
    entrypoints: [entry],
    outdir: dir,
    naming: `bundle-${exports.length}.js`,
    target: "browser",
    format: "esm",
    minify: { whitespace: true, syntax: true, identifiers: true, keepNames: true },
  });
  expect(out.success).toBe(true);
  return join(dir, `bundle-${exports.length}.js`);
}

// Run code against the bundle in a separate process, so the temporary bundle
// stays out of this run's coverage report. Returns what the code printed.
function run(bundlePath, code) {
  const script = join(dir, `run-${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(script, `import * as B from ${JSON.stringify(bundlePath)};\n${code}\n`);
  const res = Bun.spawnSync([process.execPath, script], { stderr: "pipe" });
  expect(res.stderr.toString()).toBe("");
  return res.stdout.toString().trim().split("\n");
}

describe("a minified bundle that imports only Rational", () => {
  test("floor returns an Integer that mixes with Rationals", async () => {
    const path = await bundle(["Rational"]);
    const lines = run(path, `
const q = new B.Rational(65n, 2n);
const f = q.floor();
for (const v of [f.value, new B.Rational(f), q.add(f), q.subtract(f), q.multiply(f), q.divide(f), new B.Rational(65n).roundTo(-1)]) console.log(String(v));`);
    expect(lines).toEqual(["32", "32", "129/2", "1/2", "1040", "65/64", "70"]);
  });
  test("Integers from the bundle and from the source still mix (two copies of Core)", async () => {
    const path = await bundle(["Rational", "Integer"]);
    const source = JSON.stringify(resolve(import.meta.dir, "../index.js"));
    const lines = run(path, `
const S = await import(${source});
console.log(String(new B.Rational(1n, 2n).add(new S.Integer(3n))));
console.log(String(new S.Rational(1n, 2n).add(new B.Rational(5n, 2n).floor())));`);
    expect(lines).toEqual(["7/2", "5/2"]);
  });
});
