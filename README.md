<div align="center">

<img src="resources/cmd-stack-icon.svg" width="112" alt="">

# CmdStack

**Save the commands and scripts you keep looking up, and run them with the right values every time.**

A Mac app and a CLI that share the same stack.

[Install](#install) · [Parameters](#parameters) · [CLI](#cli) · [Docs](docs)

</div>

![Searching for a script in CmdStack, filling in its parameters, and copying the result](resources/app.gif)

## Install

### App

1. Download `CmdStack-<version>.dmg` from the [latest release](https://github.com/danyal002/cmd-stack/releases/latest), and drag CmdStack to your Applications folder. It needs macOS 13.3 or later.
2. CmdStack is not notarized by Apple, so macOS blocks it the first time. Open it, dismiss the warning, then go to **System Settings > Privacy & Security** and click **Open Anyway**.

The first time you run a command, macOS asks whether CmdStack can control your terminal. It may ask again after an update.

### CLI

```bash
curl -fsSL https://raw.githubusercontent.com/danyal002/cmd-stack/main/install-cli.sh | bash
```

This installs `cmdstack` to `/usr/local/bin`. You can [read the script](install-cli.sh) first, or download the CLI from the [latest release](https://github.com/danyal002/cmd-stack/releases/latest) yourself.

### Start with some examples

[`popular_tools.json`](sample_stacks/popular_tools.json) has 30 commands for Git, Docker, Kubernetes and more:

```bash
curl -fsSLO https://raw.githubusercontent.com/danyal002/cmd-stack/main/sample_stacks/popular_tools.json
cmdstack import popular_tools.json
```

## Why CmdStack

- **Everything in one place.** Organize commands with tags such as `docker/databases`, and find them by name, text, tag or note, even with a typo.
- **Commands that adapt.** Fill in what changes each time, or let CmdStack come up with it.
- **Real scripts too.** Write shell and Python scripts in an editor with highlighting and formatting, or open them in your own.
- **Runs in your terminal.** Terminal, iTerm or Ghostty, with one click.
- **Yours.** Everything stays on your Mac. There is no account and no telemetry.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="resources/app-main-dark.png">
  <img src="resources/app-main-light.png" alt="A script with its parameters filled in">
</picture>

## Parameters

Use `?{}` for the parts of a command that change:

| You write | What happens |
| --- | --- |
| `?{}` | You fill it in |
| `?{main}` | You fill it in, or keep `main` |
| `?{branch=main}` | The same, with a name. Use `?{branch}` to repeat the value |
| `?{@choice[dev,staging,prod]}` | You choose from a list |
| `?{@date}` or `?{@date[HH:MM:SS]}` | The current date or time, in any format |
| `?{@port}` | A port that is free on your Mac |
| `?{@words}` | A name that is easy to remember, such as `brave-otter` |
| `?{@uuid}`, `?{@int[1,100]}`, `?{@string}`, `?{@bool}` | A random value |

Anything that starts with `@` is provided by CmdStack, and can have a name as well:

```bash
docker run -d --name ?{@words} -p ?{port=@port[5400,5499]}:5432 postgres
psql -h localhost -p ?{port}
```

You do not have to remember these. Type `?{` in the app to see all of them:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="resources/app-add-dark.png">
  <img src="resources/app-add-light.png" alt="Adding a command, with suggestions for parameters">
</picture>

See [Parameters](docs/parameters.md) for every type and format.

## Scripts

A command with more than one line is a script. It can use the same parameters, and each name has its own colour:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="resources/app-edit-dark.png">
  <img src="resources/app-edit-light.png" alt="Editing a script, with its parameters next to it">
</picture>

Drop a script on the window to add it, or save one as a file that is ready to run. See [Scripts](docs/scripts.md) for how they are run and edited.

## CLI

Find a command, fill it in, then copy or run it:

![Finding a command with cmdstack search, filling it in, and running it](resources/cli-search.gif)

Add a command or a script from where you are:

![Adding a command and a script with cmdstack add](resources/cli-add.gif)

| Command | |
| --- | --- |
| `cmdstack search [TEXT]` | Find a command, then copy, edit or run it |
| `cmdstack add [COMMAND]` | Add a command, or a script with `--file` |
| `cmdstack update [TEXT]` | Change a command |
| `cmdstack delete [TEXT]` | Delete a command |
| `cmdstack export <FILE>` | Save your stack as JSON |
| `cmdstack import <FILE>` | Add the commands from an exported stack |
| `cmdstack config` | Change the settings |

Without arguments, `search` and `add` ask for what they need. Put commands in single quotes when adding them, so that your shell leaves them alone. Use `cmdstack <COMMAND> --help` to see all options.

## Contributing

Ideas, [bug reports](https://github.com/danyal002/cmd-stack/issues) and pull requests are welcome. [Contributing](docs/contributing.md) explains how to build and test CmdStack.

## License

[MIT](LICENSE)
