<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/tribunal

**Tribunal is a review app for visual changes that you host yourself.** After a
test run, a person on your team approves or rejects each screen that changed. The
approved images are kept as baselines, and with
[one setting](https://variance-authority.dev/docs/tribunal-reference#compare-with-the-approved-images)
the next run compares with them.

<p align="center">
  <img src="https://variance-authority.dev/readme/tribunal.svg" alt="A test run sends a changed screen, a person compares before with after and approves it, and the approved image becomes the baseline for the next run" width="780">
</p>

Tribunal takes no screenshots.
[`@variance-authority/cli`](https://variance-authority.dev/reference/packages/cli)
does that and sends the result here, so set it up first. It takes screens from
[Storybook, Playwright, Vitest, Jest, Rstest or your app's own routes](https://variance-authority.dev/start).

## Get started

1. Have a suite that [`variance run`](https://variance-authority.dev/start)
   already works in. Tribunal shows what it finds.
2. Start Tribunal on your own machine, with Node 22.15 or newer and no account:

   ```bash
   npm install @variance-authority/tribunal
   export VARIANCE_TRIBUNAL_INGEST_TOKEN="$(openssl rand -hex 32)"
   echo "$VARIANCE_TRIBUNAL_INGEST_TOKEN"
   VARIANCE_TRIBUNAL_PROJECT=shop npx variance-authority-tribunal
   ```

   `shop` is a name you choose for the project. The token is a secret your test
   runs use to send results: keep the printed value.
3. Leave it running. In a second terminal,
   [connect your suite](https://variance-authority.dev/docs/tribunal-reference#connect-your-suite) with the same name and token, run
   it and push the result.
4. Open `http://127.0.0.1:7789`. The run is there, with each new or changed
   screen waiting for your decision.

## Review a change

| What you can do | How it helps |
| --- | --- |
| [Start from the cause](https://variance-authority.dev/docs/tribunal-reference#what-a-reviewer-sees) | Components that caused a change come first, with their files. Pixels that only moved because of them are counted apart |
| See it on the screen | Changed regions are outlined on the image. Compare with wipe, blend, blink, side by side or difference |
| Ask whether it is new | See how often this screen flickers, how often the component behind the change has changed before, and whether an earlier build rejected the same image |
| [Raise a concern](https://variance-authority.dev/docs/tribunal-reference#notes) | Mark a screen that looks suspicious without deciding yet. The concern stays with it until somebody resolves it |

## Choose where it runs

| Where | What you need | Who can approve |
| --- | --- | --- |
| [Your own machine](https://variance-authority.dev/docs/tribunal-reference#run-it-on-your-own-machine) | Node | Whoever is at that machine |
| [Your own server](https://variance-authority.dev/docs/tribunal-reference#what-the-environment-sets) | Node, a proxy that serves HTTPS, and a GitHub App for sign-in | People who sign in with GitHub and can write to your repository |
| [Cloudflare](https://variance-authority.dev/docs/tribunal-reference#deploy-it-on-cloudflare) | A Cloudflare account with R2 turned on, and the GitHub CLI. One command walks you through it | The same GitHub sign-in, or [your company's SSO](https://variance-authority.dev/docs/tribunal-reference#your-companys-sso) |
| [Your Next.js app](https://variance-authority.dev/docs/tribunal-reference#mounting-the-review-surface-in-nextjs) | The App Router, and storage: Cloudflare D1 and R2, or a SQLite file and a directory | People your app has signed in |

One deployment serves one project. GitHub Actions can send runs
[without a stored secret](https://variance-authority.dev/docs/tribunal-reference#deploy-it-on-cloudflare);
any other CI uses a token.

## Look things up

| Page | What it shows |
| --- | --- |
| [Catalog](https://variance-authority.dev/docs/tribunal-reference#the-catalog) | Every screen in the project with its latest kept picture, changed or not |
| [Compare](https://variance-authority.dev/docs/tribunal-reference#comparing-two-pictures) | Any two kept pictures of a screen, from different builds or screen widths |
| [Changelog](https://variance-authority.dev/docs/tribunal-reference#the-changelog) | What was approved, by whom, with approvals that look the same grouped as one entry |
| [Notes](https://variance-authority.dev/docs/tribunal-reference#notes) | Every note and concern, searchable |
| [Map](https://variance-authority.dev/docs/tribunal-reference#the-map) | Which of your packages depend on which, once CI publishes them |

## What you can rely on

| Promise | What it means |
| --- | --- |
| [Only a person approves](https://variance-authority.dev/docs/tribunal-reference#review-invariants) | A run's token cannot approve or reject, and each decision keeps a name. The token can still store a baseline directly, so keep it secret |
| Decisions stay on record | The database refuses to edit or delete them |
| An approval is checked against the baseline you read | If the same place on the screen was approved differently while you were reading, yours is refused and you are asked to reload |
| Your images stay with you | They live in your storage, and the service sends no telemetry |
| [Old builds are cleared](https://variance-authority.dev/docs/tribunal-reference#retention) | After 30 days unless you change it: nightly on Cloudflare, on request elsewhere. Baselines, decisions, concerns and the changelog stay. So does a build still waiting for a decision, unless its suite is set to `ephemeral` and has no baseline to approve |

The [Tribunal reference](https://variance-authority.dev/docs/tribunal-reference)
has every setting, route and library entrypoint. A coding agent can start from
[`llms.txt`](https://variance-authority.dev/llms.txt).

---

**[@variance-authority/tribunal](https://variance-authority.dev/reference/packages/tribunal)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/tribunal) · MIT
