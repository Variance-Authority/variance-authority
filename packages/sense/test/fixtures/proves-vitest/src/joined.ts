export function go(a: number, b: number): number {
  let x = a
  // eslint-disable-next-line no-unused-expressions -- the comparison starts a statement after a line it could join, as the case needs
  a < b ? (x = b) : x
  return x
}
