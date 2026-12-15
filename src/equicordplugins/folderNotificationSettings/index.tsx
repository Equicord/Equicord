/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { EquicordDevs } from "@utils/constants";
import definePlugin from "@utils/types";
import { GuildFolder } from "@vencord/discord-types";
import { UserNotificationSetting } from "@vencord/discord-types/enums";
import { findByPropsLazy } from "@webpack";
import { Menu, showToast, SortedGuildStore, UserGuildSettingsStore, useStateFromStores } from "@webpack/common";

const { updateGuildNotificationSettings } = findByPropsLazy("updateGuildNotificationSettings");

const muteFolder = (muteValue: boolean, folder: GuildFolder) => {
    let guildsMuted = 0;
    folder.guildIds.forEach(guildId => {
        if (UserGuildSettingsStore.isMuted(guildId) !== muteValue) {
            updateGuildNotificationSettings(guildId, { muted: muteValue });
            guildsMuted += 1;
        }
    });
    showToast({
        text: `${muteValue ? "Muted" : "Unmuted"} ${guildsMuted} servers in ${folder.folderName ?? "1 folder"}`,
        variant: guildsMuted > 0 ? "success" : "default"
    });
};

const notificationLabels = {
    [UserNotificationSetting.ALL_MESSAGES]: "All Messages",
    [UserNotificationSetting.ONLY_MENTIONS]: "Only @mentions",
    [UserNotificationSetting.NO_MESSAGES]: "Nothing"
};

const notificationSettingsContext: NavContextMenuPatchCallback = (children, { folderId }: { folderId?: number; }) => {
    if (folderId) {
        const folder: GuildFolder = SortedGuildStore.getGuildFolderById(folderId);

        children.push(
            <Menu.MenuSeparator />,
        );
        if (folder.guildIds.find(guildId => !UserGuildSettingsStore.isMuted(guildId))) {
            children.push(
                <Menu.MenuItem
                    id="vc-folderNotifications-muteFolder"
                    label="Mute Folder"
                    action={() => { muteFolder(true, folder); }}
                />
            );
        }
        if (folder.guildIds.find(guildId => UserGuildSettingsStore.isMuted(guildId))) {
            children.push(
                <Menu.MenuItem
                    id="vc-folderNotifications-unmuteFolder"
                    label="Unmute Folder"
                    action={() => { muteFolder(false, folder); }}
                />
            );
        }

        const folderSettings = useStateFromStores([SortedGuildStore, UserGuildSettingsStore], () => {
            const ids: string[] = SortedGuildStore.getGuildFolderById(folderId)?.guildIds;

            const first = {
                notifSetting: UserGuildSettingsStore.getMessageNotifications(ids[0]),
                suppressEveryone: UserGuildSettingsStore.isSuppressEveryoneEnabled(ids[0]),
                suppressRoles: UserGuildSettingsStore.isSuppressRolesEnabled(ids[0])
            };

            const notifSetting = ids.every(id => UserGuildSettingsStore.getMessageNotifications(id) === first.notifSetting)
                ? first.notifSetting
                : undefined;
            const suppressEveryone = ids.every(id => UserGuildSettingsStore.isSuppressEveryoneEnabled(id) === first.suppressEveryone)
                ? first.suppressEveryone
                : false;
            const suppressRoles = ids.every(id => UserGuildSettingsStore.isSuppressRolesEnabled(id) === first.suppressRoles)
                ? first.suppressRoles
                : false;

            return {
                notifSetting: notifSetting,
                suppressEveryone: suppressEveryone,
                suppressRoles: suppressRoles
            };
        },
            [folderId]
        );

        const changeNotifSetting = (target: UserNotificationSetting) => {
            let guildsChanged = 0;
            folder.guildIds.forEach(guildId => {
                if (UserGuildSettingsStore.getMessageNotifications(guildId) !== target) {
                    updateGuildNotificationSettings(guildId, { message_notifications: target });
                    guildsChanged += 1;
                }
            });
            showToast({
                text: `Updated notification settings for ${guildsChanged} servers in ${folder.folderName ?? "1 folder"}`,
                variant: guildsChanged > 0 ? "success" : "default"
            });
        };

        const toggleSuppression = (type: "everyone" | "role") => {
            const toChange = folder.guildIds.filter(id => type === "everyone"
                ? UserGuildSettingsStore.isSuppressEveryoneEnabled(id) === folderSettings.suppressEveryone
                : UserGuildSettingsStore.isSuppressRolesEnabled(id) === folderSettings.suppressRoles
            );
            const update = type === "everyone"
                ? { suppress_everyone: !folderSettings.suppressEveryone }
                : { suppress_roles: !folderSettings.suppressRoles };

            toChange.forEach(id => { updateGuildNotificationSettings(id, update); });

            showToast({
                text: `Updated suppression settings for ${toChange.length} servers in ${folder.folderName ?? "1 folder"}`,
                variant: toChange.length > 0 ? "success" : "default"
            });
        };


        children.push(
            <Menu.MenuItem
                id="vc-folderNotifications-notificationSettings"
                label="Notification Settings"
                subtext={folderSettings.notifSetting === undefined ? "Mixed" : notificationLabels[folderSettings.notifSetting]}>
                <Menu.MenuRadioItem
                    id="vc-folderNotifications-allMessages"
                    group="notificationType"
                    label={notificationLabels[0]}
                    checked={folderSettings.notifSetting === UserNotificationSetting.ALL_MESSAGES}
                    action={() => changeNotifSetting(UserNotificationSetting.ALL_MESSAGES)} />
                <Menu.MenuRadioItem
                    id="vc-folderNotifications-onlyMentions"
                    group="notificationType"
                    label={notificationLabels[1]}
                    checked={folderSettings.notifSetting === UserNotificationSetting.ONLY_MENTIONS}
                    action={() => changeNotifSetting(UserNotificationSetting.ONLY_MENTIONS)} />
                <Menu.MenuRadioItem
                    id="vc-folderNotifications-nothing"
                    group="notificationType"
                    label={notificationLabels[2]}
                    checked={folderSettings.notifSetting === UserNotificationSetting.NO_MESSAGES}
                    action={() => changeNotifSetting(UserNotificationSetting.NO_MESSAGES)} />

                <Menu.MenuSeparator />

                <Menu.MenuCheckboxItem
                    id="vc-folderNotifications-suppressEveryone"
                    label="Suppress @everyone and @here"
                    checked={folderSettings.suppressEveryone}
                    action={() => toggleSuppression("everyone")}
                />
                <Menu.MenuCheckboxItem
                    id="vc-folderNotifications-suppressRoleMentions"
                    label="Suppress @role mentions"
                    checked={folderSettings.suppressRoles}
                    action={() => toggleSuppression("role")}
                />
            </Menu.MenuItem>
        );
    }
};


export default definePlugin({
    name: "FolderNotificationSettings",
    description: "Adds notification settings to folders for bulk changes",
    authors: [EquicordDevs.rusk],

    contextMenus: {
        "guild-context": notificationSettingsContext,
    }
});
