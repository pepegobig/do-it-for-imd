// A row of games that moves from right to left by itself, one game at a time. Each game is in it once. After the last one it glides
// back to the first. It waits while somebody points at it, and stops for good when somebody moves it by hand.
import { type ReactNode, useEffect, useRef, useState } from "react";

const EVERY_MS = 4000;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** `later` keeps two rows from moving at the same moment. */
export function Row<T extends { id: string }>({ title, items, draw, later = 0 }: { title: string; items: T[]; draw: (item: T) => ReactNode; later?: number }) {
  const list = useRef<HTMLUListElement>(null), byHand = useRef(false);
  const [edge, setEdge] = useState({ first: true, last: true }); // both: everything fits, so there is nothing to move

  function look() {
    const box = list.current;
    if (!box) return { first: true, last: true };
    const now = { first: box.scrollLeft < 4, last: box.scrollLeft + box.clientWidth > box.scrollWidth - 4 };
    setEdge((was) => (was.first === now.first && was.last === now.last ? was : now));
    return now;
  }
  function move(by: 1 | -1) {
    const box = list.current, [a, b] = box ? ([...box.children] as HTMLElement[]) : [];
    if (!box || !a || !b) return;
    const width = b.offsetLeft - a.offsetLeft, back = by > 0 && look().last;
    box.scrollTo({ left: back ? 0 : (Math.round(box.scrollLeft / width) + by) * width, behavior: calm() ? "auto" : "smooth" });
  }
  const latest = useRef({ look, move });
  latest.current = { look, move };

  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const size = new ResizeObserver(() => latest.current.look());
    size.observe(box);
    let seen = false, every: ReturnType<typeof setInterval> | undefined;
    const view = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; }, { threshold: 0.6 });
    view.observe(box);
    const start = calm() ? undefined : setTimeout(() => {
      every = setInterval(() => {
        if (seen && !byHand.current && document.visibilityState === "visible" && !box.closest(".shelf")!.matches(":hover, :focus-within")) latest.current.move(1);
      }, EVERY_MS);
    }, later);
    return () => { size.disconnect(); view.disconnect(); clearTimeout(start); clearInterval(every); };
  }, [later]);

  const hand = (by?: 1 | -1) => { byHand.current = true; if (by) move(by); };
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-head">
        <h2>{title}</h2>
        {!(edge.first && edge.last) && <div><button type="button" disabled={edge.first} onClick={() => hand(-1)} aria-label={`${title}: back`}>‹</button><button type="button" disabled={edge.last} onClick={() => hand(1)} aria-label={`${title}: more`}>›</button></div>}
      </div>
      <ul ref={list} className="row" onScroll={look} onTouchStart={() => hand()} onWheel={(e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) hand(); }}>
        {items.map((item) => <li key={item.id}>{draw(item)}</li>)}
      </ul>
    </section>
  );
}
