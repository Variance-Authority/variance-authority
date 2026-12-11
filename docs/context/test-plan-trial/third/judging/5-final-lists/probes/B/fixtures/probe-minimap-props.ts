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
    nodeColor: '#ff0000',
    nodeStrokeColor: '#00ff00',
    nodeClassName: 'probe-node-class',
    nodeBorderRadius: 2,
    bgColor: '#111111',
    maskColor: '#222222',
    maskStrokeColor: '#333333',
    maskStrokeWidth: 2,
    position: 'top-left',
    className: 'probe-minimap-class',
    ariaLabel: 'Probe minimap label',
  },
} satisfies FlowConfig;
