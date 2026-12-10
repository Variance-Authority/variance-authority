// Probe page for E-B-11, E-B-13.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-scroll-horizontal.ts
// URL: /tests/generic/pane/probe-scroll-horizontal
import { PanOnScrollMode } from '@xyflow/react';

export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    panOnScroll: true,
    panOnScrollMode: PanOnScrollMode.Horizontal,
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
    ],
    edges: [{ id: 'first-edge', source: 'a', target: 'b' }],
  },
} satisfies FlowConfig;
