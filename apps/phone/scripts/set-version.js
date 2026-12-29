// Writes the version of a release into app.json: node scripts/set-version.js v1.2.3
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

/** Android installs an update only when its number is higher, so 1.2.3 becomes 1002003. */
function versionOf(tag) {
  const [, major, minor, patch] = /^v(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.exec(tag) ?? [];
  const versionCode = Number(major) * 1_000_000 + Number(minor) * 1000 + Number(patch);
  if (!(versionCode > 0)) throw new Error(`"${tag}" is not a version. It looks like v1.2.3.`);
  return { version: tag.slice(1), versionCode };
}

module.exports = { versionOf };

if (require.main === module) {
  const file = join(__dirname, "../app.json");
  const { version, versionCode } = versionOf(process.argv[2] ?? "");
  const app = JSON.parse(readFileSync(file, "utf8"));
  app.expo.version = version;
  app.expo.android.versionCode = versionCode;
  writeFileSync(file, `${JSON.stringify(app, null, 2)}\n`);
  console.log(`Version ${version}, number ${versionCode}`);
}
