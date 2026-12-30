/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import { findGroupChildrenByChildId } from "@api/ContextMenu";
import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { EyeIcon, EyeSlashIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import definePlugin, { OptionType } from "@utils/types";
import type { Channel } from "@vencord/discord-types";
import { ChannelStore, Clickable, Menu, SelectedChannelStore, Tooltip, useStateFromStores } from "@webpack/common";

const cl = classNameFactory("vc-hide-group-dms-");

const settings = definePluginSettings({
    unhideOnMessage: {
        type: OptionType.BOOLEAN,
        description: "Unhide a group when it gets a new message, like closed DMs do.",
        default: false
    },
    hiddenGroups: {
        type: OptionType.CUSTOM,
        description: "Hidden group DMs",
        default: [] as string[],
        hidden: true
    },
    showHidden: {
        type: OptionType.BOOLEAN,
        description: "Show hidden group DMs",
        default: false,
        hidden: true
    }
});

export default definePlugin({
    name: "HideGroupDMs",
    description: "Hide group DMs from your DM list without leaving them by right clicking them.",
    tags: ["Organisation", "Utility"],
    searchTerms: ["archive", "gdm", "group chat"],
    authors: [Devs.thororen],
    settings,

    patches: [
        {
            find: '"dm-quick-launcher"===',
            replacement: [
                {
                    match: /\(0,\i\.\i\)\(\[(?:\i\.\i,?){1,5}\],\(\)=>\{let \i=\i\.\i\.getPrivateChannelIds\(\);return.{0,50}?\}\)/,
                    replace: "$self.useVisibleChannelIds($&)"
                },
                {
                    match: /#{intl::DIRECT_MESSAGES}\)\}\),/,
                    replace: "$&$self.renderToggle(),"
                }
            ]
        },
        // Alt Up/Down navigation
        {
            find: ".APPLICATION_STORE&&",
            replacement: {
                match: /\i\.\i\.getPrivateChannelIds\(\)(?=,\i=__OVERLAY__)/,
                replace: "$self.getVisibleChannelIds($&)"
            }
        }
    ],

    contextMenus: {
        "gdm-context"(children, { channel }: { channel: Channel; }) {
            const hidden = settings.store.hiddenGroups.includes(channel.id);
            const icon = hidden ? EyeIcon : EyeSlashIcon;

            findGroupChildrenByChildId("leave-channel", children)?.unshift(
                <Menu.MenuItem
                    id="vc-hide-group-dm"
                    label={hidden ? "Unhide Group" : "Hide Group"}
                    icon={icon}
                    leadingAccessory={{ type: "icon", icon }}
                    action={() => {
                        if (hidden) {
                            settings.store.hiddenGroups = settings.store.hiddenGroups.filter(id => id !== channel.id);
                        } else {
                            settings.store.hiddenGroups = [...settings.store.hiddenGroups, channel.id];
                            settings.store.showHidden = false;
                        }
                    }}
                />
            );
        }
    },

    flux: {
        MESSAGE_CREATE({ channelId, optimistic }: { channelId: string; optimistic: boolean; }) {
            if (optimistic || !settings.store.unhideOnMessage || !settings.store.hiddenGroups.includes(channelId)) return;
            settings.store.hiddenGroups = settings.store.hiddenGroups.filter(id => id !== channelId);
        }
    },

    getVisibleChannelIds(channelIds: string[]) {
        const { hiddenGroups, showHidden } = settings.store;
        if (showHidden || !hiddenGroups.length) return channelIds;

        const selectedId = SelectedChannelStore.getChannelId();
        return channelIds.filter(id => id === selectedId || !hiddenGroups.includes(id));
    },

    useVisibleChannelIds(channelIds: string[]) {
        settings.use(["hiddenGroups", "showHidden"]);
        useStateFromStores([SelectedChannelStore], () => SelectedChannelStore.getChannelId());
        return this.getVisibleChannelIds(channelIds);
    },

    renderToggle: ErrorBoundary.wrap(() => {
        const { hiddenGroups, showHidden } = settings.use(["hiddenGroups", "showHidden"]);
        if (!hiddenGroups.some(id => ChannelStore.getChannel(id))) return null;

        const label = showHidden ? "Hide Hidden Groups" : "Show Hidden Groups";
        const Icon = showHidden ? EyeIcon : EyeSlashIcon;

        return (
            <Tooltip text={label}>
                {tooltipProps => (
                    <Clickable
                        {...tooltipProps}
                        className={cl("toggle")}
                        aria-label={label}
                        onClick={e => {
                            e.stopPropagation();
                            settings.store.showHidden = !showHidden;
                        }}
                    >
                        <Icon width={14} height={14} />
                    </Clickable>
                )}
            </Tooltip>
        );
    }, { noop: true })
});
