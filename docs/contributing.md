# Contributing

- **Ideas:** open an issue with the [`feature-request`](https://github.com/danyal002/cmd-stack/labels/feature-request) label.
- **Bugs:** open an issue with the [`bug`](https://github.com/danyal002/cmd-stack/labels/bug) label.
- **Code:** work on a fork, and open a pull request that explains what changed. Include screenshots if you can.

Please check whether an issue exists already, and be kind to each other.

## Building

You need [Rust](https://rustup.rs), [Node.js](https://nodejs.org) and [Yarn](https://classic.yarnpkg.com).

```bash
cargo run -p cmdstack -- search  # The CLI

cd ui
yarn install
yarn tauri dev                   # The app
```

> [!NOTE]
> These use the same stack as the installed versions, in `~/Library/Application Support/cmdstack`. A newer version can change it in a way that older versions do not support, so back it up first. The tests do not use it.

| Directory | |
| --- | --- |
| `data` | The database |
| `logic` | Everything that the CLI and the app share, such as parameters and search |
| `cli` | The CLI |
| `ui` | The app. The backend is in `ui/src-tauri` |

## Testing

```bash
cargo test
cargo clippy --all-targets
cargo fmt --all
```

The app has its own tests, which run in the same web engine as the app. They use a simulated backend, so your own commands are never changed:

```bash
cd ui
yarn playwright install webkit
yarn test       # Add --ui to see each step
yarn lint
```

## Recordings

The recordings of the CLI are made with [vhs](https://github.com/charmbracelet/vhs). To update them after changing the CLI:

```bash
cargo build -p cmdstack
export PATH="$PWD/target/debug:$PATH"
vhs resources/demo/search.tape
vhs resources/demo/add.tape
```
