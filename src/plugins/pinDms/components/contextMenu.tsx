/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { ChevronSmallDownIcon, ChevronSmallUpIcon, PinIcon, PlusIcon } from "@components/Icons";
import { PinOrder, settings } from "@plugins/pinDms";
import { addChannelToCategory, currentUserCategories, getChannelList, moveChannel, removeChannelFromCategory } from "@plugins/pinDms/data";
import { ChannelStore, Menu, PrivateChannelSortStore } from "@webpack/common";

import { openCategoryModal } from "./CreateCategoryModal";

function createPinMenuItem(channelId: string) {
    const categoryIndex = currentUserCategories.findIndex(c => c.channels.includes(channelId));
    const category = currentUserCategories[categoryIndex];

    const channels = category && settings.store.pinOrder === PinOrder.Custom
        ? getChannelList(PrivateChannelSortStore.getPrivateChannelIds()).pinnedChannelIds[categoryIndex] ?? []
        : [];
    const index = channels.indexOf(channelId);
    const previous = channels[index - 1];
    const next = index === -1 ? undefined : channels[index + 1];

    return (
        <Menu.MenuItem
            id="vc-pin-dm"
            label="Pin DMs"
            icon={PinIcon}
            leadingAccessory={{ type: "icon", icon: PinIcon }}
        >

            {!category && (
                <>
                    <Menu.MenuItem
                        id="vc-add-category"
                        label="Add Category"
                        icon={PlusIcon}
                        leadingAccessory={{ type: "icon", icon: PlusIcon }}
                        color="brand"
                        action={() => openCategoryModal(null, channelId)}
                    />
                    {currentUserCategories.length > 0 && <Menu.MenuSeparator />}

                    {
                        currentUserCategories.map(category => (
                            <Menu.MenuItem
                                key={category.id}
                                id={`pin-category-${category.id}`}
                                label={category.name}
                                action={() => addChannelToCategory(channelId, category.id)}
                            />
                        ))
                    }
                </>
            )}

            {category && (
                <>
                    <Menu.MenuItem
                        id="vc-unpin-dm"
                        label="Unpin DM"
                        icon={PinIcon}
                        leadingAccessory={{ type: "icon", icon: PinIcon }}
                        color="danger"
                        action={() => removeChannelFromCategory(channelId)}
                    />

                    {
                        previous && (
                            <Menu.MenuItem
                                id="move-up"
                                label="Move Up"
                                icon={ChevronSmallUpIcon}
                                leadingAccessory={{ type: "icon", icon: ChevronSmallUpIcon }}
                                action={() => moveChannel(category, channelId, previous)}
                            />
                        )
                    }

                    {
                        next && (
                            <Menu.MenuItem
                                id="move-down"
                                label="Move Down"
                                icon={ChevronSmallDownIcon}
                                leadingAccessory={{ type: "icon", icon: ChevronSmallDownIcon }}
                                action={() => moveChannel(category, channelId, next)}
                            />
                        )
                    }
                </>
            )}

        </Menu.MenuItem>
    );
}

const GroupDMContext: NavContextMenuPatchCallback = (children, props) => {
    const container = findGroupChildrenByChildId("leave-channel", children);
    container?.unshift(createPinMenuItem(props.channel.id));
};

const UserContext: NavContextMenuPatchCallback = (children, props) => {
    const container = findGroupChildrenByChildId("close-dm", children);
    if (container) {
        const idx = container.findIndex(c => c?.props?.id === "close-dm");
        container.splice(idx, 0, createPinMenuItem(props.channel.id));
        return;
    }

    const channelId = ChannelStore.getDMFromUserId(props.user.id);
    const group = findGroupChildrenByChildId("message-user", children);
    if (channelId && group) {
        const idx = group.findIndex(c => c?.props?.id === "message-user");
        group.splice(idx + 1, 0, createPinMenuItem(channelId));
    }
};

export const contextMenus = {
    "gdm-context": GroupDMContext,
    "user-context": UserContext
};
