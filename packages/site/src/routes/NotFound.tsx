import { Link } from "react-router-dom";
import { errors } from "../copy.js";
import "./Pending.css";

// Unknown path. The copy-deck not_found line already points back to the Hall.
export function NotFound(): React.JSX.Element {
  const [message, suffix] = errors.not_found.split(". ");
  return (
    <section className="pending" aria-labelledby="notfound-title">
      <h1 id="notfound-title" className="pending__title">
        {message}.
      </h1>
      <p>
        <Link to="/">{suffix}</Link>
      </p>
    </section>
  );
}
