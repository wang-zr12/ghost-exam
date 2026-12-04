import { Link, NavLink, useLocation } from "react-router-dom";
import { shell } from "../copy.js";
import { SoundToggle } from "../sound/SoundToggle.js";
import "./TopNav.css";

// The site's routes in display order. The wordmark links to the Hall; the frozen
// clock sits at the right. The current route gets bone text and a 2px underline
// via the aria-current styling in TopNav.css.
const routes = [
  { to: "/#proctor", label: "Play the proctor", end: true },
  { to: "/#finding", label: "All 108 shifts", end: true },
  { to: "/exam", label: "Work a shift", end: false },
  { to: "/results", label: "Results", end: false },
  { to: "/byo", label: "Run your agent", end: false },
  { to: "/about", label: "About", end: false },
] as const;

export function TopNav(): React.JSX.Element {
  const location = useLocation();
  return (
    <header className="topnav">
      <nav className="topnav__inner" aria-label="Primary">
        <NavLink to="/" className="topnav__wordmark" end>
          {shell.wordmark}
        </NavLink>
        <ul className="topnav__routes">
          {routes.map((route) => (
            <li key={route.to}>
              {route.to.includes("#") ? <Link
                to={route.to}
                className={location.pathname === "/" && location.hash === route.to.slice(route.to.indexOf("#")) ? "topnav__link topnav__link--active" : "topnav__link"}
                aria-current={location.pathname === "/" && location.hash === route.to.slice(route.to.indexOf("#")) ? "location" : undefined}
                onClick={() => { if (location.pathname === "/") document.getElementById(route.to.split("#")[1]!)?.scrollIntoView({ behavior: "smooth" }); }}
              >{route.label}</Link> : <NavLink
                to={route.to}
                end={route.end}
                className={({ isActive }) =>
                  isActive ? "topnav__link topnav__link--active" : "topnav__link"
                }
              >
                {route.label}
              </NavLink>}
            </li>
          ))}
        </ul>
        <time className="topnav__clock mono" dateTime="1991-10-31T23:47:00">
          THU 31 OCT 1991 · 23<span className="clock-colon">:</span>47
        </time>
        <SoundToggle className="topnav__sound mono" />
      </nav>
    </header>
  );
}
