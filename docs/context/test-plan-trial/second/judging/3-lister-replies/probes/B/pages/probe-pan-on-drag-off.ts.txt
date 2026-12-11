// Probe page for E-B-20.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-pan-on-drag-off.ts
// URL: /tests/generic/pane/probe-pan-on-drag-off
export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    panOnDrag: false,
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
    ],
    edges: [{ id: 'first-edge', source: 'a', target: 'b' }],
  },
} satisfies FlowConfig;
