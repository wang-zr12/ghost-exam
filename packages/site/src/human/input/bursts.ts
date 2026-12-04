// Burst grouping (R5.5, R7.2, R12.3). A visitor's raw input is a sequence of
// printable characters and named-key presses. We group it into Action_Bursts:
// a run of printable characters is ONE burst (one `type` Action), and each
// named key is its own burst (one `press` Action). One burst equals one trace
// step and one counted action, so a human's count is comparable to an agent's.
//
// The chunk cap lives in the dos-machine loader; this module only groups and
// exposes the hardware chunks (via chunkText) so a property test can prove no
// chunk ever exceeds the buffer-safe size. Pure: no DOM, no emulator.

import type { Action, KeyName } from "@ghost-exam/contracts";
import { MAX_CHUNK_SIZE, chunkText } from "@ghost-exam/dos-machine";

/** One raw input item: a printable character, or a named key press. */
export type RawInput =
  | { readonly kind: "char"; readonly char: string }
  | { readonly kind: "key"; readonly key: KeyName };

/** One grouped burst: a printable run (`type`) or a single key (`press`). */
export type Burst =
  | { readonly kind: "type"; readonly text: string }
  | { readonly kind: "key"; readonly key: KeyName };

/** A grouped burst paired with the contracts Action and hardware chunks. */
export interface GroupedBurst {
  /** The burst. */
  readonly burst: Burst;
  /** The one contracts Action this burst records as (intent filled by caller). */
  readonly action: Action;
  /** The hardware chunks the loader sends (only for a `type` burst). */
  readonly chunks: readonly string[];
}

const EMPTY_INTENT = "";

/**
 * Group a raw input sequence into bursts. Consecutive `char` items coalesce
 * into one `type` burst; each `key` item is its own `press` burst. An empty
 * sequence yields no bursts.
 */
export function groupBursts(inputs: readonly RawInput[]): Burst[] {
  const bursts: Burst[] = [];
  let pending = "";
  const flush = (): void => {
    if (pending.length > 0) {
      bursts.push({ kind: "type", text: pending });
      pending = "";
    }
  };
  for (const input of inputs) {
    if (input.kind === "char") {
      pending += input.char;
    } else {
      flush();
      bursts.push({ kind: "key", key: input.key });
    }
  }
  flush();
  return bursts;
}

/** Map one burst to its contracts Action with the given intent. */
export function burstToAction(burst: Burst, intent: string = EMPTY_INTENT): Action {
  if (burst.kind === "type") {
    return { type: "type", text: burst.text, intent };
  }
  return { type: "press", key: burst.key, times: 1, intent };
}

/** The hardware chunks a burst sends: `type` is chunked, a key sends nothing. */
export function burstChunks(burst: Burst): string[] {
  return burst.kind === "type" ? chunkText(burst.text, MAX_CHUNK_SIZE) : [];
}

/**
 * Group a raw input sequence and attach, for each burst, its contracts Action
 * and the hardware chunks the loader will send. One GroupedBurst per burst.
 */
export function groupedBursts(
  inputs: readonly RawInput[],
  intentFor?: (burst: Burst, index: number) => string,
): GroupedBurst[] {
  const bursts = groupBursts(inputs);
  return bursts.map((burst, index) => ({
    burst,
    action: burstToAction(burst, intentFor ? intentFor(burst, index) : EMPTY_INTENT),
    chunks: burstChunks(burst),
  }));
}
