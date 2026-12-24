// The script that a game's frame gets first. It hides the browser's own wallets from the game and offers one wallet instead, which
// passes each request to the site around the frame (../src/bridge.ts). It announces that wallet in both usual ways.
export const BRIDGE = `<script>(()=>{
const ours=(o)=>o==="https://do-it-for-imd.swarmderby.workers.dev"||/^http:\\/\\/(localhost|172\\.17\\.0\\.1):\\d+$/.test(o);
const wait=new Map(),on={};let n=0;
const wallet={request:({method,params})=>new Promise((ok,no)=>{const id=++n;wait.set(id,[ok,no]);parent.postMessage({imdWallet:1,id,method,params:params===undefined?[]:JSON.parse(JSON.stringify(params))},"*")}),
on(k,f){(on[k]=on[k]||[]).push(f);return wallet},removeListener(k,f){on[k]=(on[k]||[]).filter((g)=>g!==f);return wallet}};
wallet.addListener=wallet.on;wallet.off=wallet.removeListener;
addEventListener("message",(e)=>{const d=e.data;if(e.source!==parent||!ours(e.origin)||!d||d.imdWallet!==1)return;
if(d.event){for(const f of [...(on[d.event]||[])])try{f(d.value)}catch(x){console.error(x)}return}
const w=wait.get(d.id);if(!w)return;wait.delete(d.id);if(d.error)w[1](Object.assign(new Error(d.error.message),{code:d.error.code}));else w[0](d.result)});
const info={uuid:"5b0f6d3e-9c1f-4f0b-8a55-d017f0121d00",name:"Your wallet",rdns:"dev.workers.swarmderby.do-it-for-imd",icon:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='6' fill='%23ff4b1f'/%3E%3Cpath d='M5 8h14v9H5z' fill='%23fff'/%3E%3C/svg%3E"};
const say=()=>dispatchEvent(new CustomEvent("eip6963:announceProvider",{detail:Object.freeze({info,provider:wallet})}));
addEventListener("eip6963:announceProvider",(e)=>{if(!e.detail||e.detail.provider!==wallet)e.stopImmediatePropagation()},true);
addEventListener("eip6963:requestProvider",say);
try{Object.defineProperty(window,"ethereum",{get:()=>wallet,set:()=>{},configurable:false})}catch(x){}
say()})()</script>`;
