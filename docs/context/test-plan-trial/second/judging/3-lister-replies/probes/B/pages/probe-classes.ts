// Probe page for E-B-15, E-B-16, E-B-28.
// Copy to (work copy): examples/react/src/generic-tests/pane/probe-classes.ts
// URL: /tests/generic/pane/probe-classes
export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: 'nopan-node', className: 'nopan', draggable: false, data: { label: 'nopan' }, position: { x: 100, y: 100 } },
      { id: 'nowheel-node', className: 'nowheel', data: { label: 'nowheel' }, position: { x: 100, y: 300 } },
      { id: 'plain', data: { label: 'plain' }, position: { x: 400, y: 200 } },
    ],
    edges: [{ id: 'first-edge', source: 'nopan-node', target: 'plain' }],
  },
} satisfies FlowConfig;
