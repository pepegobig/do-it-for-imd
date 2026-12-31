// Somebody who made a real swap with own coins finds a golden door on the front page and just walks in (the owner, 2026-12-30).
const KEY = "imd-golden-door", EVENT = "golden-door";
export const golden = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
export const makeGolden = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* private window */ } window.dispatchEvent(new Event(EVENT)); };
export const onGolden = (f: () => void) => { window.addEventListener(EVENT, f); return () => window.removeEventListener(EVENT, f); };
