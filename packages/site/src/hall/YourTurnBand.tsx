import { Link } from "react-router-dom";
import { yourTurnBand, cta } from "../copy.js";

// The Your-turn band (R7.7, R7.8): the copy-deck call to action with exactly one
// primary proctor-red button. The human exam route lives on another branch; the
// band points at the Your-turn route (`/exam`) so the single next action is
// obvious. No CRT here (the design shows the band's attract CRT only on desktop;
// phones show the button alone, and the attract CRT is owned by human mode).
export function YourTurnBand({ base }: { base: string }): React.JSX.Element {
  return (
    <section className="yourturn" aria-labelledby="yourturn-title">
      <div className="yourturn__text">
        <h2 id="yourturn-title" className="yourturn__title">
          {yourTurnBand.title}
        </h2>
        <p className="yourturn__intro">{yourTurnBand.intro}</p>
      </div>
      <Link className="btn btn--primary" to={`${base}/exam`}>
        {cta.takeExam}
      </Link>
    </section>
  );
}
