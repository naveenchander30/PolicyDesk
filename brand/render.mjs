// Makes every picture of the logo from the SVG files in this folder: node brand/render.mjs
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// The web app brings sharp along, because Next.js uses it.
const sharp = createRequire(new URL("../apps/web/package.json", import.meta.url))("sharp");
const root = fileURLToPath(new URL("../", import.meta.url));
const web = "apps/web/src/app/";
const phone = "apps/phone/assets/";
const SMALLER = { palette: true, compressionLevel: 9 };

const picture = (name, width) => sharp(`${root}brand/${name}.svg`, { density: 288 }).resize({ width });

/** The mark alone in the middle of a transparent square. `part` is how much of the square its circle takes up. */
async function alone(name, size, part) {
  const inner = Math.round(size * part);
  const edge = Math.floor((size - inner) / 2);
  const rest = size - inner - edge;
  return picture(name, inner).extend({ top: edge, left: edge, bottom: rest, right: rest, background: "#00000000" });
}

mkdirSync(`${root}apps/web/public/icons`, { recursive: true });
copyFileSync(`${root}brand/icon.svg`, `${root}${web}icon.svg`);
await picture("icon", 180).png(SMALLER).toFile(`${root}${web}apple-icon.png`);
await picture("card", 1200).png(SMALLER).toFile(`${root}${web}opengraph-image.png`);
await picture("github-card", 1280).png(SMALLER).toFile(`${root}brand/github-card.png`);
await picture("icon", 192).png(SMALLER).toFile(`${root}apps/web/public/icons/192.png`);
await picture("icon", 512).png(SMALLER).toFile(`${root}apps/web/public/icons/512.png`);

// A phone may cut an icon down to a circle. On Android that leaves 66 of 108 units, in a browser 80 percent.
// sharp would fill the background before it adds the edge, so that happens in a second step.
const maskable = await (await alone("mark-dark", 512, 0.7)).png().toBuffer();
await sharp(maskable).flatten({ background: "#131114" }).png(SMALLER).toFile(`${root}apps/web/public/icons/maskable-512.png`);
await (await alone("mark-dark", 1024, 0.58)).png(SMALLER).toFile(`${root}${phone}icon-foreground.png`);

// iOS refuses an icon that has a transparent channel.
await picture("icon", 1024).flatten({ background: "#131114" }).removeAlpha().png({ compressionLevel: 9 }).toFile(`${root}${phone}icon.png`);

// Android 12 shows the picture of the start screen in a circle of two thirds of its size.
await (await alone("mark-light", 1024, 0.6)).png(SMALLER).toFile(`${root}${phone}splash-light.png`);
await (await alone("mark-dark", 1024, 0.6)).png(SMALLER).toFile(`${root}${phone}splash-dark.png`);
