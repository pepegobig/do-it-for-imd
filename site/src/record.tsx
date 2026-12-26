// The Record button's side of the player: Start and Stop, and then the panel with the video (recorder.ts does the work).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Game } from "../shared/catalog.ts";
import { gameFrame } from "./earn.tsx";
import { canRecord, type Clip, clock, fileName, gameLink, type Handoff, NEIGHBOR, postToNeighbor, shortName, startRecording, touchOnly } from "./recorder.ts";

/** The last recording, with the game and the page where it started. It is only in this tab, until the next one or until the player leaves. */
interface Kept extends Clip { src: string; name: string; link: string }
export interface Recording { ms: number | null; clip: Kept | null; problem: string; handoff: Handoff | null; start: (game: Game) => void; stop: () => void; post: () => void }

/** `begin` runs when a recording really starts, and `show` when there is something to see: a video, or a reason why there is none. */
export function useRecording(begin: () => void, show: () => void): Recording {
  const [ms, setMs] = useState<number | null>(null), [clip, setClip] = useState<Kept | null>(null), [problem, setProblem] = useState(""), [handoff, setHandoff] = useState<Handoff | null>(null);
  const running = useRef<{ stop: () => void } | null>(null), asking = useRef(false), here = useRef(true), forget = useRef<() => void>(() => {});
  const calls = useRef({ begin, show });
  calls.current = { begin, show };
  const stop = useCallback(() => { running.current?.stop(); }, []);
  useEffect(() => { here.current = true; return () => { here.current = false; running.current?.stop(); }; }, []);
  useEffect(() => { const src = clip?.src; return () => { if (src) URL.revokeObjectURL(src); }; }, [clip]);

  async function start(game: Game) {
    const frame = document.querySelector(".stage .frame");
    if (!frame || asking.current || running.current) return;
    asking.current = true;
    const name = shortName(game.name, game.kind === "made"), link = gameLink(), over = () => { running.current = null; setMs(null); };
    const run = await startRecording(frame, {
      onTick: setMs,
      onDone: (c) => { over(); if (!here.current) return; forget.current(); setHandoff(null); setProblem(""); setClip({ ...c, name, link, src: URL.createObjectURL(c.blob) }); calls.current.show(); },
      onFail: (why) => { over(); if (here.current) { setProblem(why); calls.current.show(); } },
    });
    asking.current = false;
    if (!run) return;
    running.current = run;
    if (!here.current) return run.stop();
    setProblem(""); setMs(0); calls.current.begin(); gameFrame()?.focus();
  }
  function post() {
    if (!clip) return;
    forget.current(); // a second try starts from the beginning
    forget.current = postToNeighbor({ file: clip.blob, title: `${clip.name} gameplay`, link: clip.link, onState: setHandoff });
  }
  return { ms, clip, problem, handoff, start: (g) => void start(g), stop, post };
}

const SAYS: Record<Exclude<Handoff["state"], "posted">, string> = {
  opening: "Neighbor opens in a new tab and takes your video.",
  silent: "Neighbor does not answer. Try again, or download the video.",
  blocked: "Allow pop-ups for this site, then try again.",
  received: "Finish your post in the Neighbor tab.",
  too_large: "This video is too large for Neighbor. Record a shorter one.",
  not_a_video: "Neighbor could not read this video. Download it and upload it there.",
};

export function RecordPanel({ rec, game, close }: { rec: Recording; game: Game; close: () => void }) {
  const { clip, problem, handoff } = rec, able = canRecord();
  return (
    <aside className="details record" aria-label="Record">
      <div className="panel-head"><h2>{able && clip ? "Your video" : "Record"}</h2><button type="button" className="ghost" onClick={close}>Close</button></div>
      {!able ? <>
        <p>{touchOnly() ? "Use your phone's screen recorder while you play, then upload the video on Neighbor." : "Recording works in Chrome or Edge on a computer."}</p>
        <a className="button" href={`${NEIGHBOR}/`} target="_blank" rel="noopener">Open Neighbor</a>
      </> : <>
        {problem && <p className="error" role="alert">{problem}</p>}
        {clip && <>
          <video src={clip.src} controls playsInline aria-label={`${clip.name} gameplay`} />
          <p>{clip.name} gameplay, {clock(clip.ms)}{!clip.sound && ". It has no sound: next time, leave the tab's audio on when the browser asks."}</p>
          {handoff?.state === "posted" ? <p role="status"><b>Posted.</b> {handoff.url && <a href={handoff.url} target="_blank" rel="noopener">Watch it</a>}</p>
            : <p className="soft" role="status">{handoff ? SAYS[handoff.state] : "It goes to your own Neighbor profile, for 1 credit. You can change the title there."}</p>}
        </>}
        <div className="acts">
          {clip && handoff?.state !== "posted" && <button type="button" className="button" onClick={rec.post}>Post to Neighbor</button>}
          {clip && <a className="button dark" href={clip.src} download={fileName(clip.name, clip.blob.type)}>Download</a>}
          <button type="button" className={clip ? "button plain" : "button"} onClick={() => rec.start(game)}>{clip ? "Record again" : "Try again"}</button>
        </div>
      </>}
    </aside>
  );
}
