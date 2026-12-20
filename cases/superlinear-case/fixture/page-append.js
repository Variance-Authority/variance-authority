// Rows appended one by one to a list already on the page: linear work in any page, and the test's own clock
// says so while the recorder watches. A recorder that read the list through a live collection made each
// later insert rebuild it under jsdom 26.

function appendRow(list, at) {
  const row = document.createElement('li');
  row.textContent = `row ${at}`;
  list.appendChild(row);
}

function appendRows(list, n) {
  for (let at = 0; at < n; at += 1) appendRow(list, at);
}

/** Puts a list on the page, lets the page's watchers see it, then times appending `n` rows to it, in ms per row. */
export async function appendToPage(n) {
  const list = document.body.appendChild(document.createElement('ul'));
  list.appendChild(document.createElement('li')).textContent = 'first';
  await new Promise((settled) => setTimeout(settled, 0));
  const started = performance.now();
  appendRows(list, n);
  const each = (performance.now() - started) / n;
  const rows = list.children.length;
  list.remove();
  return { rows, each };
}
