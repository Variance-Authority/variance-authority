"use client";

import change from "../../../examples/checkout-case/artifacts/change.txt?raw";
import coordination from "../../../examples/checkout-case/artifacts/coordination.txt?raw";
import execution from "../../../examples/checkout-case/artifacts/execution.txt?raw";
import orientation from "../../../examples/checkout-case/artifacts/orientation.txt?raw";
import review from "../../../examples/visual-review-case/artifacts/report.txt?raw";
import { useState } from "react";
import SectionHead from "./SectionHead";
import { GITHUB } from "../links";

/** The visual-review example commits the answer without the command that printed it. */
const reviewAnswer = `$ variance ask describe --subject pricing-plans\n${review}`;

type Pillar = {
  key: string;
  label: string;
  question: string;
  without: string;
  answer: string;
  output: string;
  href: string;
};

const pillars: Pillar[] = [
  {
    key: "orientation",
    label: "Orientation",
    question: "Which code sits on the pricing policy and handles coupons?",
    without:
      "grep “coupon”, get the tests too, then trace imports by hand to see which hits reach the policy.",
    answer:
      "The files in every set at once — reaching the policy through imports, naming coupons, not a test — nearest first, each with its import chain and the lines that put it there.",
    output: orientation,
    href: "/agents/questions",
  },
  {
    key: "change",
    label: "Change",
    question: "Which tests does my edit reach?",
    without:
      "Run the whole suite, or guess from file names and hope nothing else imports it.",
    answer:
      "Every region the edit touched, and each test case the last run recorded running it.",
    output: change,
    href: "/docs/test-level-coverage",
  },
  {
    key: "execution",
    label: "Execution",
    question: "It passed yesterday. What did it do differently today?",
    without:
      "Add logging, re-run, read two stack traces side by side and reason backwards.",
    answer:
      "What each side ran that the other did not, read from recorded runs of the same test.",
    output: execution,
    href: "/docs/test-stories#compare-readings-of-one-test",
  },
  {
    key: "review",
    label: "Review",
    question: "You changed a pricing page. What drew each difference?",
    without:
      "A pixel diff that says something moved, and a reviewer who works out what drew it.",
    answer:
      "Each changed region named cause or collateral, with the component and source line that drew it.",
    output: reviewAnswer,
    href: "/docs/attribution",
  },
  {
    key: "coordination",
    label: "Coordination",
    question: "Is anyone else editing this right now?",
    without:
      "Find out at merge time, from a conflict, after both agents finished.",
    answer:
      "Every other worktree already changing the lines you plan to edit, by file and by line, asked before you edit.",
    output: coordination,
    href: "/docs/cli-reference#ask-the-agent-answers-without-an-agent-protocol",
  },
];

/**
 * Five questions an agent asks about a small shop and a pricing page, each
 * answered by the command it would run. The terminals are not written for the
 * page: each is the committed output of an example's generator. One question
 * shows at a time: its tab, the usual workaround, and the terminal.
 */
export default function RealTerminals() {
  const [active, setActive] = useState(0);
  const pillar = pillars[active];
  const [command, ...rest] = pillar.output.split("\n");
  const move = (to: number) => {
    const next = (to + pillars.length) % pillars.length;
    setActive(next);
    document.getElementById(`tab-${pillars[next].key}`)?.focus();
  };

  return (
    <section
      id="proof"
      className="scroll-mt-24 border-t border-hairline py-20"
    >
      <SectionHead
        n="00"
        label="real output"
        title="Ask the question. Get an answer, not a guess."
      >
        Each checkout terminal below is the command's own output against a small
        shop example, with machine paths printed relative to the shop. The
        review terminal is the visual-review example's answer about a pricing
        page.
      </SectionHead>

      <div className="mt-12">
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
      </div>

      <p className="mt-6 max-w-3xl font-mono text-xs leading-6 text-quiet">
        Regenerate the checkout terminals after{" "}
        <code className="text-ivory">yarn install &amp;&amp; yarn build</code>:{" "}
        <code className="text-ivory">
          yarn workspace @variance-authority/example-checkout-case generate
        </code>{" "}
        ·{" "}
        <a
          href={`${GITHUB}/tree/main/examples/checkout-case`}
          className="text-orange transition-colors hover:text-ivory"
        >
          read the example →
        </a>
      </p>
    </section>
  );
}
