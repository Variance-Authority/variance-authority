async function show(...asked) {
  for (const [url, options] of asked) {
    const answer = await fetch(url, options).then((response) => response.text(), () => 'no answer');
    document.body.append(`${answer}; `);
  }
  document.body.append('shown');
}

function showByXhr(url) {
  const request = new XMLHttpRequest();
  request.onload = () => document.body.append(`${request.responseText}; shown`);
  request.open('GET', url);
  request.send();
}

globalThis.cart = { show, showByXhr };
