#!/usr/bin/env node
/**
 * Measure the real ROM's cassette-output pulse timing, empirically.
 *
 * Boots headless, types a tiny program, CSAVEs it at 1500 baud (the
 * Model III default 'H' answer at Cass?) and at 500 baud ('L'), and
 * prints the port-0xFF transition stream: level sequences and the
 * interval histogram. The constants in
 * src/peripherals/cassette-tape.js were derived from this output —
 * rerun it whenever those constants come into doubt.
 *
 *   node scripts/probe-cassette-timing.js
 */
import { register } from "node:module";

const loaderPath = new URL("./module-loader.js", import.meta.url);
register(loaderPath);

const { readFileSync } = await import("fs");
const { fileURLToPath } = await import("url");
const { dirname, join } = await import("path");
const { TRS80System } = await import("@system/trs80-system.js");

const here = dirname(fileURLToPath(import.meta.url));
const romData = new Uint8Array(
  readFileSync(join(here, "..", "public", "assets", "model3.rom"))
);

function bootToReady(cassAnswer) {
  const system = new TRS80System({ romData });
  system.cpu.strictMode = true;
  system.runSeconds(1);
  if (cassAnswer) system.typeText(cassAnswer);
  system.typeText("\n"); // Cass? (ENTER alone = H/1500 baud)
  system.runSeconds(0.5);
  system.typeText("\n"); // Memory Size?
  system.runSeconds(2);
  const screen = system.screenText().join("\n");
  if (!screen.includes("READY")) {
    throw new Error("never reached READY:\n" + screen);
  }
  return system;
}

function captureCsave(system) {
  system.typeText('10 PRINT "HELLO FROM TAPE"\n');
  system.io.drainSound(); // discard key-click era transitions
  system.typeText('CSAVE"A"\n');
  const transitions = [];
  for (let i = 0; i < 120; i++) {
    system.runSeconds(0.25);
    transitions.push(...system.io.drainSound());
  }
  return transitions;
}

function analyze(label, transitions) {
  console.log(`\n=== ${label}: ${transitions.length} transitions ===`);
  if (transitions.length < 10) return;

  console.log("first 40 (dt in T-states -> level):");
  let prev = transitions[0].t;
  const shape = [];
  for (const tr of transitions.slice(1, 41)) {
    shape.push(`${tr.t - prev}->${tr.level}`);
    prev = tr.t;
  }
  console.log(shape.join("  "));

  const histogram = new Map();
  prev = transitions[0].t;
  for (const tr of transitions.slice(1)) {
    const dt = tr.t - prev;
    prev = tr.t;
    const bin = Math.round(dt / 50) * 50;
    histogram.set(bin, (histogram.get(bin) || 0) + 1);
  }
  const bins = [...histogram.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  console.log("interval histogram (T-state bin: count):");
  for (const [bin, count] of bins) console.log(`  ${bin}: ${count}`);
}

analyze("1500 baud (H)", captureCsave(bootToReady("")));
analyze("500 baud (L)", captureCsave(bootToReady("L")));
