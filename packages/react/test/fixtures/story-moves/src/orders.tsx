/** A list that is loading, failed or shown, by what it is handed. */
export function Orders({ loading, error }: { loading: boolean; error: string | null }) {
  if (loading) return <p>loading</p>;
  if (error) return <p>{error}</p>;
  return <p>orders</p>;
}

/** The same choice in a function no component instance calls. */
export function label(loading: boolean, error: string | null): string {
  if (loading) return 'loading';
  if (error) return error;
  return 'orders';
}
