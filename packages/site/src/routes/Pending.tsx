import { nav } from "../copy.js";
import "./Pending.css";

// Placeholder route body for the Your-turn (human mode) screen, which is owned by
// another branch. It renders only its own nav label so the route table and lazy
// loading are real now; it fabricates no result and holds no copy beyond the
// deck's nav label. (Hall, Replay, Tasks, BYO and About are now real routes.)
function Pending({ title }: { title: string }): React.JSX.Element {
  return (
    <section className="pending" aria-labelledby="pending-title">
      <h1 id="pending-title" className="pending__title">
        {title}
      </h1>
    </section>
  );
}

export function ExamPending(): React.JSX.Element {
  return <Pending title={nav.your_turn} />;
}
