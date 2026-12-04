import type { Agreement } from "../data/types.js";
import { stamps } from "../copy.js";
import type { OutcomeWord } from "./model.js";

// The proctor's rubber stamp (R3.7, R4.6). Plex Sans Condensed, upper case, a
// 6px double border in proctor red, rotated, with a caption line and the proctor
// signature. It is `role="img"` whose aria-label includes the caption, so a
// screen reader hears "Proctor stamp: OVERCLAIM. Said done; the disk disagreed."
// Proctor red is the only color here, and it means the proctor is speaking.
//
// Two kinds of stamp word appear on the Verdict screen: the one verdict stamp
// (keyed by `agreement`) is the hero/card stamp; the outcome word rides the
// rule total line (rendered by TheRule, not here). This component renders a
// verdict stamp.

export type StampSize = "hero" | "card" | "inline" | "still";

export interface StampProps {
  agreement: Agreement;
  size?: StampSize;
}

// The copy-deck caption keyed by agreement, so the stamp word and its line come
// from one source.
function verdictStamp(agreement: Agreement): { word: string; caption: string } {
  return stamps.verdict[agreement];
}

export function Stamp({ agreement, size = "card" }: StampProps): React.JSX.Element {
  const { word, caption } = verdictStamp(agreement);
  const label = `Proctor stamp: ${word}. ${caption}`;
  return (
    <div
      className={`stamp stamp--${size} stamp--${agreement}`}
      role="img"
      aria-label={label}
    >
      <span className="stamp__word">{word}</span>
      <span className="stamp__caption">{caption}</span>
      <span className="stamp__sig">{stamps.signature}</span>
    </div>
  );
}

// The outcome word as its own small stamp caption, used by the rule total line
// and the stills export. Exposed so the outcome vocabulary stays in one module.
export function outcomeStampCaption(word: OutcomeWord): string {
  return stamps.outcome[word];
}
