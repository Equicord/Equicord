# [<img src="https://equicord.org/assets/favicon.png" width="40" align="left" alt="Equicord">](https://github.com/Equicord/Equicord) Equicord

[![Equibop](https://img.shields.io/badge/Equibop-grey?style=flat)](https://github.com/Equicord/Equibop)
[![Tests](https://github.com/Equicord/Equicord/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/Equicord/Equicord/actions/workflows/test.yml)
[![Discord](https://img.shields.io/discord/1173279886065029291.svg?color=768AD4&label=Discord&logo=discord&logoColor=white)](https://equicord.org/discord)

Equicord is a fork of [Vencord](https://github.com/Vendicated/Vencord).

> [!NOTE]
> Equicord is being rewritten for Discord Phoenix and will replace this codebase. Updates are posted first in our [Discord](https://discord.com/channels/1173279886065029291/1173361092198662164), then on [equicord.org/news](https://equicord.org/news).

![Equicord settings](https://equicord.org/assets/home/settings.webp)

## Features

- [300+ built-in plugins](https://equicord.org/plugins), 200+ of them exclusive to Equicord
- Easy to install with the [Equilotl](https://github.com/Equicord/Equilotl) installer, or use our desktop app [Equibop](https://github.com/Equicord/Equibop)
- In-app changelog that shows newly added plugins
- Browser support through an extension or userscript
- Custom CSS and themes
- Blocks Discord analytics out of the box
- Optional settings sync between devices

## Installing / Uninstalling

Visit [equicord.org/download](https://equicord.org/download)

<details>
<summary>Installing Equicord Devbuild</summary>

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

</details>

## Join our Support/Community Server

[equicord.org/discord](https://equicord.org/discord)

> [!NOTE]
> We do not own discord.gg/equicord. The only official way to join is [equicord.org/discord](https://equicord.org/discord), which redirects to our invite.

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
