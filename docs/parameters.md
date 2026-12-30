# Parameters

Parameters are the parts of a command that change each time you use it. They are written as `?{...}`.

## Values you fill in

| Parameter | |
| --- | --- |
| `?{}` | Blank until you fill it in |
| `?{main}` | Uses `main` if you leave it empty |
| `?{@choice[dev,staging,prod]}` | Lets you choose one of the options. The first one is the default |

An option can be empty, so `?{@choice[,--verbose]}` can be used for a flag that is not always needed. Options cannot contain `,` or `}`, and default values cannot contain `}`.

## Names

Add a name to use the same value more than once. You are only asked for it once:

```bash
docker build -t ?{app=}:?{version=latest} . && docker push ?{app}:?{version}
```

The text after the `=` can be blank, a default value, or any type, such as `?{id=@uuid}`. Names can contain letters, numbers, `_` and `-`. If a name is not defined anywhere in the command, `?{name}` is a default value instead.

## Values from CmdStack

An `@` means that CmdStack provides the value. Without it, the text is your own, so `?{port}` uses the word `port`.

| Parameter | Example | |
| --- | --- | --- |
| `?{@date}` | `2026-12-29` | See [dates](#dates-and-times) |
| `?{@timestamp}` | `2026-12-29T15:04:05-05:00` | ISO 8601, such as for `timestamptz` in Postgres |
| `?{@unix}` | `1798574645` | Use `?{@unix[ms]}` for milliseconds |
| `?{@port}` | `54480` | Not used by anything on your Mac, which the app also checks when you run the command. Use `?{@port[3000,3999]}` for a range |
| `?{@words}` | `brave-otter` | Use `?{@words[3]}` for more or fewer words, up to 5 |
| `?{@uuid}` | `3fc6a9af-4b32-439a-8819-08a52bfb6bbd` | Version 4 |
| `?{@int[1,100]}` | `42` | Includes both numbers |
| `?{@string[8,12]}` | `ep5wT0qLm` | Letters and numbers, with a length in this range |
| `?{@bool}` | `true` | |

The range of `@int` and `@string` is `[5,10]` if you leave it out. You can change this with `cmdstack config param-int-range` and `cmdstack config param-string-length`.

`@words` can repeat after a while, so use `@uuid` for anything that has to be unique. Do not use any of these for secrets that have to be hard to guess, other than a long `@string`.

## Dates and times

`?{@date[...]}` can have any format:

| Parameter | Example |
| --- | --- |
| `?{@date[HH:MM:SS]}` | `15:04:05` |
| `?{@date[YYYYMMDD-HHMMSS]}` | `20261229-150405` |
| `?{@date[DD/MM/YY]}` | `29/12/26` |
| `?{@date[HH:MM, utc]}` | `20:04` |

| In a format | |
| --- | --- |
| `YYYY`, `YY` | Year |
| `MM` | Month or minute, depending on what it is next to |
| `DD` | Day |
| `HH` | Hour, from `00` to `23` |
| `SS` | Second |
| `SSS` | Millisecond |

`MM` is the minute after an hour or before a second, as in `HH:MM:SS`, and the month next to a year or day. On its own, `MM` is the month and `mm` is the minute. The other units can also be lowercase.

Any other text is used as it is. Names, such as `MMM` for `Dec`, are not supported. Times are in your time zone unless you add `utc`, as in `?{@date[utc]}` or `?{@timestamp[utc]}`.

Every time in a command is from the same moment. The app keeps them up to date while you look at a command, so what you see is what runs.

## Using `?{...}` as text

If a command needs `?{...}` itself, wrap the word in backticks. They are removed when you use the command:

```bash
ls `file?{a,b}` ?{path}
```

This only applies to backticks around a single word that contains `?{...}`. Other backticks, such as `` echo `cat ?{file}` ``, are left alone. To run a single word as a command, use `$(?{command})`.
