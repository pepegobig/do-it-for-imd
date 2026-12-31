import "@fontsource/dela-gothic-one/latin-400.css";
import "@fontsource-variable/familjen-grotesk/wght.css";
import "@fontsource-variable/martian-mono/wght.css";
import "@fontsource/sniglet/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "./styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect, RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { ArcadeProvider, useArcade } from "./arcade.tsx";
import { Home } from "./home.tsx";
import { How } from "./how.tsx";
import { findGame, SWARM } from "../shared/catalog.ts";
import { Leaderboard } from "./board.tsx";
import { Made, Make, Remix } from "./make.tsx";
import { NeedMore } from "./more.tsx";
import { Play } from "./play.tsx";
import { ThemeSwitch } from "./theme.tsx";
import { World } from "./world.tsx";

export const NotFound = () => (
  <header className="intro"><h1>Nothing here</h1><p>This page does not exist. <Link to="/">Go to the arcade</Link></p></header>
);

function Shell() {
  const state = useArcade();
  return (
    <ArcadeProvider>
      <a className="skip" href="#main">Skip to the games</a>
      <nav className="top" aria-label="Main">
        <Link to="/" className="mark">Do It For IMD</Link>
        <span className="nav"><Link to="/games">Games</Link><Link to="/make">Make</Link><Link to="/leaderboard">Leaderboard</Link><Link to="/how">How it works</Link><a href={SWARM} target="_blank" rel="noopener">IMD swarm</a></span>
        <p className="now"><span><b>{state?.here ?? 0}</b> online</span></p>
        <ThemeSwitch />
      </nav>
      <main id="main"><Outlet /></main>
      <NeedMore />
      <footer className="foot">
        <p>Every game here is built with the <a href={SWARM} target="_blank" rel="noopener">IMD swarm</a>.</p>
        <p><Link to="/games">Games</Link><Link to="/make">Make a game</Link><Link to="/leaderboard">Leaderboard</Link><Link to="/how">How it works</Link></p>
      </footer>
    </ArcadeProvider>
  );
}

const root = createRootRoute({ component: Shell, notFoundComponent: NotFound });
const page = (path: string, component: () => React.ReactNode) => createRoute({ getParentRoute: () => root, path, component });
const router = createRouter({
  routeTree: root.addChildren([page("/", World), page("/games", Home), page("/leaderboard", Leaderboard), page("/made/$job", Made), page("/how", How), createRoute({
    getParentRoute: () => root, path: "/onchain", beforeLoad: () => { throw redirect({ to: "/how", hash: "numbers" }); }, // an old address
  }), createRoute({
    getParentRoute: () => root, path: "/remix/$game", component: Remix, validateSearch: (q: Record<string, unknown>): { earn?: true } => (q.earn === true ? { earn: true } : {}),
  }), createRoute({
    getParentRoute: () => root, path: "/make", component: Make,
    validateSearch: (q: Record<string, unknown>): { kind?: "level" | "hook"; hook?: true; earn?: true; like?: string; of?: string } => ({ ...(q.kind === "level" || q.kind === "hook" ? { kind: q.kind } : {}), ...(q.hook === true ? { hook: true } : {}), ...(q.earn === true ? { earn: true as const } : {}), ...(typeof q.like === "string" && findGame(q.like) ? { like: q.like } : {}), ...(q.kind === "level" && typeof q.of === "string" && /^[0-9a-f-]{36}$/.test(q.of) ? { of: q.of } : {}) }),
  }), createRoute({
    getParentRoute: () => root, path: "/levels", beforeLoad: () => { throw redirect({ to: "/make", search: { kind: "level" } }); }, // the address of the old level page
  }), createRoute({
    getParentRoute: () => root, path: "/play/$game", component: Play,
  })]),
  scrollRestoration: true,
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>,
);
