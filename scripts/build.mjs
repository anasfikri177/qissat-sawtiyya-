import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = process.cwd();
const vendor = resolve(root, "vendor/nabra-tts");
rmSync(vendor, { recursive: true, force: true });
mkdirSync(dirname(vendor), { recursive: true });

console.log("Cloning the official Nabra TTS source…");
execFileSync("git", ["clone", "--depth", "1", "https://github.com/Oddadmix/nabra-tts.git", vendor], { stdio: "inherit" });

console.log("Installing and building Nabra locally…");
execFileSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: vendor, stdio: "inherit" });
execFileSync("npm", ["run", "build"], { cwd: vendor, stdio: "inherit" });

mkdirSync(resolve(root, "public/licenses"), { recursive: true });
for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) {
  copyFileSync(resolve(vendor, file), resolve(root, "public/licenses/nabra-" + file));
}

console.log("Building Hikayati with the bundled Nabra module…");
execFileSync("npm", ["run", "build:site"], { cwd: root, stdio: "inherit" });
