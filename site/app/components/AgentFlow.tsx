const VIEWS = [
  {
    label: "Source",
    detail: "Find declarations, imports and existing uses before making an edit.",
  },
  {
    label: "Execution",
    detail: "Inspect a test while it runs, or ask a completed recording which code it executed.",
  },
  {
    label: "Interface",
    detail: "Read the rendered structure, layout and components, or compare the effects of a change.",
  },
] as const;

export default function AgentFlow() {
  return (
    <div className="overflow-hidden rounded-2xl border border-hairline bg-panel shadow-2xl shadow-black/20">
      <div className="border-b border-hairline px-6 py-5">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">
          follow the question
        </p>
        <p className="mt-3 text-xl font-semibold leading-7 tracking-tight text-ivory">
          Use the view your question needs.
        </p>
      </div>
      <ul className="divide-y divide-hairline">
        {VIEWS.map((view) => (
          <li key={view.label} className="px-6 py-4">
            <p className="text-sm font-semibold text-ivory">{view.label}</p>
            <p className="mt-1 text-sm leading-6 text-quiet">{view.detail}</p>
          </li>
        ))}
      </ul>
      <a
        href="/docs"
        className="block border-t border-hairline bg-deep/50 px-6 py-4 text-sm text-orange transition-colors hover:text-ivory"
      >
        Find a guide for your question →
      </a>
    </div>
  );
}
