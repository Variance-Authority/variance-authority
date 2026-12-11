// Probe page for E-B-21.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-all-disabled.ts
// URL: /tests/generic/pane/probe-all-disabled
export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    panOnDrag: false,
    zoomOnScroll: false,
    panOnScroll: false,
    zoomOnDoubleClick: false,
    zoomOnPinch: false,
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
    ],
    edges: [{ id: 'first-edge', source: 'a', target: 'b' }],
  },
} satisfies FlowConfig;
