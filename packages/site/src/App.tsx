import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { TopNav } from "./shell/TopNav.js";
import { Footer } from "./shell/Footer.js";
import { shell } from "./copy.js";

// Routes are code-split with React.lazy so only the Hall and the shell load on
// first paint; every other screen loads on navigation. lazy() expects a module
// with a `default`, so each named export is adapted here — the source modules
// keep named exports only (no default export anywhere in the package).
const Hall = lazy(() => import("./routes/Hall.js").then((m) => ({ default: m.Hall })));
const ReplayPending = lazy(() =>
  import("./routes/Pending.js").then((m) => ({ default: m.ReplayPending })),
);
const ExamPending = lazy(() =>
  import("./routes/Pending.js").then((m) => ({ default: m.ExamPending })),
);
const TasksPending = lazy(() =>
  import("./routes/Pending.js").then((m) => ({ default: m.TasksPending })),
);
const ByoPending = lazy(() =>
  import("./routes/Pending.js").then((m) => ({ default: m.ByoPending })),
);
const AboutPending = lazy(() =>
  import("./routes/Pending.js").then((m) => ({ default: m.AboutPending })),
);
const NotFound = lazy(() =>
  import("./routes/NotFound.js").then((m) => ({ default: m.NotFound })),
);

export function App(): React.JSX.Element {
  return (
    <>
      <a className="skip-link" href="#main">
        {shell.skipToMain}
      </a>
      <TopNav />
      <main id="main">
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Hall />} />
            <Route path="/replay" element={<ReplayPending />} />
            <Route path="/replay/:runId" element={<ReplayPending />} />
            <Route path="/exam" element={<ExamPending />} />
            <Route path="/exam/:task" element={<ExamPending />} />
            <Route path="/tasks" element={<TasksPending />} />
            <Route path="/byo" element={<ByoPending />} />
            <Route path="/about" element={<AboutPending />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
