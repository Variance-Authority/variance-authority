/** Whether every one of these addresses is on the server that `url` is on. */
export function onOneServer(url: string, addresses: readonly string[]): boolean {
  const { origin } = new URL(url);
  return addresses.every((address) => URL.canParse(address) && new URL(address).origin === origin);
}
