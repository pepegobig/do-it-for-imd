import { useEffect, useState } from "react";
import { Moon, Sun } from "./icons.tsx";

const page = document.documentElement;
/** The dark and light switch. A visitor starts with light, and this browser remembers the choice (public/theme.js reads it). */
export function ThemeSwitch() {
  const [dark, setDark] = useState(page.dataset.theme === "dark");
  useEffect(() => { // a phone colours its address bar with this
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = getComputedStyle(document.body).backgroundColor;
  }, [dark]);
  const turn = () => {
    const next = dark ? "light" : "dark";
    page.dataset.theme = next; setDark(!dark);
    try { localStorage.setItem("imd-theme", next); } catch { /* private window */ }
  };
  return <button type="button" className="theme" onClick={turn} aria-pressed={dark} aria-label="Dark mode" title={dark ? "Light mode" : "Dark mode"}>{dark ? <Sun /> : <Moon />}</button>;
}
