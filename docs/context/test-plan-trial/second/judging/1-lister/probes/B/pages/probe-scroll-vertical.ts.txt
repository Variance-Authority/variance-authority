// Probe page for E-B-12, E-B-13.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-scroll-vertical.ts
// URL: /tests/generic/pane/probe-scroll-vertical
import { PanOnScrollMode } from '@xyflow/react';

export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    panOnScroll: true,
    panOnScrollMode: PanOnScrollMode.Vertical,
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
    ],
    edges: [{ id: 'first-edge', source: 'a', target: 'b' }],
  },
} satisfies FlowConfig;
