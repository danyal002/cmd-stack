# Scripts

A command with more than one line is a script. It can use the same [parameters](parameters.md) as any other command:

```bash
#!/bin/bash
set -e
docker build -t "?{app=}:?{version=latest}" .
docker push "?{app}:?{version}"
```

## Running

A script is run by the program in its first line, such as `#!/usr/bin/env python3`, or by `bash` if it does not have one.

It runs in its own shell, so `cd` or `export` in a script does not affect your terminal. To keep these changes, choose **Run in current shell** from the menu next to the play button. In that case:

- If the script calls `exit`, your shell closes too.
- Options such as `set -e` stay on after the script finishes.

To run a script, CmdStack writes it to a temporary file that only you can access, and deletes it once the script finishes.

## Files

- **Add a script from a file:** drop it on the window, choose **Add from file** when adding a command, or use `cmdstack add --file deploy.sh`.
- **Save a script as a file:** choose **Save to file** from its **⋯** menu. The parameters are filled in, and the file can be run directly.

## Your own editor

Use the **Open in** button above a script to edit it in your favourite editor. Each time you save the file there, the changes appear in CmdStack, where you can save or cancel them. A dot next to a command means that it has changes you did not save yet, and CmdStack asks before you quit with any of these. The file is deleted when you quit. You can choose the editor in the settings.

The CLI uses `$VISUAL` or `$EDITOR` when you update a script.

## Formatting

The format button works for shell and Python scripts. CmdStack can also format them automatically, which you can turn on in the settings or with:

```bash
cmdstack config format-on-save true
cmdstack config format-on-cli-add true
```

Parameters are never changed, and a script is left as it is if the result would not be valid.
