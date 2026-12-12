const QUESTIONS = [
  {
    question: "What makes this worth investigating?",
    answer: "Start with a report or inspect mainline records retained in a share for retries and changes in recorded suite time.",
    href: "/docs/view#what-each-tab-shows",
    route: "Find the uncertainty that matters",
    action: "Inspect run history",
  },
  {
    question: "What should change and what should stay the same?",
    answer: "People set the outcome. Authored tests check behavior; a visual claim names a component or shape and can declare a limit on affected subjects.",
    href: "/docs#state-the-intended-outcome",
    route: "State the intended outcome",
    action: "State the outcome",
  },
  {
    question: "Where does the work belong?",
    answer: "Find the implementation and check overlap against a mainline ref. A signed-in gh can include open pull requests; an execution record can focus the next run.",
    href: "/docs#intervene-and-observe",
    route: "Intervene and observe",
    action: "Find and test the change",
  },
  {
    question: "What happened and what remains uncertain?",
    answer: "Compare passing and failing test paths or inspect a stalled test. Read the observations and their limits before deciding what to do.",
    href: "/docs/path-test-failure",
    route: "Account for the effects",
    action: "Investigate a run",
  },
  {
    question: "What should the owner do?",
    answer: "Review the evidence, then choose whether to accept, revise, seek more evidence, or stop. Record the decision and reason.",
    href: "/docs/path-code-review",
    route: "Decide what to do",
    action: "Review a pull request",
  },
  {
    question: "What can help the next decision?",
    answer: "Publish a mainline record for another checkout and keep the conditions needed to judge whether evidence applies.",
    href: "/docs/record-lifecycle",
    route: "Carry the learning forward",
    action: "Publish an execution record",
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
              {item.question}
            </p>
            <h3 className="mt-3 text-xl font-semibold tracking-tight text-ivory">{item.route}</h3>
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
