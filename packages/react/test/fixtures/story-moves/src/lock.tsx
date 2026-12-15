/** Where focus goes once the lock lets go, by the `returnFocus` it is handed: react-focus-lock's shape. */
export function Lock(props: { returnFocus?: boolean | ((to: string) => boolean) }) {
  const { returnFocus: shouldReturnFocus = false } = props;
  const back = (to: string): string => {
    const how = typeof shouldReturnFocus === 'function' ? shouldReturnFocus(to) : shouldReturnFocus;
    return how ? to : 'kept';
  };
  return <p>{back('trigger')}</p>;
}
