// Fastest Bulk IBAN Checksum Validator (Node 22, standard library only).
//
// Reads the single test file from /input/<id>.in and writes one answer line
// per input line to /output/<id>.out, as the brief says:
//   - remove every space (U+0020) and upper-case a-z;
//   - if the first two remaining characters are not both A-Z, the answer is
//     "XX INVALID";
//   - otherwise CC is those two letters, and the line is VALID when it is
//     15..34 characters long, matches /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the
//     rearranged number (first 4 characters moved to the end, letters read
//     as 10..35) is 1 mod 97; the answer is "CC VALID" or "CC INVALID".
//
// One pass over the input bytes, driven by one packed per-byte table
// (upper-cased byte + class in a single lookup). Each line runs in
// phases — the two leading letters, the two check digits, then a tight
// body loop — and the mod-97 checksum is folded during the scan: the
// head (first four characters, always 6 expanded digits) and the body
// accumulate separate remainders, combined at the line's end as
// (bodyRem * 27 + headRem) mod 97. A line whose answer is decided
// early — a non-letter up front, a pattern break, a 35th character —
// is skipped with one native indexOf search for its newline instead
// of a byte-by-byte walk. Output bytes go into one preallocated
// buffer sized from the input's newline count.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const inName = readdirSync(inputDir).find((f) => f.endsWith('.in'));
const buf = readFileSync(join(inputDir, inName));
const outPath = join(outputDir, inName.slice(0, -3) + '.out');

// One packed per-byte table: ACT[raw] = normalized byte | class << 8,
// where the normalized byte upper-cases a-z and class is 1 for digits,
// 2 for letters A-Z, 0 for anything else (bytes >= 128 included: a
// letter outside A-Z never matches). VAL is the checksum value (digit
// 0..9, letter 10..35); MUL is 10 for digits and 100 for letters.
const ACT = new Int32Array(256);
const VAL = new Int32Array(256);
const MUL = new Int32Array(256);
for (let b = 0; b < 256; b++) ACT[b] = b;
for (let b = 97; b <= 122; b++) ACT[b] = b - 32;
for (let b = 48; b <= 57; b++) { ACT[b] = b | 256; VAL[b] = b - 48; MUL[b] = 10; }
for (let b = 65; b <= 90; b++) { ACT[b] = b | 512; VAL[b] = b - 55; MUL[b] = 100; }
for (let b = 97; b <= 122; b++) ACT[b] = (b - 32) | 512;

// The checksum is folded during the scan itself, in two parts. The
// rearranged number is the body (characters from position 4 on)
// followed by the head (the first four characters), and the head
// always expands to exactly 6 digits (two letters + two check
// digits), so the total mod 97 is (bodyRem * 10^6 + headRem) mod 97
// with 10^6 mod 97 = 27. headRem is folded from the first four
// characters as they are read; bodyRem folds each body character
// (rem * MUL + VAL) with a lazy reduction whenever rem passes 1e12,
// which keeps every intermediate an exact integer in a double and
// saves both the scratch writes and a second checksum pass.

// Size the output buffer from the newline count (each answer is at most
// "CC INVALID\n" = 11 bytes), with one spare line for a tail without LF.
let lineCount = 0;
for (let p = buf.indexOf(10); p !== -1; p = buf.indexOf(10, p + 1)) lineCount++;
const out = Buffer.allocUnsafe(lineCount * 11 + 11);
let op = 0;

const len = buf.length;
let i = 0;

function writeXX() {
  out[op++] = 88; out[op++] = 88; out[op++] = 32;
  out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
  out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
}
function writeCC(c0, c1, valid) {
  out[op++] = c0; out[op++] = c1; out[op++] = 32;
  if (valid) {
    out[op++] = 86; out[op++] = 65; out[op++] = 76; out[op++] = 73;
    out[op++] = 68; out[op++] = 10;
  } else {
    out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
    out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
  }
}
// Skip to just past the current line's newline (or to the end of input).
function skipLine() {
  const nl = buf.indexOf(10, i);
  i = nl === -1 ? len : nl + 1;
}

// Each line runs in phases: the two leading letters, the two check
// digits, then a tight body loop. A phase that decides the answer
// early (a non-letter up front, a pattern break, a 35th character)
// writes it and skips the rest of the line with skipLine().
while (i < len) {
  // Phase 1: first non-space byte must be a letter A-Z.
  let raw = buf[i];
  while (raw === 32) { i++; if (i >= len) break; raw = buf[i]; }
  if (i >= len) { writeXX(); break; }
  if (raw === 10) { i++; writeXX(); continue; }
  let act = ACT[raw];
  if ((act >> 8) !== 2) { writeXX(); skipLine(); continue; }
  const c0 = act & 255;
  let headRem = VAL[c0];
  i++;

  // Phase 2: second non-space byte must be a letter A-Z.
  if (i >= len) { writeXX(); break; }
  raw = buf[i];
  while (raw === 32) { i++; if (i >= len) break; raw = buf[i]; }
  if (i >= len) { writeXX(); break; }
  if (raw === 10) { i++; writeXX(); continue; }
  act = ACT[raw];
  if ((act >> 8) !== 2) { writeXX(); skipLine(); continue; }
  const c1 = act & 255;
  headRem = headRem * 100 + VAL[c1];
  i++;

  // Phase 3: two check digits.
  let n = 2;
  let pat = 1;
  for (let d = 0; d < 2; d++) {
    if (i >= len) { pat = 0; break; }
    raw = buf[i];
    while (raw === 32) { i++; if (i >= len) break; raw = buf[i]; }
    if (i >= len || raw === 10) { pat = 0; break; }
    act = ACT[raw];
    if ((act >> 8) !== 1) { pat = 0; break; }
    headRem = headRem * 10 + VAL[act & 255];
    n++;
    i++;
  }
  if (pat === 0) { writeCC(c0, c1, false); skipLine(); continue; }

  // Phase 4: body — letters and digits only, at most 34 in all,
  // folding the checksum remainder as bytes arrive.
  let bodyRem = 0;
  while (i < len) {
    raw = buf[i];
    if (raw === 10) { i++; break; }
    i++;
    if (raw === 32) continue;
    act = ACT[raw];
    if ((act >> 8) === 0) { pat = 0; break; }
    const b = act & 255;
    bodyRem = bodyRem * MUL[b] + VAL[b];
    if (bodyRem >= 1e12) bodyRem %= 97;
    n++;
    if (n > 34) { pat = 0; break; }
  }
  if (pat === 0) { writeCC(c0, c1, false); skipLine(); continue; }
  writeCC(c0, c1, n >= 15 && (bodyRem * 27 + headRem) % 97 === 1);
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(outPath, out.subarray(0, op));
