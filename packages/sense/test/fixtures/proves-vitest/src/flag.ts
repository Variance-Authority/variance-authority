export let on = 1;
if (process.env['PATH']) {
  on = 2;
}
export function doubled(): number { return on * 2; }
