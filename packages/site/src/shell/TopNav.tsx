import { NavLink } from "react-router-dom";
import { nav, shell } from "../copy.js";
import "./TopNav.css";

// The site's routes in display order. The wordmark links to the Hall; the frozen
// clock sits at the right. The current route gets bone text and a 2px underline
// via the aria-current styling in TopNav.css.
const routes = [
  { to: "/", label: nav.hall, end: true },
  { to: "/replay", label: nav.replay, end: false },
  { to: "/exam", label: nav.your_turn, end: false },
  { to: "/tasks", label: nav.tasks, end: false },
  { to: "/byo", label: nav.byo, end: false },
  { to: "/about", label: nav.about, end: false },
] as const;

export function TopNav(): React.JSX.Element {
  return (
    <header className="topnav">
      <nav className="topnav__inner" aria-label="Primary">
        <NavLink to="/" className="topnav__wordmark" end>
          {shell.wordmark}
        </NavLink>
        <ul className="topnav__routes">
          {routes.map((route) => (
            <li key={route.to}>
              <NavLink
                to={route.to}
                end={route.end}
                className={({ isActive }) =>
                  isActive ? "topnav__link topnav__link--active" : "topnav__link"
                }
              >
                {route.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <time className="topnav__clock mono" dateTime="1991-10-31T23:47:00">
          {shell.clock}
        </time>
      </nav>
    </header>
  );
}
