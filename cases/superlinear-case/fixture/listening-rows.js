/** Mounts one listener for each row. On a change every row looks itself up in the whole list. */
export function mountRows(bus, rows, seen) {
  for (const id of rows) bus.on('change', () => lookUp(rows, id, seen));
}

function lookUp(rows, id, seen) {
  for (const row of rows) if (row === id) seen.push(row);
}
