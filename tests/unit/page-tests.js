/**
 * Static page invariants — the fixes the v1.6.0 Lighthouse pass demanded.
 * These read index.html and public/ straight from disk: they pin
 * page-level SEO/a11y/CLS properties that no jsdom module test notices.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

const read = (p) => fs.readFileSync(path.resolve(process.cwd(), p), "utf8");

describe("static page invariants", () => {
  it("serves a real robots.txt (the SPA catch-all must not answer for it)", () => {
    const robots = read("public/robots.txt");
    expect(robots).toMatch(/User-agent:\s*\*/);
  });

  it("has a meta description", () => {
    expect(read("index.html")).toMatch(/<meta\s+name="description"/);
  });

  it("wraps the stage in a main landmark", () => {
    const html = read("index.html");
    expect(html).toMatch(/<main[\s>]/);
    expect(html.indexOf("<main")).toBeLessThan(
      html.indexOf('id="machine-stage"')
    );
    expect(html.indexOf("</main>")).toBeGreaterThan(
      html.indexOf('id="phase6-container"')
    );
  });

  it("stamps the saved screen scale before the module script (CLS guard)", () => {
    const html = read("index.html");
    const stamp = html.indexOf("trs80-scale");
    const module = html.indexOf('src="./src/main.js"');
    expect(stamp).toBeGreaterThan(-1);
    expect(stamp).toBeLessThan(module);
  });

  it("no longer paints the dev-bar status in the failing #6d675e", () => {
    // #6d675e on the #0c0a09 bar is ~3.4:1 — Lighthouse color-contrast
    expect(read("index.html")).not.toMatch(/#dev-bar-status\s*\{[^}]*#6d675e/);
  });
});
