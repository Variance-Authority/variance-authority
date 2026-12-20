// Not cut from this repository: the form Variance-Authority/variance-authority#2759 names, a reducer that spreads its
// accumulator into a new object each round. Each round is one call, so the visits grow with the pairs, while each spread
// copies every key the rounds before it added: the time grows with their square, where no probe is.
export function byKey(pairs) {
  return pairs.reduce((acc, [key, value]) => ({ ...acc, [key]: value }), {});
}
