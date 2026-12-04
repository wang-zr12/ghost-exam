import { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { TopNav } from "./shell/TopNav.js";
import { Footer } from "./shell/Footer.js";
import { shell } from "./copy.js";

// Routes are code-split with React.lazy so only the home page and shell load on
// first paint; every other screen loads on navigation. lazy() expects a module
// with a `default`, so each named export is adapted here — the source modules
// keep named exports only (no default export anywhere in the package).
const Hall = lazy(() => import("./routes/Hall.js").then((m) => ({ default: m.Hall })));
const NightShift = lazy(() => import("./routes/NightShift.js").then(m => ({ default: m.NightShift })));
const Replay = lazy(() =>
  import("./routes/Replay.js").then((m) => ({ default: m.Replay })),
);
const YourTurn = lazy(() =>
  import("./human/YourTurn.js").then((m) => ({ default: m.YourTurn })),
);
const Tasks = lazy(() =>
  import("./routes/Tasks.js").then((m) => ({ default: m.Tasks })),
);
const Byo = lazy(() => import("./routes/Byo.js").then((m) => ({ default: m.Byo })));
const About = lazy(() =>
  import("./routes/About.js").then((m) => ({ default: m.About })),
);
const NotFound = lazy(() =>
  import("./routes/NotFound.js").then((m) => ({ default: m.NotFound })),
);

export function App(): React.JSX.Element {
  // The scripted stills exporter loads a replay at `?still=1` and screenshots a
  // single frozen Verdict. In that mode the page is only the still card: no
  // TopNav, no Footer, no skip link, no transport or buttons (those are dropped
  // inside the "still" layout). The normal app chrome is suppressed so the
  // 1600x900 capture is exactly the card on the page background.
  const location = useLocation();
  const isStill =
    /^\/replay(\/|$)/.test(location.pathname) &&
    new URLSearchParams(location.search).get("still") === "1";

  if (isStill) {
    return (
      <main id="main">
        <Suspense fallback={null}>
          <Routes>
            <Route path="/replay" element={<Replay />} />
            <Route path="/replay/:runId" element={<Replay />} />
          </Routes>
        </Suspense>
      </main>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main">
        {shell.skipToMain}
      </a>
      <TopNav />
      <main id="main">
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<NightShift />} />
            <Route path="/results" element={<Hall />} />
            <Route path="/replay" element={<Replay />} />
            <Route path="/replay/:runId" element={<Replay />} />
            <Route path="/exam" element={<YourTurn />} />
            <Route path="/exam/:task" element={<YourTurn />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/byo" element={<Byo />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
