import fs from "node:fs";
import path from "node:path";
const read = (file) => fs.readFileSync(file, "utf8");
const packages = JSON.parse(read("package-lock.json")).packages;
const texts = new Map();
const deps = [];
function record(id, license, dir) {
  deps.push(id + " · " + license);
  const names = fs
    .readdirSync(dir)
    .filter(
      (n) =>
        /^(licen[cs]e|copying|notice|copyright|unlicense)([.-]|$)/i.test(n) &&
        fs.statSync(path.join(dir, n)).isFile(),
    );
  for (const n of names) {
    const text = read(path.join(dir, n))
      .replace(/\r/g, "")
      .trim()
      .replace(/[ \t]+$/gm, "");
    if (!texts.has(text)) texts.set(text, []);
    texts.get(text).push(id);
  }
}
for (const [dir, pkg] of Object.entries(packages))
  if (dir && !pkg.dev && fs.existsSync(dir))
    record(dir.slice(13) + " " + pkg.version, pkg.license, dir);
const root = process.env.CARGO_HOME + "/registry/src";
const index = path.join(
  root,
  fs.readdirSync(root).find((s) => s.startsWith("index.crates.io-")),
);
const lock = read("src-tauri/Cargo.lock");
for (const [, name, version] of lock.matchAll(
  /\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/g,
)) {
  const dir = path.join(index, name + "-" + version);
  if (fs.existsSync(dir)) {
    const license =
      read(path.join(dir, "Cargo.toml")).match(/^license = "(.+)"/m)?.[1] ??
      "see upstream license file";
    record(name + " " + version, license, dir);
  }
}
fs.writeFileSync(
  "resources/notices.txt",
  [
    "third-party software",
    "includes build dependencies available for the local target",
    deps.join("\n"),
    ...[...texts].map(([body, ids]) => ids.join(", ") + "\n\n" + body),
  ].join("\n\n") + "\n",
);
