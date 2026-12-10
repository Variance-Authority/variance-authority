import own from './immer.jest.mjs';
const [pattern, [, options]] = Object.entries(own.transform)[0];
export default { ...own, transform: { [pattern]: [new URL('shell-transform.mjs', import.meta.url).pathname, options] } };
