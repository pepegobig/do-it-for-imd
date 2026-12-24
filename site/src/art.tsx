import type { Game } from "../shared/catalog.ts";

const COLORS = ["#ff8cb3", "#ffb64d", "#9fe0b8", "#a9b8ff", "#ffd9a0", "#8fd3e8"];
/** A game's picture. A new visitor game without one shows its name in big letters. */
export function Art({ game, lazy = false }: { game: Game; lazy?: boolean }) {
  if (game.art) return <img src={game.art} alt="" width="720" height="450" loading={lazy ? "lazy" : "eager"} />;
  const n = [...game.id].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return <span className="letters" aria-hidden="true" style={{ background: COLORS[n % COLORS.length] }}>{game.name}</span>;
}
