export function later(value: number, done: (result: number) => void): void {
  setTimeout(() => {
    done(value * 2);
  }, 0);
}
