// Probe fixture for lists.txt (B). Copy to examples/react/src/generic-tests/components/ in a work copy of ../xyflow.

export default {
  flowProps: {
    defaultViewport: { x: -1000, y: -1000, zoom: 1 },
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 }, hidden: true },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 }, hidden: true },
    ],
    edges: [],
  },
  minimapProps: {},
} satisfies FlowConfig;
