"use client";

import { useState } from "react";

export type Pillar = {
  key: string;
  label: string;
  question: string;
  without: string;
  answer: string;
  output: string;
  href: string;
};

/** One question at a time: its tab, the usual workaround, and the terminal. */
export default function TerminalTabs({ pillars }: { pillars: Pillar[] }) {
  const [active, setActive] = useState(0);
  const pillar = pillars[active];
  const [command, ...rest] = pillar.output.split("\n");
  const move = (to: number) => {
    const next = (to + pillars.length) % pillars.length;
    setActive(next);
    document.getElementById(`tab-${pillars[next].key}`)?.focus();
  };

  return (
    <div>
      <div
        role="tablist"
        aria-label="Questions"
        className="flex gap-1 overflow-x-auto border-b border-hairline"
      >
        {pillars.map((p, i) => (
          <button
            key={p.key}
            role="tab"
            id={`tab-${p.key}`}
            aria-selected={i === active}
            aria-controls={i === active ? `panel-${p.key}` : undefined}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") move(i + 1);
              if (event.key === "ArrowLeft") move(i - 1);
            }}
            className={`shrink-0 border-b-2 px-4 py-2.5 font-mono text-xs tracking-wider uppercase transition-colors ${
              i === active
                ? "border-orange text-ivory"
                : "border-transparent text-quiet hover:text-ivory"
            }`}
          >
            <span className="text-orange">{String(i + 1).padStart(2, "0")}</span>{" "}
            {p.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`panel-${pillar.key}`}
        aria-labelledby={`tab-${pillar.key}`}
        className="mt-8 grid gap-8 lg:grid-cols-[0.8fr_1.2fr] [&>*]:min-w-0"
      >
        <div>
          <h3 className="text-xl font-bold tracking-tight text-balance text-ivory sm:text-2xl">
            {pillar.question}
          </h3>
          <p className="mt-6 font-mono text-[10px] tracking-widest text-quiet uppercase">
            without
          </p>
          <p className="mt-2 text-sm leading-6 text-quiet line-through decoration-hairline">
            {pillar.without}
          </p>
          <p className="mt-6 font-mono text-[10px] tracking-widest text-orange uppercase">
            with variance
          </p>
          <p className="mt-2 text-sm leading-6 text-ivory">{pillar.answer}</p>
          <a
            href={pillar.href}
            className="mt-6 inline-block text-sm text-orange transition-colors hover:text-ivory"
          >
            How it works →
          </a>
        </div>
        <pre className="max-h-[28rem] overflow-auto rounded-sm border border-hairline bg-panel p-5 font-mono text-[11px] leading-5 text-quiet">
          <span className="text-orange">{command}</span>
          {"\n"}
          {rest.join("\n")}
        </pre>
      </div>
    </div>
  );
}
