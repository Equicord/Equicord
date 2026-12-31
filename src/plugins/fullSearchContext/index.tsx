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

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { migratePluginSettings } from "@api/Settings";
import { AtIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { getIntlMessage, insertTextIntoChatInputBox } from "@utils/discord";
import { NoopComponent } from "@utils/react";
import definePlugin from "@utils/types";
import { Message, User } from "@vencord/discord-types";
import { extractAndLoadChunksLazy, filters, findByCodeLazy, waitFor } from "@webpack";
import { ChannelStore, ComponentDispatch, ContextMenuApi, Menu, UserStore } from "@webpack/common";

const useMessageMenu = findByCodeLazy(".MESSAGE,commandTargetId:");
const requireMessageMenu = extractAndLoadChunksLazy(['location:"right_click"', "shouldHideMediaOptions:"]);

interface CopyIdMenuItemProps {
    id: string;
    label: string;
}

let CopyIdMenuItem: (props: CopyIdMenuItemProps) => React.ReactElement | null = NoopComponent;
waitFor(filters.componentByCode('"cannot copy null text"'), m => CopyIdMenuItem = m);

function MessageMenu({ message, channel, onHeightUpdate }) {
    const canReport = message.author &&
        !(message.author.id === UserStore.getCurrentUser().id || message.author.system);

    return useMessageMenu({
        navId: "message-actions",
        ariaLabel: getIntlMessage("MESSAGE_UTILITIES_A11Y_LABEL"),

        message,
        channel,
        canReport,
        onHeightUpdate,
        onClose: () => ContextMenuApi.closeContextMenu(),

        textSelection: "",
        favoriteableType: null,
        favoriteableId: null,
        favoriteableName: null,
        itemHref: void 0,
        itemSrc: void 0,
        itemSafeSrc: void 0,
        itemTextContent: void 0,

        isFullSearchContextMenu: true
    });
}

interface MessageActionsProps {
    message: Message;
    isFullSearchContextMenu?: boolean;
}

const contextMenuPatch: NavContextMenuPatchCallback = (children, props: MessageActionsProps) => {
    if (props?.isFullSearchContextMenu == null) return;

    const group = findGroupChildrenByChildId("devmode-copy-id", children, true);
    group?.push(
        CopyIdMenuItem({ id: props.message.author.id, label: getIntlMessage("COPY_ID_AUTHOR") })
    );
};

interface UserContextProps {
    user: User;
    showMediaItems?: boolean;
}

const userContextMenuPatch: NavContextMenuPatchCallback = (children, { user, showMediaItems }: UserContextProps) => {
    if (!showMediaItems || findGroupChildrenByChildId("mention", children) || !ComponentDispatch.hasSubscribers("INSERT_TEXT")) return;

    const group = findGroupChildrenByChildId("user-profile", children);
    group?.splice(group.findIndex(c => c?.props?.id === "user-profile") + 1, 0,
        <Menu.MenuItem
            id="mention"
            label={getIntlMessage("MENTION")}
            icon={AtIcon}
            leadingAccessory={{ type: "icon", icon: AtIcon }}
            action={() => insertTextIntoChatInputBox(`<@${user.id}> `)}
        />
    );
};

migratePluginSettings("FullSearchContext", "SearchReply");
export default definePlugin({
    name: "FullSearchContext",
    description: "Makes the message context menu in message search results, pins and the inbox have all options you'd expect and adds a mention option for users in voice channels.",
    tags: ["Utility"],
    authors: [Devs.Ven, Devs.Aria],
    isModified: true,

    patches: [
        {
            find: "search-result-${",
            replacement: {
                match: /this(?=\.handleContextMenu\(\i,\i\))/,
                replace: "$self"
            }
        },
        {
            find: '"Channel Pins"',
            replacement: {
                match: /(?<=className:\i\.\i,)message:(\i),channel:\i,(?=onKeyDown:)/,
                replace: "$&onContextMenu:vcEvent=>$self.handleContextMenu(vcEvent,$1),"
            }
        },
        {
            find: ".deleteRecentMention(",
            replacement: {
                match: /message:(\i(?:\.message)?),channel:\i,(?=className:\i\.\i,)/g,
                replace: "$&onContextMenu:vcEvent=>$self.handleContextMenu(vcEvent,$1),"
            }
        }
    ],

    handleContextMenu(event: React.MouseEvent, message: Message) {
        const channel = ChannelStore.getChannel(message.channel_id);
        if (!channel) return;

        event.stopPropagation();

        ContextMenuApi.openContextMenuLazy(event, async () => {
            await requireMessageMenu();

            return contextMenuProps =>
                <MessageMenu
                    message={message}
                    channel={channel}
                    onHeightUpdate={contextMenuProps.onHeightUpdate}
                />;
        });
    },

    contextMenus: {
        "message-actions": contextMenuPatch,
        "user-context": userContextMenuPatch
    }
});
