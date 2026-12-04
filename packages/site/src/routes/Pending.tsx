import { nav } from "../copy.js";
import "./Pending.css";

// Placeholder route bodies for screens owned by later tasks (Replay, Your turn,
// Tasks, BYO, About). They render only their own nav label so the route table
// and lazy loading are real now; they fabricate no result and hold no copy beyond
// the deck's nav labels. Each is replaced by its owning task's component.
function Pending({ title }: { title: string }): React.JSX.Element {
  return (
    <section className="pending" aria-labelledby="pending-title">
      <h1 id="pending-title" className="pending__title">
        {title}
      </h1>
    </section>
  );
}

export function ReplayPending(): React.JSX.Element {
  return <Pending title={nav.replay} />;
}
export function ExamPending(): React.JSX.Element {
  return <Pending title={nav.your_turn} />;
}
export function TasksPending(): React.JSX.Element {
  return <Pending title={nav.tasks} />;
}
export function ByoPending(): React.JSX.Element {
  return <Pending title={nav.byo} />;
}
export function AboutPending(): React.JSX.Element {
  return <Pending title={nav.about} />;
}
