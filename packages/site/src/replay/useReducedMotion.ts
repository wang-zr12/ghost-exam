import { useEffect, useState } from "react";

// Report whether the user prefers reduced motion. Used to disable auto-play, the
// cursor blink and the power-on animation (design system Motion rules). Safe
// under SSR/tests where matchMedia may be absent.
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mql.matches);
    const onChange = (e: MediaQueryListEvent): void => setReduced(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return reduced;
}
