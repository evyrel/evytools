import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const read = (path) => readFileSync(path, "utf8");
const version = JSON.parse(read("package.json")).version;
const files = new Set(
  execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0"),
);
const docs = read("readme.md");
if (
  !files.has("readme.md") ||
  !docs.includes("## english") ||
  !docs.includes("## русский")
)
  throw Error("readme.md must contain both languages");

for (const path of files) {
  if (!path.endsWith(".md")) continue;
  const body = read(path);
  for (const match of body.matchAll(
    /\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/gu,
  )) {
    const url = match[1] ?? match[2];
    if (url.startsWith("https://")) {
      new URL(url);
      continue;
    }
    const [relative, hash] = url.split("#");
    const target = relative ? join(dirname(path), relative) : path;
    if (!files.has(target)) throw Error(path + " -> " + target);
    if (hash) {
      const headings = [...read(target).matchAll(/^#+ (.+)$/gm)].map(
        ([, title]) =>
          title
            .toLowerCase()
            .replace(/[^\p{L}\p{N}_ -]/gu, "")
            .replaceAll(" ", "-"),
      );
      if (!headings.includes(decodeURIComponent(hash)))
        throw Error(path + " -> " + url);
    }
  }
}
if (
  !read("changelog.md").includes("## " + version + " ") ||
  !read("docs/releases/" + version + ".md").startsWith(
    "# evytools v" + version + "\n",
  )
)
  throw Error("missing release documentation");
for (const path of ["src-tauri/Cargo.toml", "src-tauri/core/Cargo.toml"])
  if (!read(path).includes('version = "' + version + '"')) throw Error(path);
for (const path of ["package-lock.json", "src-tauri/tauri.conf.json"])
  if (JSON.parse(read(path)).version !== version) throw Error(path);
