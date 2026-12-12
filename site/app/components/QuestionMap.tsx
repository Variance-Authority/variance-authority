const QUESTIONS = [
  {
    question: "What needs attention?",
    answer: "Review retained runs for tests that keep retrying and changes in recorded suite time between commits. Use the case or commit to start an investigation.",
    href: "/docs/view#what-each-tab-shows",
    route: "Choose what needs attention",
    action: "Inspect run history",
  },
  {
    question: "Where does this change belong?",
    answer: "Find the declaration and its importers, then check whether another worktree or open pull request touches the same lines.",
    href: "/docs/path-agent-orientation",
    route: "Scope the change with others",
    action: "Orient in the codebase",
  },
  {
    question: "Which tests should I run?",
    answer: "Use the recorded cases that entered the changed code to see what the suite already exercises and focus your next run.",
    href: "/docs/test-an-edit",
    route: "Make and check the change",
    action: "Focus the next run",
  },
  {
    question: "What happened when it ran?",
    answer: "Compare the paths a test took when it passed and when it failed, or inspect a stalled test while it is still running.",
    href: "/docs/path-test-failure",
    route: "Explain what happened",
    action: "Investigate a run",
  },
  {
    question: "What can we carry into the next change?",
    answer: "Review the diff beside what CI actually ran. A mainline record can guide the next checkout's test selection, and a retained series can reveal the next issue to investigate.",
    href: "/docs/path-code-review",
    route: "Review and carry the result forward",
    action: "Review a pull request",
  },
] as const;

export default function QuestionMap() {
  return (
    <section id="questions" className="scroll-mt-24 border-t border-hairline py-20">
      <p className="mb-4 font-mono text-xs uppercase tracking-[0.2em] text-orange">
        start with your work
      </p>
      <h2 className="text-3xl font-bold tracking-tight text-ivory sm:text-4xl">
        What are you working on?
      </h2>
      <p className="mt-5 max-w-2xl leading-7 text-quiet">
        Start at the decision you need to make. A finding can supply the file,
        test, or observation for the next question. {" "}
        <a
          href="/docs#follow-the-change-cycle"
          className="text-orange transition-colors hover:text-ivory"
        >
          Follow the change cycle →
        </a>
      </p>
      <div className="mt-10 grid gap-px overflow-hidden rounded-sm border border-hairline bg-hairline md:grid-cols-2">
        {QUESTIONS.map((item, index) => (
          <a
            key={item.question}
            href={item.href}
            className={`group flex flex-col bg-panel p-6 transition-colors hover:bg-deep sm:p-8 ${QUESTIONS.length % 2 === 1 && index === QUESTIONS.length - 1 ? "md:col-span-2" : ""}`}
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">
              {item.route}
            </p>
            <h3 className="mt-3 text-xl font-semibold tracking-tight text-ivory">{item.question}</h3>
            <p className="mt-3 mb-6 max-w-3xl text-sm leading-6 text-quiet">{item.answer}</p>
            <p className="mt-auto text-sm text-orange transition-colors group-hover:text-ivory">
              {item.action} →
            </p>
          </a>
        ))}
      </div>
    </section>
  );
}
