// Probe page for E-B-30.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-controlled-viewport.ts
// URL: /tests/generic/pane/probe-controlled-viewport
// A controlled viewport that never changes; onViewportChange logs what the pan/zoom instance reports.
export default {
  flowProps: {
    viewport: { x: 100, y: 50, zoom: 1 },
    onViewportChange: (viewport) => console.log('probe-viewport', JSON.stringify(viewport)),
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
    ],
    edges: [{ id: 'first-edge', source: 'a', target: 'b' }],
  },
} satisfies FlowConfig;
