// Lists the sources cited by the site that no longer answer. Run it before a
// release, not in the tests: the result depends on other people's sites.
import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";

const links = new Map();
for (const file of globSync("{app,components,content,lib}/**/*.{ts,tsx}")) {
  if (file.includes(".test.")) continue;
  for (const [url] of readFileSync(file, "utf8").matchAll(
    /https:\/\/[^\s"'`<>]+/g,
  )) {
    // The Play Store answers 404 while the app is in closed testing.
    if (!/\$\{|\/\/play\.google\.com/.test(url)) links.set(url, file);
  }
}

// curl, because admin.ch answers 403 to `fetch`, even for a missing page.
const curl = (...args) =>
  spawnSync("curl", ["-sL", "-m", "20", "--retry", "2", ...args], {
    encoding: "utf8",
    maxBuffer: 1e8,
  }).stdout;
const answers = new Map(
  curl(
    ...["-Z", "-w", "%{http_code} %{url}\\n"],
    ...[...links.keys()].flatMap((url) => ["-o", "/dev/null", url]),
  )
    .split("\n")
    .map((line) => [line.slice(4), line.slice(0, 3)]),
);
// admin.ch also answers 200 for a press release that does not exist. Only the
// real ones have a title.
const isEmptyRelease = (url) =>
  /nsb|msg-id/.test(url) && !curl(url).includes("<h1");
// 401 is our own API asking for a sign-in.
const broken = [...links].filter(
  ([url]) => !["200", "401"].includes(answers.get(url)) || isEmptyRelease(url),
);

console.log(`${links.size} links checked, ${broken.length} to open by hand`);
for (const [url, file] of broken)
  console.error(`${answers.get(url)} ${url} (${file})`);
process.exitCode = broken.length > 0 ? 1 : 0;
