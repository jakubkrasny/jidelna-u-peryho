#!/usr/bin/env node
/**
 * Ořízne film průchodu na čisté snímky. Zachová little-endian rozvržení:
 *   u32 n, cols, rows, parts
 *   f32 spots[n], power[n]
 *   u32 small[n], big[n], sheets[parts]
 *   WebP: mapa 0, ostrý 0, náhledy 0–55, mapa 1, náhledy 56–111, …, nakonec ostré 1..n-1
 *
 *   node scripts/trim-film.mjs <vstup.bin> <výstup.bin> <poslední snímek včetně>
 */
import { readFileSync, writeFileSync } from "node:fs";

const [input, output, lastArg] = process.argv.slice(2);
if (!input || !output || lastArg == null) {
  console.error("Použití: node scripts/trim-film.mjs <vstup.bin> <výstup.bin> <poslední snímek>");
  process.exit(2);
}
const last = Number(lastArg);
const src = readFileSync(input);
const n0 = src.readUInt32LE(0);
const cols = src.readUInt32LE(4);
const rows = src.readUInt32LE(8);
const parts0 = src.readUInt32LE(12);
if (!(last >= 0 && last < n0)) throw new Error(`Poslední snímek ${last} není v 0..${n0 - 1}`);
const n = last + 1;
const span = cols * rows;
const parts = Math.ceil(n / span);

let off = 16;
const spots0 = Buffer.from(src.subarray(off, off + n0 * 4)); off += n0 * 4;
const power0 = Buffer.from(src.subarray(off, off + n0 * 4)); off += n0 * 4;
const small0 = [];
const big0 = [];
for (let i = 0; i < n0; i += 1) { small0.push(src.readUInt32LE(off)); off += 4; }
for (let i = 0; i < n0; i += 1) { big0.push(src.readUInt32LE(off)); off += 4; }
const sheets0 = [];
for (let i = 0; i < parts0; i += 1) { sheets0.push(src.readUInt32LE(off)); off += 4; }

const blobs = { sheets: [], small: Array(n0), big: Array(n0) };
for (let s = 0; s < parts0; s += 1) {
  blobs.sheets[s] = src.subarray(off, off + sheets0[s]); off += sheets0[s];
  if (s === 0) {
    blobs.big[0] = src.subarray(off, off + big0[0]); off += big0[0];
  }
  const end = s === parts0 - 1 ? n0 : Math.min(n0, (s + 1) * span);
  for (let i = s * span; i < end; i += 1) {
    blobs.small[i] = src.subarray(off, off + small0[i]); off += small0[i];
  }
}
for (let i = 1; i < n0; i += 1) {
  blobs.big[i] = src.subarray(off, off + big0[i]); off += big0[i];
}
if (off !== src.length) throw new Error(`Vstup ${input} nesedí: ${off} vs ${src.length}`);

const webp = (buf, label) => {
  if (buf.length < 12 || buf.toString("latin1", 0, 4) !== "RIFF" || buf.toString("latin1", 8, 12) !== "WEBP") {
    throw new Error(`${label} není WebP`);
  }
};
for (let s = 0; s < parts; s += 1) webp(blobs.sheets[s], `mapa ${s}`);
for (let i = 0; i < n; i += 1) {
  webp(blobs.small[i], `náhled ${i}`);
  webp(blobs.big[i], `ostrý ${i}`);
}

const header = 16 + n * 16 + parts * 4;
const chunks = [];
const pushU32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); chunks.push(b); };
pushU32(n); pushU32(cols); pushU32(rows); pushU32(parts);
chunks.push(spots0.subarray(0, n * 4));
chunks.push(power0.subarray(0, n * 4));
for (let i = 0; i < n; i += 1) pushU32(small0[i]);
for (let i = 0; i < n; i += 1) pushU32(big0[i]);
for (let s = 0; s < parts; s += 1) pushU32(blobs.sheets[s].length);

for (let s = 0; s < parts; s += 1) {
  chunks.push(blobs.sheets[s]);
  if (s === 0) chunks.push(blobs.big[0]);
  const end = s === parts - 1 ? n : Math.min(n, (s + 1) * span);
  for (let i = s * span; i < end; i += 1) chunks.push(blobs.small[i]);
}
for (let i = 1; i < n; i += 1) chunks.push(blobs.big[i]);

const out = Buffer.concat(chunks);
writeFileSync(output, out);

// Ověření: hlavička, posuny, WebP, první a poslední snímek.
const check = readFileSync(output);
if (check.readUInt32LE(0) !== n) throw new Error("n nesedí");
if (check.readUInt32LE(4) !== cols || check.readUInt32LE(8) !== rows || check.readUInt32LE(12) !== parts) {
  throw new Error("cols/rows/parts nesedí");
}
let at = 16 + n * 16 + parts * 4;
const sizes = [];
for (let s = 0; s < parts; s += 1) {
  sizes.push(["mapa", s, at, check.readUInt32LE(16 + n * 16 + s * 4)]);
  at += check.readUInt32LE(16 + n * 16 + s * 4);
  if (s === 0) {
    sizes.push(["ostry", 0, at, check.readUInt32LE(16 + n * 12)]);
    at += check.readUInt32LE(16 + n * 12);
  }
  const end = s === parts - 1 ? n : Math.min(n, (s + 1) * span);
  for (let i = s * span; i < end; i += 1) {
    sizes.push(["nahled", i, at, check.readUInt32LE(16 + n * 8 + i * 4)]);
    at += check.readUInt32LE(16 + n * 8 + i * 4);
  }
}
for (let i = 1; i < n; i += 1) {
  sizes.push(["ostry", i, at, check.readUInt32LE(16 + n * 12 + i * 4)]);
  at += check.readUInt32LE(16 + n * 12 + i * 4);
}
if (at !== check.length) throw new Error(`Výstup nesedí: ${at} vs ${check.length}`);
for (const [kind, index, start, size] of sizes) webp(check.subarray(start, start + size), `${kind} ${index}`);
const firstSpot = check.readFloatLE(16);
const lastSpot = check.readFloatLE(16 + (n - 1) * 4);
if (Math.abs(firstSpot) > 1e-6) throw new Error(`první místo ${firstSpot}`);
if (!blobs.big[0].equals(check.subarray(sizes.find((x) => x[0] === "ostry" && x[1] === 0)[2], sizes.find((x) => x[0] === "ostry" && x[1] === 0)[2] + big0[0]))) {
  throw new Error("první ostrý snímek se změnil");
}
const lastSharp = sizes.find((x) => x[0] === "ostry" && x[1] === n - 1);
if (!blobs.big[n - 1].equals(check.subarray(lastSharp[2], lastSharp[2] + big0[n - 1]))) {
  throw new Error("poslední ostrý snímek se změnil");
}

console.log(JSON.stringify({
  input, output, from: n0, to: n, last, cols, rows, parts,
  bytesIn: src.length, bytesOut: out.length,
  firstSpot, lastSpot,
  header,
}, null, 2));
