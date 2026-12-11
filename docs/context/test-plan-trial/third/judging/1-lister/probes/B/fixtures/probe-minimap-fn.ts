// Probe fixture for lists.txt (B). Copy to examples/react/src/generic-tests/components/ in a work copy of ../xyflow.

export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
    ],
    edges: [],
  },
  minimapProps: {
    nodeColor: (node) => (node.id === 'a' ? '#ff0000' : '#0000ff'),
    nodeStrokeColor: (node) => (node.id === 'a' ? '#00ff00' : '#0000ff'),
    nodeClassName: (node) => `probe-fn-${node.id}`,
  },
} satisfies FlowConfig;
