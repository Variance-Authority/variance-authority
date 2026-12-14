// A wait whose length a flag picks: broken, the quick one waits long enough to outlast the test's limit, and still settles.
export function pace(done: () => void, quick: boolean): void {
  if (quick) setTimeout(done, 1);
  else setTimeout(done, 600);
}
