/** What a warm cache answers: nothing left, on the first read of the day. */
export function fromCache(): number {
  return 0;
}

/** What the warehouse answers once the cache has gone. */
export function fromWarehouse(): number {
  return 3;
}

export function inStock(warm: boolean): number {
  return warm ? fromCache() : fromWarehouse();
}
