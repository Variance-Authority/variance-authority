// Probe page for E-B-18, E-B-29.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-pinch-off.ts
// URL: /tests/generic/pane/probe-pinch-off
export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    zoomOnPinch: false,
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
    ],
    edges: [{ id: 'first-edge', source: 'a', target: 'b' }],
  },
} satisfies FlowConfig;
