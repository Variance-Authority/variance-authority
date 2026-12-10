// Probe page for E-B-24.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-classes-pan-on-scroll.ts
// (needs probe-classes.ts next to it)
// URL: /tests/generic/pane/probe-classes-pan-on-scroll
import config from './probe-classes';

export default {
  ...config,
  flowProps: { ...config.flowProps, panOnScroll: true },
} satisfies FlowConfig;
