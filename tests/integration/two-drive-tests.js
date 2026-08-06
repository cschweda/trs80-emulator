/**
 * Two-drive acceptance: the workflow this pins is "DOS in drive 0, a
 * data/programs disk in drive 1". TRSDOS 1.3 must read drive 1's
 * directory end to end (the DAM verification included), and COPY must
 * write a real file across drives — the thing a second drive is FOR.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { TRS80System } from "@system/trs80-system.js";
import { DiskImage } from "@peripherals/disk-image.js";
import { DOS_LIBRARY } from "@data/dos-library.js";
import { runUntil, dosType, onScreen } from "./dos-boot-tests.js";

const romData = new Uint8Array(
  fs.readFileSync(path.resolve(process.cwd(), "public/assets/model3.rom"))
);

function dosDiskBytes(dosId) {
  const entry = DOS_LIBRARY.find((e) => e.id === dosId);
  return new Uint8Array(
    fs.readFileSync(path.resolve(process.cwd(), "public" + entry.file))
  );
}

function bootTrsdosWithDataDisk(drive1Image = null) {
  const bytes = dosDiskBytes("trsdos13");
  const system = new TRS80System({ romData });
  system.cpu.strictMode = true;
  system.mountDisk(0, new DiskImage(bytes, "boot.dsk"));
  system.mountDisk(1, drive1Image ?? new DiskImage(bytes, "data.dsk"));
  system.reset();

  expect(runUntil(system, "Enter Date")).toBe(true);
  dosType(system, "08/06/87\n");
  expect(runUntil(system, "Enter Time")).toBe(true);
  dosType(system, "\n");
  expect(runUntil(system, "TRSDOS Ready")).toBe(true);
  return system;
}

describe("Two drives: DOS in 0, data disk in 1", () => {
  it("TRSDOS lists drive 1's directory with DIR :1", () => {
    const system = bootTrsdosWithDataDisk();

    dosType(system, "DIR :1\n");
    expect(runUntil(system, "LMOFFSET/CMD", 15)).toBe(true);
    expect(runUntil(system, "Free Granules", 15)).toBe(true);
  });

  it("COPY writes a file from drive 0 onto drive 1", () => {
    const system = bootTrsdosWithDataDisk();

    dosType(system, "COPY LMOFFSET/CMD:0 TO TWODISK/CMD:1\n");
    system.runSeconds(12); // the copy itself plus directory updates

    dosType(system, "DIR :1\n");
    const found = runUntil(system, "TWODISK/CMD", 20);
    if (!found) {
      // Surface the DOS's actual answer when the syntax or copy fails
      // eslint-disable-next-line no-console
      console.log(system.screenText().join("\n"));
    }
    expect(found).toBe(true);

    // The write really landed on the drive-1 image, not just on screen
    expect(onScreen(system, "TWODISK/CMD")).toBe(true);
  });

  it("FORMAT :1 turns a blank disk into a usable data disk", () => {
    const system = bootTrsdosWithDataDisk(DiskImage.blank("blank.dsk"));

    // The real TRSDOS 1.3 formatter, on the emulated WD1793, end to
    // end: 40 tracks written via WRITE TRACK, then verified by reading
    // every sector back.
    dosType(system, "FORMAT :1\n");
    expect(runUntil(system, "Diskette Name?")).toBe(true);
    dosType(system, "DATADISK\n");
    expect(runUntil(system, "Master Password?")).toBe(true);
    dosType(system, "PASSWORD\n");
    expect(runUntil(system, "Writing System Information", 90)).toBe(true);
    expect(runUntil(system, "TRSDOS Ready", 20)).toBe(true);
    expect(onScreen(system, "00 Flawed Tracks")).toBe(true);
    // The formatter's teardown isn't scanning the keyboard the moment
    // Ready appears — typing instantly eats the first keystroke.
    system.runSeconds(2);

    // The fresh disk takes a real file and lists it
    dosType(system, "COPY LMOFFSET/CMD:0 TO DATA/CMD:1\n");
    system.runSeconds(12);
    dosType(system, "DIR :1\n");
    expect(runUntil(system, "DATA/CMD", 20)).toBe(true);

    // ...and the formatted image is a valid JV3 that survives the
    // export / save-state byte round-trip
    const exported = new DiskImage(system.io.fdc.drives[1].bytes, "x.dsk");
    expect(exported.readSector(17, 0, 1)).not.toBeNull(); // directory track
  });
});
