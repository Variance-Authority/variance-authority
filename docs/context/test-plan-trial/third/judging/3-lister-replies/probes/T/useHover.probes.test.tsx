// Small tests for the T (floating-ui/floating-ui, packages/react) edits listed in lists.txt.
// Place at packages/react/test/unit/useHover.probes.test.tsx in a copy of ../floating and run one probe with
//   cd packages/react && ../../node_modules/.bin/vitest run --maxWorkers=4 useHover.probes.test.tsx -t "^<ID> "
// Each test must pass on the unedited source and fail with its edit in.
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {useState} from 'react';
import {afterEach, expect, test, vi} from 'vitest';

import {
  FloatingNode,
  FloatingTree,
  useClick,
  useFloating,
  useFloatingNodeId,
  useFloatingRootContext,
  useHover,
  useInteractions,
} from '../../src';
import type {HandleClose, UseHoverProps} from '../../src/hooks/useHover';

vi.useFakeTimers();

const SAFE_POLYGON_ATTRIBUTE = 'data-floating-ui-safe-polygon';

afterEach(() => {
  cleanup();
  document.body.style.pointerEvents = '';
  document.body.removeAttribute(SAFE_POLYGON_ATTRIBUTE);
});

function App({
  showReference = true,
  withClick = false,
  onReason,
  ...props
}: UseHoverProps & {
  showReference?: boolean;
  withClick?: boolean;
  onReason?: (open: boolean, reason: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const {refs, context} = useFloating({
    open,
    onOpenChange(nextOpen, _event, reason) {
      onReason?.(nextOpen, reason);
      setOpen(nextOpen);
    },
  });
  const hover = useHover(context, props);
  const click = useClick(context, {enabled: withClick});
  const {getReferenceProps, getFloatingProps} = useInteractions([hover, click]);

  return (
    <>
      {showReference && (
        <button {...getReferenceProps({ref: refs.setReference})} />
      )}
      <span
        data-testid="external-close"
        onClick={() => context.onOpenChange(false)}
      />
      {open && (
        <div role="tooltip" {...getFloatingProps({ref: refs.setFloating})} />
      )}
    </>
  );
}

const button = () => screen.getByRole('button');
const tooltip = () => screen.queryByRole('tooltip');

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

// A handleClose that only closes on a document mousemove (not on the
// immediate call made by the scroll-leave handler).
function closingHandleClose(): HandleClose {
  return (ctx) => (event) => {
    if (event.type === 'mousemove') ctx.onClose();
  };
}

function inertHandleClose(blockPointerEvents = false): HandleClose {
  const fn: HandleClose = () => () => {};
  if (blockPointerEvents) fn.__options = {blockPointerEvents: true};
  return fn;
}

function mouseMoveWithMovement(x: number, y: number) {
  const el = button();
  const original = el.dispatchEvent;
  const spy = vi.spyOn(el, 'dispatchEvent').mockImplementation((event) => {
    Object.defineProperty(event, 'movementX', {value: x});
    Object.defineProperty(event, 'movementY', {value: y});
    return original.call(el, event);
  });
  fireEvent.mouseMove(el);
  spy.mockRestore();
}

test('KT known break: opens on mouseenter', async () => {
  render(<App />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T01 touch input makes the delay 0', async () => {
  render(<App delay={1000} />);
  fireEvent.pointerDown(button(), {pointerType: 'touch'});
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T02 delay given as a function is used', async () => {
  render(<App delay={() => 1000} />);
  fireEvent.mouseEnter(button());
  await advance(999);
  expect(tooltip()).not.toBeInTheDocument();
  await advance(1);
  expect(tooltip()).toBeInTheDocument();
});

test('T03 a delay function returning a number is used', async () => {
  render(<App delay={() => 1000} />);
  fireEvent.mouseEnter(button());
  await advance(999);
  expect(tooltip()).not.toBeInTheDocument();
  await advance(1);
  expect(tooltip()).toBeInTheDocument();
});

test('T04 restMs given as a function is used', async () => {
  render(<App restMs={() => 100} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).not.toBeInTheDocument();
});

test('T05 mouseOnly ignores touch on mouseenter', async () => {
  render(<App mouseOnly />);
  fireEvent.pointerDown(button(), {pointerType: 'touch'});
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).not.toBeInTheDocument();
});

test('T06 mouseOnly still opens for mouse input', async () => {
  render(<App mouseOnly />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T07 touch: leaving the reference into the floating element keeps it open', async () => {
  render(<App />);
  fireEvent.pointerDown(button(), {pointerType: 'touch'});
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent(
    button(),
    new MouseEvent('mouseleave', {relatedTarget: screen.getByRole('tooltip')}),
  );
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T08 entering the floating element cancels a pending close', async () => {
  render(<App delay={{close: 500}} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  fireEvent.mouseEnter(screen.getByRole('tooltip'));
  await advance(600);
  expect(tooltip()).toBeInTheDocument();
});

test('T09 leaving the floating element closes it after the close delay', async () => {
  render(<App delay={{close: 500}} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  fireEvent.mouseEnter(screen.getByRole('tooltip'));
  fireEvent.mouseLeave(screen.getByRole('tooltip'));
  await advance(500);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T10 enabled: false turns hover off', async () => {
  render(<App enabled={false} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).not.toBeInTheDocument();
});

test('T11 move: false does not open on mousemove', async () => {
  render(<App move={false} />);
  fireEvent.mouseMove(button());
  await act(async () => {});
  expect(tooltip()).not.toBeInTheDocument();
});

test('T12 re-entering the reference during a close delay keeps it open', async () => {
  render(<App delay={{close: 500}} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  fireEvent.mouseEnter(button());
  await advance(600);
  expect(tooltip()).toBeInTheDocument();
});

test('T13 leaving the reference cancels a pending restMs timer', async () => {
  render(<App restMs={100} delay={{close: 1000}} />);
  fireEvent.mouseEnter(button());
  fireEvent.mouseMove(button());
  fireEvent.mouseLeave(button());
  await advance(100);
  expect(tooltip()).not.toBeInTheDocument();
});

test("T14 the open reason is 'hover'", async () => {
  const reasons: Array<[boolean, string | undefined]> = [];
  render(<App onReason={(open, reason) => reasons.push([open, reason])} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(reasons[0]).toEqual([true, 'hover']);
});

test("T15 the open and close reasons are 'hover'", async () => {
  const reasons: Array<[boolean, string | undefined]> = [];
  render(<App onReason={(open, reason) => reasons.push([open, reason])} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  await act(async () => {});
  expect(reasons).toEqual([
    [true, 'hover'],
    [false, 'hover'],
  ]);
});

test("T16 a handleClose close reports 'safe-polygon'", async () => {
  const reasons: Array<[boolean, string | undefined]> = [];
  render(
    <App
      handleClose={closingHandleClose()}
      onReason={(open, reason) => reasons.push([open, reason])}
    />,
  );
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  fireEvent.mouseMove(document);
  await act(async () => {});
  expect(reasons.at(-1)).toEqual([false, 'safe-polygon']);
});

test('T17 the handleClose onClose callback closes the floating element', async () => {
  render(<App handleClose={closingHandleClose()} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  fireEvent.mouseMove(document);
  await act(async () => {});
  expect(tooltip()).not.toBeInTheDocument();
});

test('T18 a handleClose close goes through the close delay', async () => {
  render(<App handleClose={closingHandleClose()} delay={{close: 500}} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  fireEvent.mouseMove(document);
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
  await advance(500);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T19 with handleClose, the pointer leaving the document closes it', async () => {
  render(<App handleClose={inertHandleClose()} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(document.documentElement);
  await act(async () => {});
  expect(tooltip()).not.toBeInTheDocument();
});

test('T20 with handleClose, leaving while closed clears the pending open', async () => {
  render(<App handleClose={inertHandleClose()} delay={{open: 500}} />);
  fireEvent.mouseEnter(button());
  fireEvent.mouseLeave(button());
  await advance(500);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T21 with handleClose, leaving the reference hands closing to the handler', async () => {
  render(<App handleClose={inertHandleClose()} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T22 the handleClose path is used on mouseleave', async () => {
  render(<App handleClose={inertHandleClose()} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T23 the scroll-leave handler does nothing when opened by click', async () => {
  const handleClose = vi.fn(() => () => {}) as unknown as HandleClose;
  render(<App withClick handleClose={handleClose} />);
  fireEvent.click(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
  fireEvent.mouseLeave(button());
  await act(async () => {});
  expect(handleClose).not.toHaveBeenCalled();
});

function RootContextApp({handleClose}: {handleClose: HandleClose}) {
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState<HTMLButtonElement | null>(null);
  const [floating, setFloating] = useState<HTMLDivElement | null>(null);
  const context = useFloatingRootContext({
    open,
    onOpenChange: setOpen,
    elements: {reference, floating},
  });
  const {getReferenceProps, getFloatingProps} = useInteractions([
    useHover(context, {handleClose}),
  ]);
  return (
    <>
      <button ref={setReference} {...getReferenceProps()} />
      {open && <div role="tooltip" ref={setFloating} {...getFloatingProps()} />}
    </>
  );
}

test('T24 the scroll-leave handler does nothing without a floating context', async () => {
  const handleClose = vi.fn(() => () => {}) as unknown as HandleClose;
  render(<RootContextApp handleClose={handleClose} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
  fireEvent.mouseLeave(button());
  await act(async () => {});
  expect(handleClose).not.toHaveBeenCalled();
});

test('T25 a floating element opened by click ignores hover leave', async () => {
  render(<App withClick />);
  fireEvent.click(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T26 being closed from outside cancels a pending open delay', async () => {
  render(<App delay={{open: 500}} />);
  fireEvent.mouseEnter(button());
  fireEvent.click(screen.getByTestId('external-close'));
  await advance(500);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T27 the openchange listener clears pending timers on close', async () => {
  render(<App delay={{open: 500}} />);
  fireEvent.mouseEnter(button());
  fireEvent.click(screen.getByTestId('external-close'));
  await advance(500);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T28 blocked pointer events are restored when the blocking effect cleans up', async () => {
  render(<App handleClose={inertHandleClose(true)} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(button().style.pointerEvents).toBe('auto');
  fireEvent.click(screen.getByTestId('external-close'));
  await act(async () => {});
  expect(tooltip()).not.toBeInTheDocument();
  expect(button().style.pointerEvents).toBe('');
});

function ParentWithChild() {
  const nodeId = useFloatingNodeId();
  const {refs} = useFloating({nodeId, open: true});
  return (
    <FloatingNode id={nodeId}>
      <div
        data-testid="parent-floating"
        ref={refs.setFloating}
        style={{pointerEvents: 'none'}}
      >
        <Child />
      </div>
    </FloatingNode>
  );
}

function Child() {
  const nodeId = useFloatingNodeId();
  const [open, setOpen] = useState(false);
  const {refs, context} = useFloating({nodeId, open, onOpenChange: setOpen});
  const {getReferenceProps, getFloatingProps} = useInteractions([
    useHover(context, {handleClose: inertHandleClose(true)}),
  ]);
  return (
    <FloatingNode id={nodeId}>
      <button {...getReferenceProps({ref: refs.setReference})} />
      {open && (
        <div role="tooltip" {...getFloatingProps({ref: refs.setFloating})} />
      )}
    </FloatingNode>
  );
}

test("T29 a parent floating element's pointer events are reset when a child blocks", async () => {
  render(
    <FloatingTree>
      <ParentWithChild />
    </FloatingTree>,
  );
  await act(async () => {});
  expect(screen.getByTestId('parent-floating').style.pointerEvents).toBe('none');
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
  expect(screen.getByTestId('parent-floating').style.pointerEvents).toBe('');
});

test('T30 blockPointerEvents blocks pointer events on the body while hover-open', async () => {
  render(<App handleClose={inertHandleClose(true)} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(document.body.style.pointerEvents).toBe('none');
});

test('T31 the pointer-events marker is cleared when the floating element closes', async () => {
  render(<App handleClose={inertHandleClose(true)} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(document.body.hasAttribute(SAFE_POLYGON_ATTRIBUTE)).toBe(true);
  fireEvent.click(screen.getByTestId('external-close'));
  await act(async () => {});
  expect(document.body.hasAttribute(SAFE_POLYGON_ATTRIBUTE)).toBe(false);
});

test('T32 only the first mousemove on the reference acts as an enter', async () => {
  render(<App delay={{open: 500}} />);
  fireEvent.mouseMove(button());
  await advance(400);
  fireEvent.mouseMove(button());
  await advance(100);
  expect(tooltip()).toBeInTheDocument();
});

test('T33 pointerenter records the pointer type', async () => {
  render(<App delay={1000} />);
  fireEvent.pointerEnter(button(), {pointerType: 'touch'});
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(tooltip()).toBeInTheDocument();
});

test('T40 unmounting removes the handleClose mousemove handler (most of the unmount cleanup)', async () => {
  const handler = vi.fn();
  const handleClose: HandleClose = () => handler;
  const {unmount} = render(<App handleClose={handleClose} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  unmount();
  handler.mockClear();
  fireEvent.mouseMove(document);
  expect(handler).not.toHaveBeenCalled();
});

test('T34 unmounting removes the handleClose mousemove handler', async () => {
  const handler = vi.fn();
  const handleClose: HandleClose = () => handler;
  const {unmount} = render(<App handleClose={handleClose} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  fireEvent.mouseLeave(button());
  unmount();
  handler.mockClear();
  fireEvent.mouseMove(document);
  expect(handler).not.toHaveBeenCalled();
});

test('T35 a reference change clears a pending restMs timer', async () => {
  const {rerender} = render(<App restMs={100} />);
  fireEvent.mouseEnter(button());
  fireEvent.mouseMove(button());
  rerender(<App restMs={100} showReference={false} />);
  await advance(100);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T36 unmounting clears the pointer-events marker', async () => {
  const {unmount} = render(<App handleClose={inertHandleClose(true)} />);
  fireEvent.mouseEnter(button());
  await act(async () => {});
  expect(document.body.hasAttribute(SAFE_POLYGON_ATTRIBUTE)).toBe(true);
  unmount();
  expect(document.body.hasAttribute(SAFE_POLYGON_ATTRIBUTE)).toBe(false);
});

test('T37 a movement of squared length 2 resets the restMs timer', async () => {
  render(<App restMs={100} />);
  mouseMoveWithMovement(1, 1);
  await advance(99);
  mouseMoveWithMovement(1, 1);
  await advance(1);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T38 a number delay applies to closing too', async () => {
  render(<App delay={500} />);
  fireEvent.mouseEnter(button());
  await advance(500);
  expect(tooltip()).toBeInTheDocument();
  fireEvent.mouseLeave(button());
  await advance(499);
  expect(tooltip()).toBeInTheDocument();
  await advance(1);
  expect(tooltip()).not.toBeInTheDocument();
});

test('T39 restMs with a nullish open delay opens after the rest time', async () => {
  render(<App restMs={100} delay={{close: 100}} />);
  fireEvent.mouseEnter(button());
  fireEvent.mouseMove(button());
  await advance(100);
  expect(tooltip()).toBeInTheDocument();
});
