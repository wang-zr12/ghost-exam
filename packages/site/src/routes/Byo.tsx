import { pages } from "../copy.js";
import { byoLead, byoBlocks } from "./byoBody.js";
import "./Text.css";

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
      <p><a href="https://github.com/wang-zr12/ghost-exam/blob/main/docs/kiro/bring-your-own-agent.md">Full local setup and practice instructions</a></p>
    </article>
  );
}
