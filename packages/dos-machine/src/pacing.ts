// Pure chunking for paced text input.
//
// The BIOS keyboard buffer holds only 15 keys, so sending too much at once
// drops characters. The measured rule is: type in chunks of at most 8
// characters, 120 ms apart. This module splits text into those chunks; the
// timing lives in the keyboard driver. Pure and isomorphic.

/** The maximum number of characters allowed in one chunk. */
export const MAX_CHUNK_SIZE = 8;

/** The pause between chunks, in milliseconds. */
export const CHUNK_INTERVAL_MS = 120;

/**
 * Split text into chunks of at most {@link MAX_CHUNK_SIZE} characters.
 *
 * Property guaranteed: for any input, every returned chunk has length in
 * 1..=MAX_CHUNK_SIZE, the chunks concatenate back to the input, and empty
 * input yields no chunks. Counting is by Unicode code point so a surrogate
 * pair is never split, which keeps a chunk safe to pass to keyboard_send_text.
 */
export function chunkText(text: string, maxChunkSize: number = MAX_CHUNK_SIZE): string[] {
  if (!Number.isInteger(maxChunkSize) || maxChunkSize < 1) {
    throw new Error(`chunkText: maxChunkSize must be a positive integer, got ${maxChunkSize}`);
  }
  if (text.length === 0) return [];

  const codePoints = Array.from(text);
  const chunks: string[] = [];
  for (let i = 0; i < codePoints.length; i += maxChunkSize) {
    chunks.push(codePoints.slice(i, i + maxChunkSize).join(""));
  }
  return chunks;
}
