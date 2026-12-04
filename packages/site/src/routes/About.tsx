import { useEffect, useState } from "react";
import { loadIndex, type SiteIndexFile } from "../data/loadIndex.js";
import { pages } from "../copy.js";
import {
  aboutIntro,
  aboutSections,
  EXAM_LIMITS,
  type AboutSection,
} from "./aboutBody.js";
import "./Text.css";

// The About route (R9.2, R9.3, R9.4). It renders the copy-deck §8 body: what is
// real, what is a stand-in, the method, the limitations and the licenses.
// Placeholders (runs per task, task count) come from the index; the human
// baseline lines render only when the data shows a human row is present, so the
// page never asserts a completed human baseline that isn't in the data. Stand-ins
// are named as stand-ins and the software is never called "from 1991". The
// licenses link to the notices carried into site data.

type State =
  | { phase: "loading" }
  | { phase: "ready"; index: SiteIndexFile | null };

export function About(): React.JSX.Element {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const index = await loadIndex();
        if (!cancelled) setState({ phase: "ready", index });
      } catch {
        // The About text does not depend on a graded run; fall back to the
        // limits with zeroed-out data counts rather than failing the page.
        if (!cancelled) setState({ phase: "ready", index: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.phase === "loading") {
    return (
      <article className="textpage" aria-busy="true">
        <p>{"\u00A0"}</p>
      </article>
    );
  }

  const counts = state.index?.headlineCounts ?? null;
  const sections = aboutSections({
    maxSteps: EXAM_LIMITS.maxSteps,
    maxMinutes: EXAM_LIMITS.maxMinutes,
    maxRestarts: EXAM_LIMITS.maxRestarts,
    runsPerTask: counts?.runsPerTask ?? null,
    taskCount: counts?.taskCount ?? 0,
    humanPresent: counts?.humanFirstTimePresent ?? false,
  });
  // The licenses file carried alongside the static machine download.
  const base = import.meta.env.BASE_URL;
  const noticesHref = `${base.endsWith("/") ? base : base + "/"}licenses/third_party/NOTICES.md`;

  return (
    <article className="textpage" aria-labelledby="about-title">
      <h1 id="about-title" className="textpage__title">
        {pages.aboutTitle}
      </h1>
      <p className="textpage__lead">{aboutIntro()}</p>
      {sections.map((section) => (
        <Section key={section.heading} section={section} noticesHref={noticesHref} />
      ))}
    </article>
  );
}

function Section({
  section,
  noticesHref,
}: {
  section: AboutSection;
  noticesHref: string;
}): React.JSX.Element {
  const isLicenses = section.heading === pages.licensesTitle;
  return (
    <section className="textpage__section">
      <h2 className="textpage__heading">{section.heading}</h2>
      <ul className="textpage__list">
        {section.items.map((item, i) => (
          <li key={i} className="textpage__item">
            <Marked text={item} />
          </li>
        ))}
      </ul>
      {isLicenses && (
        <p className="textpage__item">
          <a className="textpage__link" href={noticesHref} rel="noreferrer">
            Open the full notices
          </a>
        </p>
      )}
    </section>
  );
}

// Render a copy-deck bullet, promoting a leading "**bold lead-in**" to a <strong>
// and leaving `backtick code` as inline mono. No other markup is interpreted; the
// text is otherwise shown verbatim.
function Marked({ text }: { text: string }): React.JSX.Element {
  const parts: React.JSX.Element[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(<span key={key++}>{text.slice(last, m.index)}</span>);
    if (m[1] !== undefined) parts.push(<strong key={key++}>{m[1]}</strong>);
    else if (m[2] !== undefined)
      parts.push(
        <code key={key++} className="mono">
          {m[2]}
        </code>,
      );
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(<span key={key++}>{text.slice(last)}</span>);
  return <>{parts}</>;
}
