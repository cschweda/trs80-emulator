/**
 * DMK acceptance: the bundled TRSDOS 1.3 image, converted sector by
 * sector into a DMK, must boot on the real ROM and list its directory.
 * The DOS's own reads exercise IDAM lookup, DAM record types, and the
 * data path against an image built by an independent hand-rolled
 * builder — if any raw-track offset were wrong, SYS0 wouldn't even
 * load, and DIR would die on the directory track's deleted marks.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { TRS80System } from "@system/trs80-system.js";
import { DiskImage } from "@peripherals/disk-image.js";
import { DOS_LIBRARY } from "@data/dos-library.js";
import { runUntil, dosType } from "./dos-boot-tests.js";
import { buildDmk } from "../unit/dmk-tests.js";

const romData = new Uint8Array(
  fs.readFileSync(path.resolve(process.cwd(), "public/assets/model3.rom"))
);

function trsdosAsDmk() {
  const entry = DOS_LIBRARY.find((e) => e.id === "trsdos13");
  const jv3 = new DiskImage(
    new Uint8Array(
      fs.readFileSync(path.resolve(process.cwd(), "public" + entry.file))
    ),
    "trsdos.dsk"
  );
  const tracks = [];
  for (let t = 0; t < jv3.trackCount(); t++) {
    const sectors = jv3.sectorsOn(t, 0).map(({ sector }) => {
      const read = jv3.readSectorEx(t, 0, sector);
      return { sector, data: read.data, deleted: read.deleted };
    });
    if (sectors.length) tracks.push({ track: t, sectors });
  }
  return new DiskImage(buildDmk(tracks), "trsdos.dmk");
}

describe("TRSDOS 1.3 from a DMK image", () => {
  it("boots to Ready and lists its directory", () => {
    const disk = trsdosAsDmk();
    expect(disk.format).toBe("dmk");

    const system = new TRS80System({ romData });
    system.cpu.strictMode = true;
    system.mountDisk(0, disk);
    system.reset();

    expect(runUntil(system, "Enter Date")).toBe(true);
    expect(runUntil(system, "TRSDOS version 1.3")).toBe(true);
    dosType(system, "08/06/87\n");
    expect(runUntil(system, "Enter Time")).toBe(true);
    dosType(system, "\n");
    expect(runUntil(system, "TRSDOS Ready")).toBe(true);

    dosType(system, "DIR\n");
    expect(runUntil(system, "LMOFFSET/CMD", 15)).toBe(true);
    expect(runUntil(system, "Free Granules", 15)).toBe(true);
  });
});
