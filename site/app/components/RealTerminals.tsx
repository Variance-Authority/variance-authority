import change from "../../../examples/checkout-case/artifacts/change.txt?raw";
import coordination from "../../../examples/checkout-case/artifacts/coordination.txt?raw";
import execution from "../../../examples/checkout-case/artifacts/execution.txt?raw";
import orientation from "../../../examples/checkout-case/artifacts/orientation.txt?raw";
import review from "../../../examples/visual-review-case/artifacts/report.txt?raw";
import SectionHead from "./SectionHead";
import TerminalTabs, { type Pillar } from "./TerminalTabs";
import { GITHUB } from "../links";

/** The answer's headline and its components: the part a reviewer reads first. */
const reviewHead = `$ variance ask describe --subject pricing-plans\n${review.split("\n\n").slice(0, 2).join("\n\n")}\n`;

const pillars: Pillar[] = [
  {
    key: "orientation",
    label: "Orientation",
    question: "Where does discount logic live?",
    without:
      "grep “discount”, open every hit, and settle on the file that looks most likely.",
    answer:
      "The exported name, where it is declared and what its doc comment says, and the recorded test that names the same word.",
    output: orientation,
    href: "/docs/orientation",
  },
  {
    key: "change",
    label: "Change",
    question: "Which tests does my edit reach?",
    without:
      "Run the whole suite, or guess from file names and hope nothing else imports it.",
    answer:
      "Every region the edit touched, and each test case the last run recorded entering it.",
    output: change,
    href: "/docs/test-an-edit",
  },
  {
    key: "execution",
    label: "Execution",
    question: "It passed yesterday. What did it do differently today?",
    without:
      "Add logging, re-run, read two stack traces side by side and reason backwards.",
    answer:
      "The branches the passing runs took and the failing runs did not, read from recorded runs of the same test.",
    output: execution,
    href: "/docs/understand-execution",
  },
  {
    key: "review",
    label: "Review",
    question: "One component changed. What did the screen do?",
    without:
      "A pixel diff that says something moved, and a reviewer who works out what drew it.",
    answer:
      "Each changed region named as a cause or collateral, down to the component and source line that drew it.",
    output: reviewHead,
    href: "/docs/attribution",
  },
  {
    key: "coordination",
    label: "Coordination",
    question: "Is anyone else editing this right now?",
    without:
      "Find out at merge time, from a conflict, after both agents finished.",
    answer:
      "Every other worktree and open pull request whose change meets yours, by file and by line.",
    output: coordination,
    href: "/docs/agent-workspace-api",
  },
];

/**
 * Five questions an agent asks about one small shop, each answered by the
 * command it would run. The terminals are not written for the page: each is
 * the committed output of the example's generator.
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
        title="Ask the question. Get the answer the code already holds."
      >
        A coding agent edits in seconds, then spends minutes guessing what the
        edit touched. Variance answers from what the source declares and what
        the tests executed. Every terminal below is unedited output of the
        command shown, run against a small checkout example.
      </SectionHead>

      <div className="mt-12">
        <TerminalTabs pillars={pillars} />
      </div>

      <p className="mt-6 max-w-3xl font-mono text-xs leading-6 text-quiet">
        Regenerate every terminal yourself:{" "}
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
