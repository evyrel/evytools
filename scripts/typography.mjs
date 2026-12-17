import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const forbidden = /[\u2013\u2014\u2015]/u;
const [mode, file] = process.argv.slice(2);
if (mode === "--message") {
  const message = readFileSync(file === "-" ? 0 : file, "utf8");
  if (forbidden.test(message)) {
    console.error("Use ASCII '-' in commit messages.");
    process.exit(1);
  }
} else {
  // Read the index so a partial commit checks exactly what Git will record.
  const result = spawnSync(
    "git",
    [
      "grep",
      "--cached",
      "-I",
      "-n",
      "-F",
      ...["\u2013", "\u2014", "\u2015"].flatMap((dash) => ["-e", dash]),
      "--",
      ".",
      ":!LICENSE",
      ":!resources/notices.txt",
      ":!package-lock.json",
      ":!src-tauri/Cargo.lock",
      ":!vendor/**",
      ":!third_party/**",
    ],
    { stdio: "inherit" },
  );
  if (result.status === 0) console.error("Use ASCII '-' in authored text.");
  if (result.status !== 1) process.exit(1);
}
