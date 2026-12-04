import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { loadIndex, type SiteIndexFile } from "../data/loadIndex.js";
import { routerBasename } from "../basename.js";
import type { SiteTaskView } from "../data/types.js";
import { tasks as copy, empty } from "../copy.js";
import { duration, NOT_RUN_DASH } from "../data/format.js";
import "./Tasks.css";

// The Tasks route (R8.1-R8.5). The exam header with version and frozen state and
// the one-line rules; t1 Receiving first as a full-width hero card, the rest in a
// grid. Each card shows the memo on paper, the public checks (the plain-English
// `rules`), the reference action count, the human par and the disk hash — all
// from the index's task views, which carry only already-public fields (never
// grader params, reference solutions, check evidence or expected answers). A task
// not frozen in the lock file is tagged "not frozen yet" and offers no Take
// action.

type State =
  | { phase: "loading" }
  | { phase: "error" }
  | { phase: "ready"; index: SiteIndexFile };

export function Tasks(): React.JSX.Element {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const index = await loadIndex();
        if (!cancelled) setState({ phase: "ready", index });
      } catch {
        if (!cancelled) setState({ phase: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.phase === "loading") {
    return (
      <section className="tasks" aria-busy="true">
        <p className="tasks__status">{"\u00A0"}</p>
      </section>
    );
  }
  if (state.phase === "error") {
    return (
      <section className="tasks">
        <p className="tasks__status">{empty.no_runs}</p>
      </section>
    );
  }

  const { index } = state;
  const base = routerBasename(import.meta.env.BASE_URL);
  const basePrefix = base === "/" ? "" : base;
  const hero = index.tasks.find((t) => t.id === "t1") ?? null;
  const rest = index.tasks.filter((t) => t.id !== "t1");

  return (
    <section className="tasks" aria-labelledby="tasks-title">
      <header className="tasks__head">
        <h1 id="tasks-title" className="tasks__title">
          {copy.header}
        </h1>
        <p className="tasks__meta mono">
          exam {index.examVersion} {"\u00B7"}{" "}
          <span className={index.frozen ? "tasks__frozen" : "tasks__frozen tasks__frozen--no"}>
            {index.frozen ? copy.frozen : copy.notFrozen}
          </span>
        </p>
        <p className="tasks__rules">{copy.rules}</p>
      </header>

      {hero && <TaskCard task={hero} hero base={basePrefix} />}
      <div className="tasks__grid">
        {rest.map((t) => (
          <TaskCard key={t.id} task={t} base={basePrefix} />
        ))}
      </div>
    </section>
  );
}

function TaskCard({
  task,
  hero = false,
  base,
}: {
  task: SiteTaskView;
  hero?: boolean;
  base: string;
}): React.JSX.Element {
  return (
    <article className={hero ? "taskcard taskcard--hero" : "taskcard"}>
      {hero && <p className="taskcard__eyebrow mono">{copy.heroEyebrow}</p>}
      <header className="taskcard__head">
        <h2 className="taskcard__title">
          <span className="mono taskcard__id">{task.id.toUpperCase()}</span> {task.title}
        </h2>
        {!task.frozen && <span className="taskcard__tag">{copy.notFrozen}</span>}
      </header>

      <pre className="memo" aria-label={copy.memoLabel}>
        {task.memo}
      </pre>

      <div className="taskcard__checks">
        <h3 className="taskcard__label">{copy.publicChecks}</h3>
        <ul className="taskcard__rules">
          {task.rules.map((rule, i) => (
            <li key={i} className="taskcard__rule">
              {rule}
            </li>
          ))}
        </ul>
      </div>

      <dl className="taskcard__facts mono">
        <div className="taskcard__fact">
          <dt>{copy.referenceActions}</dt>
          <dd>{task.referenceActionCount}</dd>
        </div>
        <div className="taskcard__fact">
          <dt>{copy.humanPar}</dt>
          <dd>{task.humanParSeconds === null ? NOT_RUN_DASH : duration(task.humanParSeconds)}</dd>
        </div>
        <div className="taskcard__fact">
          <dt>{copy.diskHash}</dt>
          <dd>{task.diskSha256 === null ? NOT_RUN_DASH : task.diskSha256.slice(0, 12)}</dd>
        </div>
      </dl>

      <div className="taskcard__actions">
        {task.frozen ? (
          <Link className="btn btn--secondary" to={`${base}/exam/${task.id}`}>
            {copy.take}
          </Link>
        ) : null}
      </div>
    </article>
  );
}
