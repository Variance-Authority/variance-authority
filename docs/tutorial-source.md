# Follow a function’s imports

Create two small JavaScript modules, then find a call through its import even
though the caller renames it. Add a second caller and refresh the index to see
it appear.

## Create the example project

You need Git, Node.js 22.15 or newer and npm, plus a [supported scanner platform](native-code.md#platforms-and-architectures) or a local scanner-addon build. In a shell such as Bash or Zsh,
create a new project and install the [CLI](cli-reference.md#install)
in it.

```bash
mkdir coupon-shop
cd coupon-shop
git init -q
printf 'node_modules/\n' > .gitignore
npm init -y
npm install --save-dev @variance-authority/cli
```

Stay in `coupon-shop` for the rest of the exercise. Save this function in
`pricing.mjs`. It takes 100 cents off a price.

```js
export function applyDiscount(cents) {
  return cents - 100;
}
```

Save the checkout calculation in `checkout.mjs`.

```js
import { applyDiscount as discount } from './pricing.mjs';
export const total = discount(600);
```

The line that calculates the total never mentions `applyDiscount`.

## Index the two files

Build the [source index](source-index.md#publishing-it) so you can ask about
the imports without running the shop.

```bash
npm exec -- variance index --wait
```

Look for `source index built: 2 files` and `questions: published`. You can ask
about both files now. This project has just one package and no recorded tests,
so you can expect `code map: none` and `journeys: not prepared`.

## Find the renamed import

Use the exported name to find the files that import the function.

```bash
npm exec -- variance ask uses --name applyDiscount
```

Under `Source, inside coupon-shop` you should see one line.

```text
checkout.mjs:1 (as discount); used on line 2
```

Line 1 imports `applyDiscount` as `discount`. Ask for the line that uses
that name in `checkout.mjs`.

```bash
npm exec -- variance ask uses --name applyDiscount --consumer checkout.mjs
```

```text
`applyDiscount` from pricing.mjs:1 in checkout.mjs:
  2: export const total = discount(600);
```

You found the call on line 2 by asking for `applyDiscount`, even though the
code calls it `discount`. Neither command ran the shop. Both answers close with
`No recording was read`, because this project has no recorded tests that could
show which of these lines ran.

## Add a caller and refresh

Save a second calculation in `receipt.mjs`.

```js
import { applyDiscount } from './pricing.mjs';
export const receipt = applyDiscount(800);
```

Ask again before you refresh the index.

```bash
npm exec -- variance ask uses --name applyDiscount
```

You still see only `checkout.mjs`. The `Snapshot` line at the end gives the
time of the index you just queried. You created `receipt.mjs` after that.

Refresh the index and repeat the same question.

```bash
npm exec -- variance index --wait
npm exec -- variance ask uses --name applyDiscount
```

```text
checkout.mjs:1 (as discount); used on line 2
receipt.mjs:1; used on line 2
```

Both files import the same function. Only the checkout gives it another name.

## Use this on your own repo

From the root of a project where you installed the CLI, run
`npm exec -- variance index --wait` before your first question and after
each edit. Replace `applyDiscount` in the `ask uses` command with a name your
project exports. Choose a file from the answer and pass its path to
`--consumer` to see how that file uses the name.

If you only know what the function does, [find its name in the
source](agent-cli.md#find-a-name-in-the-source) first. If several files
export that name, [choose the declaration you want](agent-workspace-api.md#read-from-entrypoint-to-symbol).
