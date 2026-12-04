import { pages } from "../copy.js";
import { byoLead, byoBlocks } from "./byoBody.js";
import "./Text.css";

// The BYO route (R9.1). It renders the tested instructions from the project
// README: replay a recorded shift, open the Exam Hall, and inspect the evidence.
// Every command is verbatim from the README. The page does not print MCP client
// configuration, which has no tested setup documented in the repo yet.
export function Byo(): React.JSX.Element {
  return (
    <article className="textpage" aria-labelledby="byo-title">
      <h1 id="byo-title" className="textpage__title">
        {pages.byoTitle}
      </h1>
      <p className="textpage__lead">{byoLead()}</p>
      {byoBlocks.map((block) => (
        <section key={block.heading} className="textpage__section">
          <h2 className="textpage__heading">{block.heading}</h2>
          <p className="textpage__item">{block.lead}</p>
          {block.code && (
            <pre
              className="codeblock mono"
              tabIndex={0}
              role="region"
              aria-label={`${block.heading} commands`}
            >
              <code>{block.code}</code>
            </pre>
          )}
          {block.note && <p className="textpage__note">{block.note}</p>}
        </section>
      ))}
    </article>
  );
}
