function checkRow(rows, selected, i, work) {
  work.checks += 1;
  if (selected[i] !== rows[i]) {
    selected[i] = rows[i];
    work.renders += 1;
  }
}

export function dispatchGlobal(rows, selected, changed, work) {
  rows[changed] += 1;
  for (let i = 0; i < rows.length; i++) {
    checkRow(rows, selected, i, work);
  }
}

export function dispatchIndexed(rows, selected, changed, work) {
  rows[changed] += 1;
  checkRow(rows, selected, changed, work);
}

export function updateRows(mounted, dispatches, dispatch) {
  const rows = Array(mounted).fill(0);
  const selected = rows.slice();
  const updates = [];
  for (let changed = 0; changed < dispatches; changed++) {
    const work = { checks: 0, renders: 0 };
    dispatch(rows, selected, changed, work);
    updates.push(work);
  }
  return updates;
}
