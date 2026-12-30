/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings, Settings } from "@api/Settings";
import { ConfirmModal } from "@components/ConfirmModal";
import { Devs, EquicordDevs, GUILD_ID, SUPPORT_CHANNEL_ID, SUPPORT_CHANNEL_IDS, VC_SUPPORT_CHANNEL_IDS } from "@utils/constants";
import { isAnyPluginDev } from "@utils/misc";
import definePlugin from "@utils/types";
import { RenderModalProps } from "@vencord/discord-types";
import { findByPropsLazy } from "@webpack";
import { Alerts, GuildStore, NavigationRouter, openModal, UserStore } from "@webpack/common";

import { PluginButtons } from "./pluginButtons";
import { PluginCards } from "./pluginCards";

const GuildManagementActions = findByPropsLazy("leaveGuild", "deleteGuild");
// owns the vanity url
const UNOFFICIAL_GUILD_ID = "1547592274576285768";

const settings = definePluginSettings({}).withPrivateSettings<{
    dismissedUnofficialGuildWarning?: boolean;
}>();

function UnofficialGuildModal(props: RenderModalProps) {
    const { dismissedUnofficialGuildWarning } = settings.use(["dismissedUnofficialGuildWarning"]);

    return (
        <ConfirmModal
            {...props}
            title="Unofficial Equicord Server"
            subtitle="The discord.gg/equicord invite and the server behind it do not belong to us. To avoid impersonators, please join our only official server at discord.gg/wKgT9j2xfN."
            confirmText="Leave Server"
            cancelText="Dismiss"
            checkboxProps={{
                label: "Don't show this again",
                checked: dismissedUnofficialGuildWarning ?? false,
                onChange: checked => settings.store.dismissedUnofficialGuildWarning = checked,
            }}
            onConfirm={() => GuildManagementActions.leaveGuild(UNOFFICIAL_GUILD_ID)}
        />
    );
}

let clicked = false;
let warnedUnofficial = false;

export default definePlugin({
    name: "EquicordHelper",
    description: "Used to provide support and fix discord caused crashes.",
    tags: ["Utility"],
    dependencies: ["MessageAccessoriesAPI"],
    authors: [
        Devs.thororen,
        Devs.nyx,
        EquicordDevs.Naibuu,
    ],
    required: true,
    settings,
    patches: [
        // Fixes Unknown Resolution/FPS Crashing
        {
            find: "Unknown resolution:",
            replacement: [
                {
                    match: /throw Error\(`Unknown resolution: \$\{(\i)\}`\)/,
                    replace: "return $1;"
                },
                {
                    match: /throw Error\(`Unknown frame rate: \$\{(\i)\}`\)/,
                    replace: "return $1;"
                }
            ]
        },
        {
            find: ".USE_OSX_NATIVE_TRAFFIC_LIGHTS",
            noWarn: IS_REPORTER,
            replacement: {
                match: /case \i\.\i\.WINDOWS:/,
                replace: 'case "WEB":'
            },
            predicate: () => IS_DISCORD_DESKTOP && Settings.nativeTitleBar,
        },
        {
            find: '"refresh-title-bar-small"',
            noWarn: IS_REPORTER,
            replacement: [
                {
                    match: /\i===\i\.\i\.WINDOWS/g,
                    replace: "false"
                },
                {
                    match: /\i===\i\.\i\.WEB/g,
                    replace: "true"
                }
            ],
            predicate: () => IS_DISCORD_DESKTOP && Settings.nativeTitleBar,
        },
        // gif-picker context menu doesnt get full context so give it
        {
            find: "renderEmptyFavorite",
            replacement: [
                {
                    match: /(?<=handleContextMenu.{0,400})gif:(\i)\}/,
                    replace: "gif:$1, ...$1}"
                }
            ]
        },
        // then use the passed full context in the context menu
        {
            find: '"gif-picker"',
            replacement: [
                {
                    match: /link:\i\.url(?=[,}])/g,
                    replace: "...arguments[0].gif,$&"
                },
            ]
        },
        {
            find: 'id:"quiet-mode"',
            replacement: {
                match: /(\i)\?(\(0,\i\.jsxs\)\(\i\.Fragment,\{children:\[.{0,150}?id:"quiet-mode".{0,200}?badge:)/,
                replace: "true?$2!$1?void 0:"
            }
        }
    ],
    renderMessageAccessory(props) {
        return (
            <>
                <PluginButtons message={props.message} />
                <PluginCards message={props.message} />
            </>
        );
    },
    flux: {
        POST_CONNECTION_OPEN() {
            if (warnedUnofficial || settings.store.dismissedUnofficialGuildWarning || !GuildStore.getGuild(UNOFFICIAL_GUILD_ID)) return;
            warnedUnofficial = true;

            openModal(props => <UnofficialGuildModal {...props} />);
        },
        async CHANNEL_SELECT({ channelId }) {
            const isSupportChannel = SUPPORT_CHANNEL_IDS.includes(channelId);
            if (!isSupportChannel) return;

            const selfId = UserStore.getCurrentUser()?.id;
            if (!selfId || isAnyPluginDev(selfId)) return;
            if (VC_SUPPORT_CHANNEL_IDS.includes(channelId) && !clicked) {
                return Alerts.show({
                    title: "Vencord Support Channel Warning",
                    body: "Before asking for help. Check updates and if this issue is actually caused by Equicord!",
                    confirmText: "Equicord Support",
                    onConfirm() {
                        NavigationRouter.transitionTo(`/channels/${GUILD_ID}/${SUPPORT_CHANNEL_ID}`);
                    },
                    cancelText: "Okay continue",
                    onCancel() {
                        clicked = true;
                    },
                });
            }
        },
    }
});
