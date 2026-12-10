// Probe for E-T-08 (project T, floating-ui).
// Copy into a work copy of the project at:
//   packages/react/test/unit/probe-E-T-08.test.tsx
// Run (from the work copy's root):
//   cd packages/react && ../../node_modules/.bin/vitest run --maxWorkers=4 probe-E-T-08.test.tsx
// Must pass on the unedited source and fail with E-T-08 applied to
// packages/react/src/hooks/useClick.ts.
// Behaviour: with ignoreMouse, keyboard input no longer opens or closes: the key handlers bail out, and the native click a key causes on a button is treated as mouse
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {useState} from 'react';
import {afterEach, expect, test} from 'vitest';

import {useClick, useFloating, useInteractions} from '../../src';
import type {UseClickProps} from '../../src/hooks/useClick';

afterEach(cleanup);

function App({
  referenceElement = 'button',
  onReason,
  ...props
}: UseClickProps & {
  referenceElement?: string;
  onReason?: (reason: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const {refs, context} = useFloating({
    open,
    onOpenChange(nextOpen, _event, reason) {
      onReason?.(reason);
      setOpen(nextOpen);
    },
  });
  const {getReferenceProps, getFloatingProps} = useInteractions([
    useClick(context, props),
  ]);
  const Tag = referenceElement as any;
  return (
    <>
      <Tag
        {...getReferenceProps({ref: refs.setReference})}
        data-testid="reference"
        tabIndex={0}
      />
      {open && (
        <div role="tooltip" {...getFloatingProps({ref: refs.setFloating})} />
      )}
    </>
  );
}

const ref = () => screen.getByTestId('reference');
const isOpen = () => screen.queryByRole('tooltip') !== null;

test('ignoreMouse: Enter on a div reference still opens', () => {
  render(<App referenceElement="div" ignoreMouse />);
  fireEvent.keyDown(ref(), {key: 'Enter'});
  expect(isOpen()).toBe(true);
});
