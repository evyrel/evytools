import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strict as assert } from "node:assert";

const [folder, log] = process.argv.slice(2);
if (!folder || !log)
  throw Error("usage: node scripts/check-captures.mjs <folder> <log>");
const pages =
  "overview diagnostics efi boot kext acpi nvram hardware graphics audio network usb disks sleep backups updates tools help settings opencore".split(
    " ",
  );
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
for (const lang of ["en", "ru"]) {
  const lines = readFileSync(log + "-" + lang, "utf8").split("\n");
  assert(
    lines.some((line) => /visual audit stopped at 20$/.test(line)),
    lang,
  );
  const frames = new Map();
  for (const line of lines) {
    const match = /screen (\w+) (ru|en),(\d+),(\d+),(\d+),(\d+),/.exec(line);
    if (!match) continue;
    const [, page, locale, width, scroll, height, extent] = match;
    assert.equal(locale, lang);
    assert.equal(width, scroll, page + " horizontal overflow");
    if (page === "overview")
      assert.equal(height, extent, "overview vertical overflow");
    assert(!frames.has(page), "duplicate " + page);
    frames.set(page, true);
  }
  assert.deepEqual([...frames.keys()], pages);
  for (const page of pages) {
    const file = readFileSync(join(folder, lang, page + ".png"));
    assert(file.subarray(0, 8).equals(png), page);
    assert.equal(file.readUInt32BE(16), 1240, page);
    assert.equal(file.readUInt32BE(20), 800, page);
  }
  console.log(lang, pages.length, "native captures at 1240 x 800");
}
