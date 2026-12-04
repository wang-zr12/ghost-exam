import { useEffect, useRef, useState } from "react";
import "./scroll-x.css";

// A horizontal-scroll container that keeps wide content (a dense table or the
// fixed-width CRT) inside its own box so the page document never scrolls
// sideways on a narrow viewport. It becomes keyboard-focusable only when its
// content actually overflows, which is what WCAG 2.2 (SC 2.1.1 via axe's
// `scrollable-region-focusable`) asks for: a region a mouse can scroll must also
// be reachable and scrollable from the keyboard, but an empty tab stop should
// not be added when there is nothing to scroll.

export interface ScrollXProps {
  children: React.ReactNode;
  // Accessible name for the scrollable region (used only while focusable).
  label: string;
  className?: string;
}

export function ScrollX({ children, label, className }: ScrollXProps): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (): void => {
      setOverflowing(el.scrollWidth > el.clientWidth + 1);
    };
    measure();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [children]);

  return (
    <div
      ref={ref}
      className={className ? `scroll-x ${className}` : "scroll-x"}
      {...(overflowing
        ? { tabIndex: 0, role: "region", "aria-label": label }
        : {})}
    >
      {children}
    </div>
  );
}
