# Fastest Bulk IBAN Checksum Validator

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/duyplus2022/iban-validator/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/duyplus2022/iban-validator/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

A bulk IBAN validator in plain Node.js (standard library only), built for
the make.fun "Fastest Bulk IBAN Checksum Validator in Node" bounty. It
reads the single test file from `/input/<id>.in` and writes one answer
line per input line to `/output/<id>.out`: `CC VALID`, `CC INVALID`, or
`XX INVALID` when the first two non-space characters are not both A-Z.

## How it works

- One packed per-byte table maps every input byte to its upper-case form
  and its class (digit, letter A-Z, or other) in a single lookup.
- Each line runs in phases — the two leading letters, the two check
  digits, then a tight body loop — so the common path touches each byte
  with as few branches as possible.
- A line whose answer is decided early (a non-letter up front, a pattern
  break, a 35th character) is skipped with one native `indexOf` search
  for its newline instead of a byte-by-byte walk.
- The mod-97 checksum is folded during the scan: the head (first four
  characters, always 6 expanded digits) and the body accumulate
  separate remainders, combined at the line's end as
  `(bodyRem * 27 + headRem) mod 97` — no scratch copy, no second pass.
- Answers are written as raw bytes into one preallocated buffer sized
  from the input's newline count — no string building per line.

## Run

```sh
node main.ts
```

Reads `/input/<id>.in`, writes `/output/<id>.out`. For local runs,
`MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` stand in for those paths.

## Verification

- All three public examples from the bounty kit (brief, edges, and the
  95,189-line practice test) match the reference outputs exactly.
- A 60,000-line fuzz set covering every line kind the rules describe
  (valid IBANs in every layout, single errors, lengths 13–70, check
  digits 00/01/02/97/98/99, letters in the check digits, punctuation and
  non-ASCII letters inside IBANs, empty and spaces-only lines) matches
  a BigInt oracle written straight from the brief, line for line.
- On a 1,000,000-line mixed file the entry uses about 14% less CPU
  than a reference-style byte loop (remainder reduced past 1e7, no
  early-exit skips), Node.js startup included in both.
