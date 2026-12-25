// Gets the demos people have shared, for the page at /demos/. Runs before every
// build, so a demo merged into the build-days repository shows up with the next
// one: every night, or when the Deploy workflow is run by hand.
//
// Only a demo's screenshot and the words at the top of its README are kept. Its
// code is never copied, run or served from this site.
//
// To try it with a local copy: DEMOS_FROM=../build-days npm run demos
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = "https://github.com/claude-community-cpt/build-days";
const TRACKS = ["Delight", "Breakthrough", "Everyday"];
const LONGEST_IDEA = 280;
const BIGGEST_PICTURE = 5 * 1024 * 1024;

const isFolder = (path) => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
const isFile = (path) => lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
const names = (dir) => (isFolder(dir) ? readdirSync(dir).filter((name) => isFolder(join(dir, name))).sort() : []);

/** The first paragraph as plain text: no pictures, links or other Markdown. */
function plain(markdown) {
  const text = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`]|(?<!\w)_|_(?!\w)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= LONGEST_IDEA) return text;
  return `${text.slice(0, LONGEST_IDEA).replace(/\s+\S*$/, "")}…`;
}

/** What the page needs from a README, or null if something is missing. */
export function readDemo(readme) {
  const match = readme.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return null;
  const head = Object.fromEntries([...match[1].matchAll(/^(\w+):[ \t]*(.*?)[ \t]*\r?$/gm)].map(([, key, value]) => [key, value.replace(/^(["'])(.*)\1$/, "$2")]));
  const idea = plain(match[2].trim().split(/\r?\n\s*\r?\n/)[0]);
  if (!head.title || !head.by || !TRACKS.includes(head.track) || !idea) return null;
  const link = /^https:\/\/[^\s"<>]+$/.test(head.link ?? "") && URL.canParse(head.link) ? head.link : undefined;
  return { title: head.title, by: head.by, track: head.track, idea, link };
}

/** Every demo under `from`, newest event first. One that is incomplete is left out, so it can't stop the site from building. */
export function readDemos(from) {
  return names(from)
    .reverse()
    .flatMap((event) =>
      names(join(from, event)).flatMap((slug) => {
        const dir = join(from, event, slug);
        const readme = join(dir, "README.md");
        const picture = readdirSync(dir).find((name) => /^screenshot\.(jpe?g|png|webp)$/.test(name));
        const demo = isFile(readme) ? readDemo(readFileSync(readme, "utf8")) : null;
        const usable = picture && isFile(join(dir, picture)) && lstatSync(join(dir, picture)).size <= BIGGEST_PICTURE;
        if (!demo || !usable || !/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]+$/.test(event)) {
          console.warn(`Left out ${event}/${slug}: its README or screenshot is not complete`);
          return [];
        }
        return [{ event, slug, ...demo, code: `${REPO}/tree/main/demos/${event}/${slug}`, from: join(dir, picture), picture: `${event}--${slug}${picture.slice(picture.lastIndexOf("."))}` }];
      }),
    );
}

function download(to) {
  const git = (...args) => execFileSync("git", args, { stdio: ["ignore", "ignore", "inherit"], timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  git("clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", "-c", "core.symlinks=false", REPO, to);
  git("-C", to, "sparse-checkout", "set", "demos");
}

function main() {
  const out = fileURLToPath(new URL("../src/assets/demos", import.meta.url));
  const temp = mkdtempSync(join(tmpdir(), "demos-"));
  try {
    let source = process.env.DEMOS_FROM;
    if (!source) {
      source = join(temp, "build-days");
      for (let tries = 1; ; tries++) {
        try {
          download(source);
          break;
        } catch (error) {
          rmSync(source, { recursive: true, force: true });
          if (tries < 3) continue;
          // The live site keeps its last good version rather than losing its demos.
          if (process.env.CI) throw error;
          console.warn(`Could not get the demos. ${existsSync(out) ? "Using the ones from last time." : "The demos page will be empty."}`);
          return;
        }
      }
    }
    const demos = readDemos(join(source, "demos"));
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    for (const { from, picture } of demos) copyFileSync(from, join(out, picture));
    writeFileSync(join(out, "demos.json"), JSON.stringify(demos.map(({ from, ...demo }) => demo), null, 2));
    console.log(`${demos.length} demo${demos.length === 1 ? "" : "s"} from the build days`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
