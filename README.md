# CmdStack

CmdStack is a CLI command management solution designed to help developers avoid the hassle of maintaining scattered Notepad or text files full of command stashes. It provides a unified CLI and GUI experience to store, manage, and execute your favourite CLI commands with ease. Currently available on MacOS, CmdStack streamlines your CLI workflow and allows you to focus on what matters.

![UI+Terminal](https://github.com/user-attachments/assets/8f724c83-8e98-4d65-b146-587d27152817)

## Features

CmdStack has the following features:

-   **Hierarchical Organization:** Group similar commands into hierarchical folders by labelling them with tags
-   **Easy Search:** Search by name, command, tag or note, with the best matches first and tolerance for typos
-   **Instant Execution:** Run your commands directly from both of our applications, allowing you to execute your commands efficiently in the terminal of your choice
-   **Dynamic Command Customization** Increase the flexibility of your commands by dynamically customizing them using random value generation and interactive input
    -   _Random Value Generation:_ Forget about searching for online generators for random UUIDs, integers, or strings – CmdStack can dynamically generate random values within your commands on demand
    -   _Interactive Input:_ Adapt your commands on the fly with blank placeholders that you can fill in on each use
-   **Import/Export:** Easily import and export your entire command stack from the CLI in JSON format – your data always stays under your control
-   **No Telemetry:** CmdStack collects no data and thus requires no internet access

### Dynamic Command Customization

One of the standout features of CmdStack is its ability to dynamically customize commands saved in your stack through the use of random value generation and interactive input. This has the benefit of increasing the flexibility of your saved commands. You can leverage this feature by using the following syntax:

-   **Non-Blank Parameters:** (For random value generation)
    -   **String:** `?{@string[min,max]}`
    -   **Integer:** `?{@int[min,max]}`
    -   **Boolean:** `?{@bool}`
    -   **UUID:** `?{@uuid}`
    -   **Date and time:** `?{@date}`, `?{@date[HH:MM:SS]}`, `?{@timestamp}`, `?{@unix}`
    -   **Port:** `?{@port}` or `?{@port[min,max]}` (One that is not used on your computer)
    -   **Words:** `?{@words}` or `?{@words[3]}` (A name that is easy to remember, such as `brave-otter`)
-   **Blank Parameter:** `?{}` (For interactive input)
-   **Default Parameter:** `?{hello}` (For interactive input, using `hello` if nothing is entered)
-   **Choice Parameter:** `?{@choice[dev,staging,prod]}` (For choosing one of the options)
-   **Named Parameter:** `?{name=hello}` (Can be used again with `?{name}`)

For non-blank parameters, CmdStack will dynamically substitute placeholders with random strings, integers, booleans, etc. in the selected command.

For blank parameters, you will be asked for input when selecting a command. The inputs you provide will replace the blank parameter in the command.

For default parameters, you will also be asked for input, but you can leave it empty to use the default value. A default value cannot contain `}`.

An `@` means that CmdStack provides the value. Without it, the text is your own, so `?{int}` is a default parameter with the value `int`.

For choice parameters, you will be asked to select one of the options, which cannot contain `,` or `}`. An option can be empty, so `?{@choice[,--verbose]}` can be used to add a flag.

To use the same value more than once, give the parameter a name. You are only asked for it once:

```
docker build -t ?{app=}:?{version=latest} . && docker push ?{app}:?{version}
```

Any parameter can be named by adding `name=` before it, such as `?{id=@uuid}`, `?{port=@int[3000,3999]}`, or `?{app=}` for a blank parameter. Names can contain letters, numbers, `_` and `-`. If a name is not defined in the command, `?{name}` is a default parameter.

If your command contains `?{...}` that is not a parameter, wrap the word in backticks. The backticks are removed from the resultant command:

```
ls `file?{a,b}` ?{path}
```

This only applies to backticks around a single word containing `?{...}`. Other backticks, such as `` echo `cat ?{file}` ``, are left alone. To run a single word as a command substitution, use `$(?{command})`. When adding a command from your terminal, wrap it in single quotes so that your shell does not interpret any of these characters.

For `?{@string[min,max]}` and `?{@int[min,max]}`, the `[min,max]` arguments are optional. If they are excluded, the default is `[5,10]`.

#### Dates and times

| Parameter | Example |
| --- | --- |
| `?{@date}` | `2026-12-29` |
| `?{@date[YYYYMMDD-HHMMSS]}` | `20261229-150405` |
| `?{@date[DD/MM/YY]}` | `29/12/26` |
| `?{@timestamp}` | `2026-12-29T15:04:05-05:00` (ISO 8601, such as for `timestamptz` in Postgres) |
| `?{@unix}` | `1798574645` |
| `?{@unix[ms]}` | `1798574645000` |

A format can contain `YYYY`, `YY`, `MM`, `DD`, `HH`, `mm`, `SS` and `SSS` (milliseconds). Any other text is used as it is. Next to `HH` or `SS`, `MM` is the minute instead of the month.

These use your time zone. For UTC, use `?{@date[utc]}`, `?{@date[HH:MM, utc]}` or `?{@timestamp[utc]}`. If a command has more than one of these parameters, all of them use the same moment.

#### Parameters from v1.1.0 and earlier

The syntax used to be `@{...}`, without an `@` before the types. When you start a newer version for the first time, it converts your commands, and keeps a copy of the previous database next to it as `database.backup.sqlite`. Older exports are converted when you import them. Older versions of CmdStack do not know the new syntax, so do not use them with the same database.

#### Example

Suppose you saved the following command in CmdStack.

```
aws rds create-db-instance –db-instance-identifier ?{@string[5,9]} –allocated-storage ?{} –db-instance-class db.t2.micro –port ?{@int[5432,5439]}
```

This command has two non-blank parameters and one blank parameter. The non-blank parameters are:

1. `?{@string[5,9]}` - A string parameter that is between 5 and 9 characters long
2. `?{@int[5432,5439]}` - An integer parameter that lies between 5432 and 5439

When this command is viewed in the GUI or selected in the CLI, the non-blank parameters will be replaced with randomly generated values and the blank parameter will be populated with user input. If the value "256" is supplied for the blank parameter, the following might be the resultant command:

```
aws rds create-db-instance –db-instance-identifier 230wZGW –allocated-storage 256 –db-instance-class db.t2.micro –port 5439
```

### Scripts

A command with more than one line is a script, and supports the same parameters:

```bash
#!/bin/bash
set -e
docker build -t "?{app=}:?{version=latest}" .
docker push "?{app}:?{version}"
```

Scripts are run by the program in their first line, such as `#!/usr/bin/env python3`, or by `bash` if they do not have one. They run in their own shell, so using `cd` or `export` in a script does not affect your terminal. To keep these changes, choose **Run in current shell** from the menu next to the play button in the GUI. If the script calls `exit`, your shell closes too, and options such as `set -e` stay on after the script finishes.

To add a script from a file in the GUI, drop the file on the window, or choose **Add from file** when adding a command. To save a script as a file, choose **Save to file** from its **⋯** menu. The parameters are filled in, and the file can be run directly.

To edit a command in your favourite editor, use the **Open in** button above it in the GUI. Each time you save the file there, the changes appear in CmdStack, where you can save or cancel them. The file is deleted when you quit CmdStack. You can change the editor in the settings. The CLI uses `$VISUAL` or `$EDITOR` instead.

To run a script, CmdStack writes it to a temporary file which only you can access, and deletes it once the script finishes. Shell and Python scripts can be formatted using the Format button in the GUI. To format them automatically, use the settings in the GUI or `cmdstack config format-on-save true` and `cmdstack config format-on-cli-add true`. Parameters are never changed, and a script is left as it is if the result would not be valid.

Values are inserted exactly as you enter them, so use quotes around parameters that could contain spaces.

## Usage

### CLI

The CmdStack CLI provides a set of operations to manage your command stack. Below is the help text generated by the CLI:

```
$ cmdstack -h
Usage: cmdstack <COMMAND>

Commands:
  add     Add a command to your stack
  update  Update a command in your stack
  delete  Delete a command in your stack
  search  Search for a command in your stack
  export  Export stack to a JSON file
  import  Import stack from a JSON file
  config  Modify the config values
  help    Print this message or the help of the given subcommand(s)

Options:
  -h, --help     Print help
  -V, --version  Print version
```

#### Adding a Command

This is done using the `add` command. The help text for this command as as follows:

```
$ cmdstack add -h
Add a command to your stack

Usage: cmdstack add [OPTIONS] [COMMAND]

Arguments:
  [COMMAND]  The command to add to your stack

Options:
      --file <PATH>  Add a script from a file
      --name <NAME>  The name of the command (default for scripts: the name of the file)
  -n, --note <NOTE>  Notes relating to the command
  -t, --tag <TAG>    The tag for the command
  -f, --favourite    Mark the command as favourite
  -h, --help         Print help
```

To save a script, use `cmdstack add --file deploy.sh`. See [Scripts](#scripts).

You can specify the command you wish to save directly in the CLI command along with any desired options:

![](./resources/cmdstack-add-cli-cmd.gif)

Alternatively, if you wish to add a command interactively, you can simply type `cmdstack add` and fill out the prompts:

![](./resources/cmdstack-add-cli-form.gif)

#### Searching for a Command

This is done using the `search` command. The help text for this command is as follows:

```
$ cmdstack search -h
Search for a command in your stack

Usage: cmdstack search [OPTIONS] [COMMAND]

Arguments:
  [COMMAND]  The text used to search names, commands, tags and notes

Options:
  -t, --tag <TAG>  The text used to filter by tag when searching
  -r, --recent     Display commands in order of most recent use instead of relevance
  -f, --favourite  Only display favourite commands
  -h, --help       Print help
```

You can specify the search parameters directly in the CLI command. Alternatively, you could exclude them (i.e. only run `cmdstack search`) and enter your search parameters using the prompts.

After you have entered your search parameters, you will be presented with a list of matching commands. Navigate the list and select your desired command. If the command contains blank parameters, you will be prompted to fill them in.

> **_NOTE:_** The blank parameters will be numbered starting from 1 (`?{1}`, `?{2}` and so on). This is done to help you locate where your input will be substituted into the selected command.

Once you have populated every blank parameter, you will be presented with the following inputs:

1. **Edit Command:** - This gives you the option to manually adjust your command, if required
2. **Select an action:** - Deciden to either copy the generated command to your clipboard or execute it directly in the terminal.

The following gifs show two examples of searching for the same command. The first gif uses CLI arguments while the second uses the search parameter prompts.

![](./resources/cmdstack-search-cli-cmd.gif)

![](./resources/cmdstack-search-cli-form.gif)

#### Updating and Deleting Commands

The `update` and `delete` commands are built on top of the `search` command. Thus, the inputs required are identical to `cmdstack search`.

The two gifs show an example of updating and deleting a command respectively.

![](./resources/cmdstack-update-cli.gif)

![](./resources/cmdstack-delete-cli.gif)

## Installation

You can always find the latest release on our [Releases Page](https://github.com/danyal002/cmd-stack/releases/latest). The release assets include:

-   **GUI App:** A universal DMG named `CmdStack-<tag>.dmg` (requires macOS 13.3 or later)
-   **CLI App:** Two builds are available depending on your CPU architecture:
    -   `cmdstack-cli-x86_64-apple-darwin-<tag>.zip`
    -   `cmdstack-cli-aarch64-apple-darwin-<tag>.zip`

### GUI Installation

Open the DMG and drag CmdStack to your Applications folder.

CmdStack is not notarized by Apple, so macOS blocks it the first time you open it. To allow it:

1. Open CmdStack, and dismiss the warning.
2. Go to **System Settings > Privacy & Security**, and click **Open Anyway** next to the message about CmdStack.

Alternatively, run `xattr -dr com.apple.quarantine /Applications/CmdStack.app`.

The first time you execute a command in the terminal from CmdStack, macOS asks for permission to control your terminal. You may be asked again after updating.

### CLI Installation

To make installing the CLI as easy as possible, you can use the following bash script. This script will:

1. Detect your CPU architecture.
2. Query the latest release from GitHub.
3. Download the correct CLI zip asset.
4. Unzip it.
5. Move the `cmdstack` binary to `/usr/local/bin`.
6. Clean up the downloaded files.

#### `install-cli.sh`

```bash
#!/usr/bin/env bash
arch=$(uname -m)
if [ "$arch" == "x86_64" ]; then
    target="cli-x86_64-apple-darwin"
elif [ "$arch" == "arm64" ] || [ "$arch" == "aarch64" ]; then
    target="cli-aarch64-apple-darwin"
else
    echo "Unsupported architecture: $arch"
    exit 1
fi

# Get the latest release download URL for the CLI asset matching your architecture
latest_release_url=$(curl -s https://api.github.com/repos/danyal002/cmd-stack/releases/latest \
  | grep "browser_download_url" | grep "$target" | cut -d '"' -f 4)

if [ -z "$latest_release_url" ]; then
    echo "Could not find the latest release asset for $target"
    exit 1
fi

echo "Downloading CLI asset from: $latest_release_url"
curl -L -o cmdstack.zip "$latest_release_url"

echo "Unzipping..."
unzip -o cmdstack.zip -d cmdstack_temp

echo "Installing the CLI binary to /usr/local/bin (requires sudo)..."
sudo mv cmdstack_temp/cmdstack /usr/local/bin/cmdstack

echo "Cleaning up..."
rm -rf cmdstack_temp cmdstack.zip

echo "Installation complete! Make sure /usr/local/bin is in your PATH."
```

**Usage:**  

Make the script executable and run it from your terminal:

```bash
chmod +x install-cli.sh
./install-cli.sh
```

## How to Contribute

CmdStack is open-source and welcomes contributions from the community!

Here's how you can get involved:

-   **Request a new feature:** Use GitHub issues and label your issue with [`feature-request`](https://github.com/danyal002/cmd-stack/labels/feature-request). Please search existing feature requests before making a new one.
-   **Report a bug:** Use GitHub issues and label your issue with [`bug`](https://github.com/danyal002/cmd-stack/labels/bug). Please search existing bug reports before making a new one.
-   **Write code:** Please do your dev work on a fork of this repository. Once finished, create a PR containing a detailed description of the changes (including screenshots, if possible).

To run the tests of the GUI, use these commands in the `ui` directory. They use a simulated backend, so your own commands are never changed:

```bash
yarn install
yarn playwright install webkit
yarn test
```

To see each step of the tests, use `yarn test --ui`. For the other tests, use `cargo test`.

As always, please be respectful in your communication.

## License

Please view the provided license file.
