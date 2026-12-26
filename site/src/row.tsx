// A row of games. It moves only when the visitor moves it: with the two buttons, a wheel or a finger (the owner, 2026-12-26).
import { type ReactNode, useEffect, useRef, useState } from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Row<T extends { id: string }>({ title, items, draw }: { title: string; items: T[]; draw: (item: T) => ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ first: true, last: true }); // both: everything fits, so there is nothing to move

  function look() {
    const box = list.current;
    if (!box) return;
    const now = { first: box.scrollLeft < 4, last: box.scrollLeft + box.clientWidth > box.scrollWidth - 4 };
    setEdge((was) => (was.first === now.first && was.last === now.last ? was : now));
  }
  function move(by: 1 | -1) {
    const box = list.current, [a, b] = box ? ([...box.children] as HTMLElement[]) : [];
    if (!box || !a || !b) return;
    const width = b.offsetLeft - a.offsetLeft;
    box.scrollTo({ left: (Math.round(box.scrollLeft / width) + by) * width, behavior: calm() ? "auto" : "smooth" });
  }
  useEffect(() => {
    const size = new ResizeObserver(look);
    if (list.current) size.observe(list.current);
    return () => size.disconnect();
  }, []);

  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-head">
        <h2>{title}</h2>
        {!(edge.first && edge.last) && <div><button type="button" disabled={edge.first} onClick={() => move(-1)} aria-label={`${title}: back`}>‹</button><button type="button" disabled={edge.last} onClick={() => move(1)} aria-label={`${title}: more`}>›</button></div>}
      </div>
      <ul ref={list} className="row" onScroll={look}>
        {items.map((item) => <li key={item.id}>{draw(item)}</li>)}
      </ul>
    </section>
  );
}
