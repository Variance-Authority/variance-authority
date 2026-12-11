// Probe fixture for lists.txt (B). Copy to examples/react/src/generic-tests/components/ in a work copy of ../xyflow.

export default {
  flowProps: {
    defaultViewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      { id: 'a', data: { label: 'a' }, position: { x: 100, y: 100 } },
      { id: 'b', data: { label: 'b' }, position: { x: 400, y: 300 } },
      {
        id: 'zero',
        data: { label: '' },
        position: { x: 250, y: 200 },
        style: { width: 0, height: 0, padding: 0, border: 'none', minWidth: 0, minHeight: 0, overflow: 'hidden' },
      },
    ],
    edges: [],
  },
  minimapProps: {},
} satisfies FlowConfig;
