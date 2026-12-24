// Shared by the hosts that show other people's games (worker.js) and the games that visitors order (made.js).
export const SITE = "https://do-it-for-imd.swarmderby.workers.dev";
export const FRAMES = "frame-ancestors https://do-it-for-imd.swarmderby.workers.dev http://localhost:* http://172.17.0.1:*";
export const NO_WALLET = `<script>(()=>{const stop=e=>e.stopImmediatePropagation();addEventListener("eip6963:announceProvider",stop,true);
const hide=()=>{try{Object.defineProperty(window,"ethereum",{get:()=>undefined,set:()=>{},configurable:false})}catch{try{window.ethereum=undefined}catch{}}};hide();addEventListener("ethereum#initialized",hide,true)})()</script>`;
export const text = (body, status) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" } });
export const badPath = (path) => /\/\/|\\|%2e|%2f|%5c/i.test(path);
