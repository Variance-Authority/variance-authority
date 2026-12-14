<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/editors

> The Variance Authority plugins for VS Code and JetBrains IDEs, built and ready to install: which test cases went through each line, in the gutter.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

## What this is for

See which test cases ran each line in your editor's gutter. When a case
stops early, the record cannot establish which other lines it would have
reached. The plugins read this evidence through the project's
[CLI](https://variance-authority.dev/reference/packages/cli), so install it
and record a run with case data first.

The package holds two files and a command that prints where they are. It does
not install either plugin. Your editor's extension list is yours, so you run
the install step yourself.

## Install

Nothing has to be added to your project. `npx` fetches the package and prints
each plugin's path with the step that installs it:

```bash
npx @variance-authority/editors
```

For VS Code, Cursor, Windsurf or VSCodium, name the editor and pass the path to
its install command:

```bash
code --install-extension "$(npx @variance-authority/editors vscode)"
```

For WebStorm or any other JetBrains IDE from 2025.1 on, print the path:

```bash
npx @variance-authority/editors webstorm
```

Then open **Settings → Plugins → ⚙ → Install Plugin from Disk…**, choose that
file, and restart the IDE.

On success the command prints only the plugin path for the editor you
named, so you can pass it directly to the installer. It exits `1` if the
packaged plugin is missing and `2` for an unsupported editor.

## What the plugins show

The [VS Code
plugin](https://github.com/Variance-Authority/variance-authority/tree/main/editors/vscode)
and the [WebStorm
plugin](https://github.com/Variance-Authority/variance-authority/tree/main/editors/webstorm)
each describe their marks, their hover and click behaviour, and how to build
them from source against the IDE you have.

Both plugins carry this package's version, so the version you install is the
version of the CLI release it shipped with.

---

**[@variance-authority/editors](https://variance-authority.dev/reference/packages/editors)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/editors) · MIT
