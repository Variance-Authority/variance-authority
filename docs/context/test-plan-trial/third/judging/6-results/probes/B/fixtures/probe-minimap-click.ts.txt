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
    onClick: (_event: unknown, position: { x: number; y: number }) => {
      (window as any).__probeClick = position;
    },
    onNodeClick: (_event: unknown, node: { id: string }) => {
      (window as any).__probeNodeClick = node.id;
    },
  },
} satisfies FlowConfig;
