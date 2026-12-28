#!/usr/bin/env node
/**
 * Draws the icons of the files and links that FDownly opens (.torrent files and
 * magnet: links). Run it after changing a drawing, and commit what it writes:
 *
 *   node scripts/build-file-icons.mjs
 *
 *   design/icon/file-<type>.svg                        the large drawing
 *   apps/desktop/src-tauri/icons/files/<type>.ico      in the Windows program (build.rs)
 *   apps/desktop/src-tauri/icons/files/<type>*.png     in the Microsoft Store package
 *
 * Sizes up to 32 px have a drawing of their own, with fewer and larger shapes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// sharp comes with Next.js, which the website uses.
const website = createRequire(join(root, "apps/next/package.json"));
const sharp = createRequire(website.resolve("next/package.json"))("sharp");

// The colours of design/icon/fdownly-icon.svg.
const defs = `<defs>
    <radialGradient id="page" cx="8%" cy="0%" r="110%">
      <stop stop-color="#304960"/><stop offset=".6" stop-color="#102b43"/><stop offset="1" stop-color="#041c33"/>
    </radialGradient>
    <linearGradient id="fold" x1="0" y1="1" x2="1" y2="0">
      <stop stop-color="#ffbe46"/><stop offset=".5" stop-color="#fba52a"/><stop offset="1" stop-color="#d17a10"/>
    </linearGradient>
    <linearGradient id="silk" x1="35%" y1="0%" x2="57%" y2="100%">
      <stop stop-color="#fff"/><stop offset=".66" stop-color="#d6e7f8"/><stop offset="1" stop-color="#eaf3ff"/>
    </linearGradient>
    <linearGradient id="amber" x1="0" x2="1">
      <stop stop-color="#e2841a"/><stop offset="1" stop-color="#ffbe46"/>
    </linearGradient>
  </defs>`;

const large = {
  size: 256,
  // The thin light edge keeps the page visible on a dark desktop.
  page: `<path d="M58 10H150L220 80V224Q220 246 198 246H58Q36 246 36 224V32Q36 10 58 10Z" fill="url(#page)"/>
  <path d="M58 11.5H149.4L218.5 80.6V224Q218.5 244.5 198 244.5H58Q37.5 244.5 37.5 224V32Q37.5 11.5 58 11.500Z" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="3"/>
  <path d="M150 10L220 80H166Q150 80 150 64Z" fill="url(#fold)"/>`,
  magnet: `<path d="M66 172V146A62 62 0 0 1 190 146V172H151V146A23 23 0 0 0 105 146V172Z" fill="url(#silk)"/>
  <path d="M66 183H105V207Q105 214 98 214H73Q66 214 66 207ZM151 183H190V207Q190 214 183 214H158Q151 214 151 207Z" fill="url(#amber)"/>`,
  torrent: `<path d="M110 80Q110 73 117 73H139Q146 73 146 80V123H172Q183 123 176 131L134 176Q128 182 122 176L80 131Q73 123 84 123H110Z" fill="url(#silk)"/>
  <path d="M75 194H103V216H75Q64 216 64 205T75 194Z" fill="#e2841a"/>
  <path d="M112 194H144V216H112Z" fill="#fba52a"/>
  <path d="M153 194H181Q192 194 192 205T181 216H153Z" fill="#4a6782"/>`,
};

const small = {
  size: 16,
  page: `<path d="M3.5 0H10L15 5V14.500Q15 16 13.5 16H3.500Q2 16 2 14.500V1.500Q2 0 3.5 0Z" fill="url(#page)"/>
  <path d="M10 0L15 5H11Q10 5 10 4Z" fill="url(#fold)"/>`,
  magnet: `<path d="M4 11V9.5A4.5 4.5 0 0 1 13 9.5V11H10V9.5A1.5 1.5 0 0 0 7 9.5V11Z" fill="#fff"/>
  <path d="M4 11H7V14H4ZM10 11H13V14H10Z" fill="#ffb238"/>`,
  torrent: `<path d="M7 4H10V7H13L8.5 11.5L4 7H7Z" fill="#fff"/>
  <path d="M4 12H10V14H4Z" fill="#ffb238"/>
  <path d="M11 12H13V14H11Z" fill="#6d8aa5"/>`,
};

const svg = (art, type, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${art.size} ${art.size}" width="${art.size}" height="${art.size}" role="img" aria-labelledby="title">
  <title id="title">${title}</title>
  ${defs}
  ${art.page}
  ${art[type]}
</svg>
`;

const png = (type, size) => {
  const art = size <= 32 ? small : large;
  return sharp(Buffer.from(svg(art, type, type)), { density: Math.max(72, (72 * size * 4) / art.size) })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();
};

/** One 32-bit BMP image of an .ico: rows bottom-up, then an empty mask. */
async function bitmap(image, size) {
  const rgba = await sharp(image).ensureAlpha().raw().toBuffer();
  const mask = Math.ceil(size / 32) * 4 * size;
  const out = Buffer.alloc(40 + size * size * 4 + mask);
  out.writeUInt32LE(40, 0);
  out.writeInt32LE(size, 4);
  out.writeInt32LE(size * 2, 8);
  out.writeUInt16LE(1, 12);
  out.writeUInt16LE(32, 14);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = 40 + ((size - 1 - y) * size + x) * 4;
      out[to] = rgba[from + 2];
      out[to + 1] = rgba[from + 1];
      out[to + 2] = rgba[from];
      out[to + 3] = rgba[from + 3];
    }
  return out;
}

async function ico(images) {
  const header = Buffer.alloc(6 + images.size * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.size, 4);
  const parts = [header];
  let offset = header.length;
  let at = 6;
  for (const [size, image] of images) {
    // Windows expects PNG at 256 px only.
    const data = size === 256 ? image : await bitmap(image, size);
    header[at] = header[at + 1] = size % 256;
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    parts.push(data);
    offset += data.length;
    at += 16;
  }
  return Buffer.concat(parts);
}

const out = join(root, "apps/desktop/src-tauri/icons/files");
mkdirSync(out, { recursive: true });
for (const [type, title] of [["magnet", "FDownly magnet link"], ["torrent", "FDownly torrent file"]]) {
  writeFileSync(join(root, `design/icon/file-${type}.svg`), svg(large, type, title));
  const images = new Map();
  for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) images.set(size, await png(type, size));
  writeFileSync(join(out, `${type}.ico`), await ico(images));
  writeFileSync(join(out, `${type}.png`), await png(type, 44));
  for (const size of [16, 24, 32, 48, 256]) writeFileSync(join(out, `${type}.targetsize-${size}.png`), images.get(size));
  console.log(`${type}: icon, ${images.size} sizes`);
}
