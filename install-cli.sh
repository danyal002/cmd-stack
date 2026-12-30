#!/usr/bin/env bash
# Installs the latest release of the CmdStack CLI
set -euo pipefail

install_dir="${INSTALL_DIR:-/usr/local/bin}"

case "$(uname -sm)" in
"Darwin arm64") target="aarch64-apple-darwin" ;;
"Darwin x86_64") target="x86_64-apple-darwin" ;;
*)
    echo "CmdStack is only available for macOS." >&2
    exit 1
    ;;
esac

url=$(curl -fsSL https://api.github.com/repos/danyal002/cmd-stack/releases/latest |
    grep "browser_download_url" | grep "cli-$target" | cut -d '"' -f 4 || true)
if [ -z "$url" ]; then
    echo "The latest release for $target was not found." >&2
    exit 1
fi

temp_dir=$(mktemp -d)
trap 'rm -rf "$temp_dir"' EXIT

echo "Downloading $url"
curl -fsSL -o "$temp_dir/cmdstack.zip" "$url"
unzip -q "$temp_dir/cmdstack.zip" -d "$temp_dir"

if mkdir -p "$install_dir" 2>/dev/null && [ -w "$install_dir" ]; then
    mv "$temp_dir/cmdstack" "$install_dir/cmdstack"
else
    echo "Your password is needed to install to $install_dir"
    sudo mkdir -p "$install_dir"
    sudo mv "$temp_dir/cmdstack" "$install_dir/cmdstack"
fi

echo "Installed $("$install_dir/cmdstack" --version) to $install_dir"
case ":$PATH:" in
*":$install_dir:"*) ;;
*) echo "Add $install_dir to your PATH to use it." ;;
esac
