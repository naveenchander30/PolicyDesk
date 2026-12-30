// node scripts/notices.js <file>: writes the licences of everything from npm that is in the app, and of its fonts.
// Most of them ask that every copy of the app comes with their text.

const { existsSync, readdirSync, readFileSync, writeFileSync } = require("node:fs");
const { dirname, join } = require("node:path");

const APP = join(__dirname, "..");
const isLicence = (name) => /^(licen[cs]e|copying|notice)/i.test(name);

/** The folder of a package, found as Node finds it. */
function folderOf(name, from) {
  for (let folder = from; ; folder = dirname(folder)) {
    const path = join(folder, "node_modules", name);
    if (existsSync(join(path, "package.json"))) return path;
    if (folder === dirname(folder)) return null;
  }
}

function collect() {
  const found = new Map();
  const open = [APP];
  while (open.length > 0) {
    const folder = open.pop();
    const { dependencies, optionalDependencies, peerDependencies } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    for (const name of Object.keys({ ...peerDependencies, ...optionalDependencies, ...dependencies })) {
      const path = folderOf(name, folder);
      if (!path) {
        // Optional ones and those of other platforms may be missing.
        if (dependencies?.[name] && !optionalDependencies?.[name]) throw new Error(`${name} is not installed. Run: npm ci`);
        continue;
      }
      if (found.has(path)) continue;
      const { version, license } = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
      const texts = readdirSync(path).filter(isLicence).sort().map((file) => readFileSync(join(path, file), "utf8").trim());
      found.set(path, { name, version, license: typeof license === "string" ? license : license?.type, texts });
      open.push(path);
    }
  }
  return [...found.values()].filter(({ name }) => !name.startsWith("@policydesk/"));
}

function notices() {
  // Many packages come with exactly the same text. It is there once, with all their names above it.
  const byText = new Map();
  for (const { name, version, license, texts } of collect()) {
    const text = texts.join("\n\n") || `Licence: ${license ?? "not stated"}. The package comes without a text of its own.`;
    byText.set(text, [...(byText.get(text) ?? []), `${name} ${version}`]);
  }
  const fonts = join(APP, "assets/fonts");
  for (const file of readdirSync(fonts).filter((name) => name.endsWith("-LICENSE.txt"))) {
    byText.set(readFileSync(join(fonts, file), "utf8").trim(), [`Font: ${file.replace("-LICENSE.txt", "")}`]);
  }
  const parts = [...byText].map(([text, names]) => ({ names: [...new Set(names)].sort(), text }));
  parts.sort((a, b) => (a.names[0] < b.names[0] ? -1 : 1));
  const line = "=".repeat(80);
  return `PolicyDesk is free software under the GNU Affero General Public License, version 3.
Its source code: https://github.com/naveenchander30/PolicyDesk

It contains the following work of others.

${parts.map(({ names, text }) => `${line}\n${names.join("\n")}\n${line}\n\n${text}\n`).join("\n")}`;
}

module.exports = { notices };

if (require.main === module) {
  if (!process.argv[2]) throw new Error("Say where to write the file.");
  writeFileSync(process.argv[2], notices());
}
