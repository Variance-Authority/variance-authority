const QUESTIONS = [
  {
    question: "Where is this implemented?",
    answer: "Search exported names inside the import neighbourhood of the file being edited, then inspect exact signatures and the places that already import them. Needs only the checkout.",
    href: "/agents/workspace-api",
    route: "Source index",
    action: "Find code in the workspace",
  },
  {
    question: "Which tests should I run for this edit?",
    answer: "Set one variable and the Vitest or Jest run you already call leaves out test files that never executed the changed code. Missing or stale evidence runs the test instead.",
    href: "/docs/test-an-edit",
    route: "Recorded tests",
    action: "Focus the next run",
  },
  {
    question: "Why is this test stuck?",
    answer: "Inspect application announcements and unfinished work while the suite runs. Hold the test at an inspection point and investigate with its page still open.",
    href: "/agents/interrogate",
    route: "Live watcher",
    action: "Inspect a running test",
  },
  {
    question: "Can I make this test smaller?",
    answer: "Compare what a test loads and executes with what it interacts with. Try one substitution, rerun the test, and check what it still exercises before keeping the edit.",
    href: "/docs/distill",
    route: "Recorded tests",
    action: "Find what a test can shed",
  },
  {
    question: "Does this test exercise what its name promises?",
    answer: "Set a test's name and recorded steps beside the code it ran, and find the branch its name promises that no test takes.",
    href: "/docs/own-fewer-tests#ask-whether-a-test-does-what-its-name-says",
    route: "Recorded tests",
    action: "Hold a test against its name",
  },
  {
    question: "What gives this UI its visual hierarchy?",
    answer: "Measure grouping, spacing, alignment and emphasis on the rendered page. Highlight the relationships, make an edit, and measure again.",
    href: "/docs/presentation",
    route: "Rendered page",
    action: "Inspect the rendered layout",
  },
  {
    question: "Did the change deliver what we intended?",
    answer: "Compare intentions declared before the edit with its observed effects: what landed, what was not delivered, and what changed outside the declared scope.",
    href: "/docs/reasoning",
    route: "Intent and review",
    action: "Follow intent through review",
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
        Start with the question costing you time. Each answer can supply the
        file, test or observation for the next one.{" "}
        <a
          href="/docs#follow-one-change-through"
          className="text-orange transition-colors hover:text-ivory"
        >
          See how investigations connect →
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
