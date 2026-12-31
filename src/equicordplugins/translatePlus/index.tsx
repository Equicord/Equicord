/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2023 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import "./style.css";

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { Devs, EquicordDevs } from "@utils/constants";
import definePlugin from "@utils/types";
import { Channel } from "@vencord/discord-types";
import { ChannelStore, Menu } from "@webpack/common";

import { settings } from "./settings";
import { Accessory, handleTranslate } from "./utils/accessory";
import { Icon } from "./utils/icon";

const messageCtxPatch: NavContextMenuPatchCallback = (children, { message }) => {
    if (!message.content) return;

    const group = findGroupChildrenByChildId("copy-text", children);
    if (!group) return;

    group.splice(group.findIndex(c => c?.props?.id === "copy-text") + 1, 0, (
        <Menu.MenuItem
            id="ec-trans"
            label="Translate"
            icon={Icon}
            leadingAccessory={{ type: "icon", icon: Icon }}
            action={() => handleTranslate(message)}
        />
    ));
};

const channelCtxPatch: NavContextMenuPatchCallback = (children, { channel }: { channel?: Channel; }) => {
    const ids: string[] = settings.use(["autoChannels"]).autoChannels.match(/\d+/g) ?? [];
    if (!channel) return;

    const enabled = ids.includes(channel.id);
    const group = findGroupChildrenByChildId("mark-channel-read", children) ?? children;
    group.push(
        <Menu.MenuCheckboxItem
            id="ec-trans-auto"
            label="Auto Translate"
            checked={enabled}
            action={() => {
                settings.store.autoChannels = (enabled ? ids.filter(id => id !== channel.id) : [...ids, channel.id]).join(", ");
            }}
        />
    );
};

export default definePlugin({
    name: "Translate+",
    description: "Vencord's translate plugin but with support for artistic languages!",
    dependencies: ["MessageAccessoriesAPI", "MessagePopoverAPI"],
    tags: ["Chat", "Utility"],
    authors: [Devs.Ven, EquicordDevs.Prince527],
    settings,
    contextMenus: {
        "message": messageCtxPatch,
        "channel-context": channelCtxPatch,
        "thread-context": channelCtxPatch,
        "gdm-context": channelCtxPatch,
        "user-context"(children, props) {
            if (!props.channel?.guild_id) channelCtxPatch(children, props);
        }
    },
    renderMessageAccessory: props => <Accessory message={props.message} />,
    messagePopoverButton: {
        icon: Icon,
        render(message) {
            if (!message.content) return null;
            return {
                label: "Translate",
                icon: Icon,
                message: message,
                channel: ChannelStore.getChannel(message.channel_id),
                onClick: () => handleTranslate(message),
            };
        }
    }
});
