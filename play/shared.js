// Shared by the hosts that show other people's games (worker.js) and the games that visitors order (made.js).
export const SITE = "https://do-it-for-imd.swarmderby.workers.dev";
export const FRAMES = "frame-ancestors https://do-it-for-imd.swarmderby.workers.dev http://localhost:* http://172.17.0.1:*";
export const NO_WALLET = `<script>(()=>{const stop=e=>e.stopImmediatePropagation();addEventListener("eip6963:announceProvider",stop,true);
const hide=()=>{try{Object.defineProperty(window,"ethereum",{get:()=>undefined,set:()=>{},configurable:false})}catch{try{window.ethereum=undefined}catch{}}};hide();addEventListener("ethereum#initialized",hide,true)})()</script>`;
/** What a play to earn game calls. It only tells the arcade's page what happened: the page and its Worker count and pay (../site/src/earn.tsx). */
export const PLAY_TO_EARN = `<script>(()=>{const say=(what,n)=>parent.postMessage({playToEarn:what,n:Math.min(100,Math.max(1,Math.floor(Number(n??1))||1))},"*");
Object.defineProperty(window,"PlayToEarn",{value:Object.freeze({start:()=>say("start"),coin:(n)=>say("coin",n),task:(n)=>say("task",n),end:()=>say("end")})})})()</script>`;
export const text = (body, status) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" } });
export const badPath = (path) => /\/\/|\\|%2e|%2f|%5c/i.test(path);
