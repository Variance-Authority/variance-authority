import change from "../../../examples/checkout-case/artifacts/change.txt?raw";
import coordination from "../../../examples/checkout-case/artifacts/coordination.txt?raw";
import execution from "../../../examples/checkout-case/artifacts/execution.txt?raw";
import orientation from "../../../examples/checkout-case/artifacts/orientation.txt?raw";
import review from "../../../examples/visual-review-case/artifacts/report.txt?raw";
import SectionHead from "./SectionHead";
import TerminalTabs, { type Pillar } from "./TerminalTabs";
import { GITHUB } from "../links";

/** The visual-review example commits the answer without the command that printed it. */
const reviewAnswer = `$ variance ask describe --subject pricing-plans\n${review}`;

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
    href: "/docs/agent-questions",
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
      "Every other worktree whose change meets yours, by file and by line.",
    output: coordination,
    href: "/reference/packages/cli",
  },
];

/**
 * Five questions an agent asks about a small shop and a pricing page, each
 * answered by the command it would run. The terminals are not written for the
 * page: each is the committed output of an example's generator.
 */
export default function RealTerminals() {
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
        <TerminalTabs pillars={pillars} />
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
