"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CORNERS, type Kind } from "./drafts";
import { BLANK, createLab, onItsWay, type Frame, type Lab } from "./lab";
import "./saved-lab.css";
import { CodeInside, GraphInside, PhasesInside, Timeline } from "./views";

const INSIDE = { code: CodeInside, graph: GraphInside, phases: PhasesInside };
const PLACES = [
  { name: "in a test", latency: 0 },
  { name: "on my machine", latency: 40 },
  { name: "in production", latency: 900 },
];
const SLOWEST = 5000;

function whatHappened({ closed, busy, text, server, phase, wrong }: Frame): string {
  if (closed) {
    const kept = server === "" ? "is empty" : `says “${server}”`;
    return `You closed the tab, and the corner said “${CORNERS[phase]}”. When you come back, the form ${kept}.`;
  }
  if (wrong) return `The corner says “${CORNERS[phase]}”, and the server has “${server}”.`;
  if (busy) return "";
  return text === "" ? "Let the page type for you, or type something yourself." : "The server has everything you typed.";
}

interface SavedLabProps {
  readonly kind: Kind;
  /** How far away the server is when the page opens, in milliseconds. */
  readonly latency: number;
}

/** The form of the post, running in the page against a server that is as far away as you like. */
export default function SavedLab({ kind, latency: startLatency }: SavedLabProps) {
  const id = useId();
  const [frame, setFrame] = useState(BLANK);
  const [repaired, setRepaired] = useState(false);
  const [latency, setLatency] = useState(startLatency);
  const away = useRef(startLatency);
  const lab = useRef<Lab | null>(null);

  const restart = useCallback(() => {
    lab.current?.stop();
    lab.current = createLab({ kind, repaired, latency: () => away.current, show: setFrame });
    setFrame(BLANK);
  }, [kind, repaired]);

  useEffect(() => {
    restart();
    return () => lab.current?.stop();
  }, [restart]);

  useEffect(() => {
    if (!frame.busy) return;
    const next = requestAnimationFrame(() => lab.current?.tick());
    return () => cancelAnimationFrame(next);
  }, [frame]);

  const move = (to: number) => {
    away.current = to;
    setLatency(to);
  };
  const play = () => {
    restart();
    lab.current?.play();
  };
  const Inside = INSIDE[kind];
  const travelling = onItsWay(frame);

  return (
    <div className="saved-lab">
      <div className="saved-lab-controls">
        <div role="group" aria-label="Version">
          {[false, true].map((version) => (
            <button key={String(version)} type="button" aria-pressed={repaired === version} onClick={() => setRepaired(version)}>
              {version ? "repaired" : "as first written"}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Where it runs">
          {PLACES.map((place) => (
            <button key={place.name} type="button" aria-pressed={latency === place.latency} onClick={() => move(place.latency)}>
              {place.name}
            </button>
          ))}
        </div>
        <button type="button" className="saved-lab-play" onClick={play}>Type it for me</button>
        <label htmlFor={`${id}-latency`}>
          <span>the server answers after {latency} ms</span>
          <input
            id={`${id}-latency`} type="range" min={0} max={SLOWEST} step={20} value={latency}
            onChange={(event) => move(Number(event.target.value))}
          />
        </label>
      </div>

      <div className="saved-lab-stage">
        <div>
          <div className="saved-lab-form" data-wrong={frame.wrong || undefined}>
            <label htmlFor={`${id}-text`}>your letter</label>
            <output data-phase={frame.phase}>{CORNERS[frame.phase]}</output>
            <input
              id={`${id}-text`} type="text" autoComplete="off" value={frame.text} disabled={frame.closed}
              onChange={(event) => lab.current?.type(event.target.value)}
            />
          </div>
          <dl className="saved-lab-server">
            <dt>{frame.closed ? "never arrived" : "on its way"}</dt>
            <dd>{travelling.map(({ sent }) => `“${sent}”`).join(", ") || "nothing"}</dd>
            <dt>the server has</dt>
            <dd data-wrong={frame.wrong || undefined}>{frame.server === "" ? "nothing" : `“${frame.server}”`}</dd>
          </dl>
          <Timeline frame={frame} />
        </div>
        <div className="saved-lab-inside"><Inside frame={frame} repaired={repaired} /></div>
      </div>

      <div className="saved-lab-actions">
        <button type="button" onClick={() => (frame.closed ? restart() : lab.current?.close())} disabled={!frame.closed && frame.letters.length === 0}>
          {frame.closed ? "Start again" : "Close the tab"}
        </button>
        <p role="status">{whatHappened(frame)}</p>
      </div>
    </div>
  );
}
