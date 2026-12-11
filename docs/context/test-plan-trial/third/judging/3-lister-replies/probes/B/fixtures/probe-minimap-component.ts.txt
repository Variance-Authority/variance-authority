// Probe fixture for lists.txt (B). Copy to examples/react/src/generic-tests/components/ in a work copy of ../xyflow.
import { createElement } from 'react';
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
    nodeComponent: (props: { x: number; y: number }) =>
      createElement('circle', { className: 'probe-custom-node', cx: props.x, cy: props.y, r: 10 }),
  },
} satisfies FlowConfig;
