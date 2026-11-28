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
  return import(join(dir, `bundle-${exports.length}.js`));
}

describe("a minified bundle that imports only Rational", () => {
  test("floor returns an Integer that mixes with Rationals", async () => {
    const { Rational } = await bundle(["Rational"]);
    const q = new Rational(65n, 2n);
    const f = q.floor();
    expect(f.value).toBe(32n);
    expect(new Rational(f).toString()).toBe("32");
    expect(q.add(f).toString()).toBe("129/2");
    expect(q.subtract(f).toString()).toBe("1/2");
    expect(q.multiply(f).toString()).toBe("1040");
    expect(q.divide(f).toString()).toBe("65/64");
    expect(new Rational(65n).roundTo(-1).toString()).toBe("70");
  });
  test("Integers from the bundle and from the source still mix (two copies of Core)", async () => {
    const { Rational } = await bundle(["Rational", "Integer"]);
    const { Integer } = await import("../index.js");
    expect(new Rational(1n, 2n).add(new Integer(3n)).toString()).toBe("7/2");
  });
});
