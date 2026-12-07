# [<img src="./browser/icon.png" width="40" align="left" alt="Equicord">](https://github.com/Equicord/Equicord) Equicord

[![Equibop](https://img.shields.io/badge/Equibop-grey?style=flat)](https://github.com/Equicord/Equibop)
[![Tests](https://github.com/Equicord/Equicord/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/Equicord/Equicord/actions/workflows/test.yml)
[![Discord](https://img.shields.io/discord/1173279886065029291.svg?color=768AD4&label=Discord&logo=discord&logoColor=white)](https://equicord.org/discord)

Equicord is a fork of [Vencord](https://github.com/Vendicated/Vencord), with over 300 plugins. You can see the full list at [equicord.org/plugins](https://equicord.org/plugins).

Join our [Discord server](https://equicord.org/discord) for commits, changes, chat, or support.

> [!NOTE]
> We do not own discord.gg/equicord. The only official way to join is [equicord.org/discord](https://equicord.org/discord), which redirects to our invite.

## Installing / Uninstalling

| | GUI | CLI |
| --- | --- | --- |
| Windows | [x64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl.exe) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-arm64.exe) | [x64](https://github.com/Equicord/Equilotl/releases/latest/download/EquilotlCli.exe) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/EquilotlCli-arm64.exe) |
| macOS | [Universal](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl.dmg) · [x64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-x64.dmg) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-arm64.dmg) | [Universal](https://github.com/Equicord/Equilotl/releases/latest/download/EquilotlCli-universal) · [x64](https://github.com/Equicord/Equilotl/releases/latest/download/EquilotlCli-x64) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/EquilotlCli-arm64) |
| Linux | [x64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-arm64) | [x64](https://github.com/Equicord/Equilotl/releases/latest/download/EquilotlCli-linux) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/EquilotlCli-linux-arm64) |
| Linux X11 | [x64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-x11) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-x11-arm64) | |
| Linux Wayland | [x64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-wayland) · [ARM64](https://github.com/Equicord/Equilotl/releases/latest/download/Equilotl-wayland-arm64) | |

The macOS CLI builds are plain binaries, so run `chmod +x <file>` after downloading.

On Linux you can also use the install script:

```shell
bash -c "$(curl -sS https://raw.githubusercontent.com/Equicord/Equilotl/refs/heads/main/install.sh)"
```

## Installing Equicord Devbuild

Requires [Git](https://git-scm.com/download), [Node.js LTS](https://nodejs.org/) and pnpm. Install pnpm with `npm i -g pnpm`, which may need admin/root and a terminal restart before pnpm is in your PATH.

> [!WARNING]
> Don't run the commands below in an admin/root terminal. It **will** mess up your Discord/Equicord instance and you **will** most likely have to reinstall.

```shell
git clone https://github.com/Equicord/Equicord
cd Equicord
pnpm install --frozen-lockfile
pnpm build
pnpm inject
```

For the web extension, run `pnpm buildWeb`, then install the ZIP from `dist` using your browser's guide for custom extensions, if supported. The Firefox zip requires Firefox Developer Edition.

## Credits

- [Vencord](https://github.com/Vendicated/Vencord) by [Vendicated](https://github.com/Vendicated)
- [Suncord](https://github.com/verticalsync/Suncord) by [verticalsync](https://github.com/verticalsync), now merged into Equicord

## Star History

<a href="https://star-history.com/#Equicord/Equicord&Timeline">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Equicord/Equicord&type=Timeline&theme=dark&sealed_token=64drv2U7WiV6dQ5VRbOZdxHT3mRzxUzhVvfm5qt1VRpGjVPje0PbObjibX2FYe4zd-h36lCAGZ873gAgb_5_tAzUBixUVbtaLHqy1fNH6PkQP_PqPdKztatlI2s17T9IUFzRyhYynmJ1-H4idFFzEAMN1gRZlVvvmJ71P0LovJPOIqTT7uHIubWcHzxC" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Equicord/Equicord&type=Timeline&sealed_token=64drv2U7WiV6dQ5VRbOZdxHT3mRzxUzhVvfm5qt1VRpGjVPje0PbObjibX2FYe4zd-h36lCAGZ873gAgb_5_tAzUBixUVbtaLHqy1fNH6PkQP_PqPdKztatlI2s17T9IUFzRyhYynmJ1-H4idFFzEAMN1gRZlVvvmJ71P0LovJPOIqTT7uHIubWcHzxC" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Equicord/Equicord&type=Timeline&sealed_token=64drv2U7WiV6dQ5VRbOZdxHT3mRzxUzhVvfm5qt1VRpGjVPje0PbObjibX2FYe4zd-h36lCAGZ873gAgb_5_tAzUBixUVbtaLHqy1fNH6PkQP_PqPdKztatlI2s17T9IUFzRyhYynmJ1-H4idFFzEAMN1gRZlVvvmJ71P0LovJPOIqTT7uHIubWcHzxC" />
  </picture>
</a>

## Disclaimer

Discord is a trademark of Discord Inc. and is mentioned solely for descriptive purposes. Mention of Discord does not imply any affiliation with or endorsement by Discord Inc.

Equicord is an independently maintained fork of Vencord. Donations to Vendicated support Vencord and donations to Equicord support Equicord. Existing Vencord donor perks still show in Equicord and are managed by Vendicated.

<details>
<summary>Using Equicord violates Discord's terms of service</summary>

Client modifications are against Discord's Terms of Service.

However, Discord is pretty indifferent about them and there are no known cases of users getting banned for using client mods! So you should generally be fine if you don't use plugins that implement abusive behaviour. But no worries, all built-in plugins are safe to use!

Regardless, if your account is essential to you and getting disabled would be a disaster for you, you should probably not use any client mods (not exclusive to Equicord), just to be safe.

Additionally, make sure not to post screenshots with Equicord in a server where you might get banned for it.

</details>
