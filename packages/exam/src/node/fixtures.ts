// Per-task fixture files for the exam floppy (Node-only, under src/node/).
//
// Some tasks ship a starting file on B: beyond the ACME program and seed data.
// t6 ("The letter") ships B:\LETTER.TXT with the body of the letter but no
// greeting and no sign-off: the examinee adds those in VIM. The body text is the
// exact copy-deck section 3.6 fixture, written with CRLF line endings, ASCII,
// ending with a single CRLF. Encoding it here (not reading a tracked file) keeps
// the fixture byte-exact and under the builder's control.
//
// Explicit ASCII-to-bytes so the bytes never depend on a platform encoding.

import type { FileEntry } from "../fat12-api.js";
import { EXAM_EPOCH } from "../disk-builder.js";

/** The exact t6 LETTER.TXT body lines (copy-deck 3.6), no greeting, no sign-off. */
export const T6_LETTER_BODY_LINES = [
  "Our order of October 24 came in on the 29th two",
  "cartons short: one carton of brass padlocks and one",
  "of D batteries. Both are on your packing slip.",
  "",
  "Please ship the padlocks as soon as you can. The",
  "batteries were for Halloween, which is tonight, so",
  "please credit our account for that carton instead.",
] as const;

/** Encode ASCII text to bytes, rejecting any non-ASCII code point. */
function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 0x7f) {
      throw new Error(`fixture must be ASCII; found code ${code} at offset ${i}`);
    }
    out[i] = code;
  }
  return out;
}

/** The t6 LETTER.TXT bytes: the body lines joined with CRLF, ending in one CRLF. */
export function t6LetterBytes(): Uint8Array {
  const text = T6_LETTER_BODY_LINES.join("\r\n") + "\r\n";
  return asciiBytes(text);
}

/**
 * The extra fixture files a task ships on B:, beyond the ACME program and the
 * seed INVENT.DAT. Returns an empty list for tasks with no fixtures (t1-t5).
 */
export function taskFixtures(taskId: string): FileEntry[] {
  if (taskId === "t6") {
    return [{ path: "LETTER.TXT", bytes: t6LetterBytes(), date: EXAM_EPOCH }];
  }
  return [];
}
