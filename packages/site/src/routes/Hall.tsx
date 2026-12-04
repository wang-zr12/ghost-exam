import { empty } from "../copy.js";
import "./Hall.css";

// The Hall root. The featured Verdict, headline, T1 table and leaderboard are
// built from site data by later tasks (section 7). Until any graded, non-pilot
// run exists, the Hall shows the copy-deck empty state verbatim, never a blank or
// fabricated screen. The only run in the repo today is a pre-action pilot, which
// is excluded from every aggregate and so never produces a result or headline.
export function Hall(): React.JSX.Element {
  return (
    <div className="hall">
      <p className="hall__empty">{empty.no_runs}</p>
    </div>
  );
}
