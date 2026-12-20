// An excerpt of React's commit of placed children under `enablePermanentTree`, at aidenybai/react 86412bb
// (react/react#38863, `sebmck/resumable-renders`), cut to what placing new rows into a live parent reaches:
// packages/react-reconciler/src/ReactFiberWorkLoop.js (flushMutationEffects), ReactFiberCommitWork.js
// (commitMutationEffectsOnFiber, recursivelyTraverseMutationEffects, commitReconciliationEffects),
// ReactFiberCommitHostEffects.js (commitPlacement, getHostSibling, getHostSiblingInPartialTree),
// ReactFiberPermanentFiber.js (getSiblingInFinishedTree) and react-dom-bindings' ReactFiberConfigDOM.js
// (resetAfterCommit). The wrappers commitMutationEffects and commitHostPlacement are cut: they only call through.
// Copyright (c) Meta Platforms, Inc. and affiliates. MIT licensed. The host is an array standing for the DOM parent.

const HostComponent = 5;
const FunctionComponent = 0;
const Placement = 2;

// React reads the permanent alternate's sibling when the parent has partial children; with every sibling new, that
// is the fiber's own sibling.
function getSiblingInFinishedTree(fiber) {
  return fiber.sibling;
}

// Each placed fiber looks for the next host node that is not itself being placed, so it walks past every later
// placed sibling: n placements walk n²/2 siblings. React also descends into a sibling that is not placed and climbs
// past a parent that is not a host; every later sibling here is placed and the parent is the host, so neither runs.
function getHostSiblingInPartialTree(fiber) {
  let node = fiber;
  while (true) {
    const sibling = getSiblingInFinishedTree(node);
    if (sibling === null) return null;
    node = sibling;
    if (!(node.flags & Placement)) return node.stateNode;
  }
}

function getHostSibling(fiber) {
  return getHostSiblingInPartialTree(fiber);
}

function insertOrAppendPlacementNode(node, before, host) {
  if (node.tag === HostComponent) {
    host.splice(before === null ? host.length : host.indexOf(before), 0, node.stateNode);
    return;
  }
  for (let child = node.child; child !== null; child = child.sibling) insertOrAppendPlacementNode(child, before, host);
}

function commitPlacement(finishedWork, host) {
  const before = getHostSibling(finishedWork);
  insertOrAppendPlacementNode(finishedWork, before, host);
}

function commitReconciliationEffects(finishedWork, host) {
  if (finishedWork.flags & Placement) {
    commitPlacement(finishedWork, host);
    finishedWork.flags &= ~Placement;
  }
}

function recursivelyTraverseMutationEffects(parentFiber, host) {
  let child = parentFiber.child;
  while (child !== null) {
    commitMutationEffectsOnFiber(child, host);
    child = child.sibling;
  }
}

function commitMutationEffectsOnFiber(finishedWork, host) {
  recursivelyTraverseMutationEffects(finishedWork, host);
  commitReconciliationEffects(finishedWork, host);
}

// React resets the container's selection after the mutations; the host here keeps none.
function resetAfterCommit(host) {
  return host;
}

function flushMutationEffects(root, host) {
  commitMutationEffectsOnFiber(root, host);
  resetAfterCommit(host);
}

/** Places n new rows, each a function component over one host row, into an empty live parent; answers the host. */
export function createRows(n) {
  const parent = { tag: HostComponent, flags: 0, child: null, sibling: null, return: null, stateNode: 'tbody' };
  let last = null;
  for (let i = 0; i < n; i++) {
    const row = { tag: FunctionComponent, flags: Placement, child: null, sibling: null, return: parent, stateNode: null };
    row.child = { tag: HostComponent, flags: 0, child: null, sibling: null, return: row, stateNode: `tr ${i}` };
    if (last === null) parent.child = row;
    else last.sibling = row;
    last = row;
  }
  const host = [];
  flushMutationEffects(parent, host);
  return host;
}
