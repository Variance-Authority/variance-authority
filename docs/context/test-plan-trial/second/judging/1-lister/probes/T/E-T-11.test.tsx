// Probe for E-T-11 (project T, floating-ui).
// Copy into a work copy of the project at:
//   packages/react/test/unit/probe-E-T-11.test.tsx
// Run (from the work copy's root):
//   cd packages/react && ../../node_modules/.bin/vitest run --maxWorkers=4 probe-E-T-11.test.tsx
// Must pass on the unedited source and fail with E-T-11 applied to
// packages/react/src/hooks/useClick.ts.
// Behaviour: toggle={false} is ignored for keys: Enter and Space on a non-button reference close it when open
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

function space(el: HTMLElement) {
  fireEvent.keyDown(el, {key: ' '});
  fireEvent.keyUp(el, {key: ' '});
}

test('toggle={false}: a second Enter keeps it open', () => {
  render(<App referenceElement="div" toggle={false} />);
  fireEvent.keyDown(ref(), {key: 'Enter'});
  fireEvent.keyDown(ref(), {key: 'Enter'});
  expect(isOpen()).toBe(true);
});

test('toggle={false}: a second Space keeps it open', () => {
  render(<App referenceElement="div" toggle={false} />);
  space(ref());
  space(ref());
  expect(isOpen()).toBe(true);
});
