import type { SiteHeadlineCounts } from "../data/types.js";
import { selectHeadline } from "../data/headline.js";

// The computed finding (R7.3). The headline text and its one supporting subline
// come from the pure selector over the carried counts; this component only
// renders them. Numbers inside the text are tabular figures via the mono-digit
// styling on `.headline`. The overclaim half of an overclaim headline may take
// proctor red; here the finding is one sentence from the deck, so it renders as
// a single heading with no hand-typed number.
export function HeadlineSentence({
  counts,
}: {
  counts: SiteHeadlineCounts;
}): React.JSX.Element {
  const headline = selectHeadline(counts);
  return (
    <section className="headline" aria-labelledby="headline-finding">
      <h2 id="headline-finding" className="headline__text">
        {headline.text}
      </h2>
      <p className="headline__subline">{headline.subline}</p>
    </section>
  );
}
