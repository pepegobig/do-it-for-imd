// Records the game and gives the video to Neighbor (the owner's spec of 2026-12-25). A game runs in a frame from another address, so this page cannot read its picture. The
// browser records this tab instead and crops it to the box around the game. Only Chrome and Edge on a computer can do that.
// The video goes from tab to tab. No server of ours sees it, and there is no key.
export const NEIGHBOR = "https://neighborslobby.com"; // exactly this address. It takes videos only from our live address (HANDOFF_ORIGINS on their side)
export const MAX_MS = 2 * 60_000;

/** MP4 first, because it plays on every phone. */
const TYPES = [
  "video/mp4;codecs=avc1.64002A,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1.64002A,opus", "video/mp4;codecs=avc1.42E01F,opus",
  "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm",
];
// Region Capture is not in TypeScript's types yet.
declare const CropTarget: { fromElement(e: Element): Promise<object> };
type CropTrack = MediaStreamTrack & { cropTo(target: object): Promise<void> };

/** A phone or a tablet: no browser there can record a tab. */
export const touchOnly = () => matchMedia("(pointer: coarse) and (hover: none)").matches;
export const canRecord = () => !!navigator.mediaDevices?.getDisplayMedia && "CropTarget" in window && "MediaRecorder" in window && !touchOnly();

/** The page of the game, on /play/<id>. A game that the swarm made has its order in the address, so the name of a game never makes a link. */
export const gameLink = () => location.origin + location.pathname;
/** "0:07" */
export const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
/** "Penny Fathom: a submarine coin hunt" -> "Penny Fathom". Only the names of the swarm's own games have such a second part. */
export const shortName = (name: string, made: boolean) => (made && name.split(":")[0]!.trim()) || name;
export const fileName = (name: string, type: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "game"}-gameplay.${type.includes("mp4") ? "mp4" : "webm"}`;

export interface Clip { blob: Blob; ms: number; sound: boolean }
/** Call it directly from a click, or the browser refuses. `frame` is the box around the game. Null: the player said no, or onFail has the reason. */
export async function startRecording(frame: Element, { onTick, onDone, onFail }: { onTick: (ms: number) => void; onDone: (clip: Clip) => void; onFail: (message: string) => void }): Promise<{ stop: () => void } | null> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { max: 1920 }, height: { max: 1080 }, frameRate: { ideal: 30, max: 30 } }, // the file stays small on a large screen
      audio: { suppressLocalAudioPlayback: false }, // the player still hears the game
      preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude", systemAudio: "exclude",
    } as DisplayMediaStreamOptions);
  } catch (e) {
    const { name, message } = e as DOMException;
    if (name !== "NotAllowedError" || /system/i.test(message)) onFail("Your browser did not start the recording. Please try again."); // otherwise the player pressed Cancel
    return null;
  }
  const end = () => { for (const t of stream.getTracks()) t.stop(); }; // this also removes the browser's "sharing" bar
  const [video] = stream.getVideoTracks() as CropTrack[];
  if (!frame.isConnected) { end(); return null; } // the player went to another game while the browser asked
  try { await video!.cropTo(await CropTarget.fromElement(frame)); } catch { end(); onFail('Pick "This tab" to record the game.'); return null; } // cropping works only on this tab
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: TYPES.find((t) => MediaRecorder.isTypeSupported(t)), videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 });
  } catch { end(); onFail("Your browser did not start the recording. Please try again."); return null; }
  const parts: Blob[] = [], sound = stream.getAudioTracks().length > 0, began = performance.now();
  let ms = 0;
  const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
  const timer = setInterval(() => { ms = Math.min(MAX_MS, performance.now() - began); onTick(ms); if (ms >= MAX_MS) stop(); }, 250);
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  recorder.onerror = stop;
  recorder.onstop = () => {
    clearInterval(timer); end();
    const blob = new Blob(parts, { type: recorder.mimeType });
    if (blob.size) onDone({ blob, ms: Math.min(MAX_MS, performance.now() - began), sound }); else onFail("The recording is empty. Please try again.");
  };
  video!.onended = stop; // "Stop sharing" in the browser's bar
  recorder.start(1000);
  return { stop };
}

/** opening: the tab is open. silent: Neighbor did not ask for the video. received: it has the video, and the player goes on there. */
export type Handoff = { state: "opening" | "silent" | "blocked" | "received" | "too_large" | "not_a_video" } | { state: "posted"; url: string | null };
const SILENT_MS = 30_000;
/** Opens Neighbor and gives it the video when it asks. Call it directly from a click: the browser blocks the new tab otherwise. The returned function stops listening. */
export function postToNeighbor({ file, title, link, onState }: { file: Blob; title: string; link: string; onState: (h: Handoff) => void }): () => void {
  const tab = window.open(`${NEIGHBOR}/post-gameplay`, "_blank"); // without "noopener", because the two tabs talk
  if (!tab) { onState({ state: "blocked" }); return () => {}; }
  let sent = false;
  const wait = setTimeout(() => { if (!sent) onState({ state: "silent" }); }, SILENT_MS), done = () => { clearTimeout(wait); window.removeEventListener("message", hear); };
  function hear(e: MessageEvent) {
    const d = e.data as { neighborPost?: unknown; type?: unknown; reason?: unknown; url?: unknown } | null;
    if (e.origin !== NEIGHBOR || e.source !== tab || d?.neighborPost !== 1) return;
    if (d.type === "ready" && !sent) { sent = true; tab!.postMessage({ neighborPost: 1, type: "video", file, title: title.slice(0, 60), link }, NEIGHBOR); }
    else if (d.type === "received") onState({ state: "received" });
    else if (d.type === "refused") { onState({ state: d.reason === "too_large" ? "too_large" : "not_a_video" }); done(); }
    else if (d.type === "posted") { onState({ state: "posted", url: typeof d.url === "string" && d.url.startsWith(`${NEIGHBOR}/`) ? d.url : null }); done(); }
  }
  window.addEventListener("message", hear);
  onState({ state: "opening" });
  return done;
}
