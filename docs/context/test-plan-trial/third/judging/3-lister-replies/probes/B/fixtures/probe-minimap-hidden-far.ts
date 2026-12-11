// Probe fixture for lists.txt (B). Copy to examples/react/src/generic-tests/components/ in a work copy of ../xyflow.

export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
      { id: 'hidden', data: { label: 'hidden' }, position: { x: 5000, y: 5000 }, hidden: true },
    ],
    edges: [],
  },
  minimapProps: {},
} satisfies FlowConfig;
