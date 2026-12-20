function home() {
  return 'home';
}

function list() {
  return 'list';
}

function leave() {
  return 'leave';
}

function pay() {
  return 'pay';
}

globalThis.shop = {
  open: () => home(),
  toList() {
    history.pushState({}, '', '/a?token=in-the-query#in-the-hash');
    list();
  },
  // What runs before the path changes and what runs after it, in one statement.
  toPay() {
    leave();
    history.pushState({}, '', '/b');
    pay();
  },
};
