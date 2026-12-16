/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import ErrorBoundary from "@components/ErrorBoundary";
import { EquicordDevs } from "@utils/constants";
import definePlugin from "@utils/types";
import type { Message } from "@vencord/discord-types";
import { Menu, React, SelectedChannelStore } from "@webpack/common";

import { openHiddenManagerModal } from "./HiddenManagerModal";
import { hideController } from "./hideStore";
import { MultiSelectOverlay } from "./MultiSelectBar";
import { registerHideSettingsCallbacks, settings } from "./settings";
import managedStyle from "./style.css?managed";

function HideEyeIcon() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path
                d="M3 3l18 18M10.58 10.58A3 3 0 0 0 13.42 13.42M9.88 5.09A10.94 10.94 0 0 1 12 4.9c6.5 0 10 7.1 10 7.1a18.5 18.5 0 0 1-3.16 4.19M6.61 6.61A18.4 18.4 0 0 0 2 12s3.5 7.1 10 7.1a10.7 10.7 0 0 0 4.39-.93"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function MultiSelectIcon() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path
                d="M9 6h11M9 12h11M9 18h11M4 6l1.5 1.5L7.5 5M4 12l1.5 1.5L7.5 11M4 18l1.5 1.5L7.5 17"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function HiddenListIcon() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path
                d="M4 6h16M4 12h16M4 18h10"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

const messageContextMenuPatch: NavContextMenuPatchCallback = (children, { message, channel }) => {
    if (!message?.id) return;
    const chId = message.channel_id || channel?.id || SelectedChannelStore.getChannelId() || "";
    const hiddenCount = hideController.getHiddenCount();
    const peekOn = hideController.isPeekMode();

    const hideItems = [
        <Menu.MenuItem
            key="hm-hide-one"
            id="hm-hide-one"
            label="Hide Message (Me Only)"
            color="danger"
            icon={HideEyeIcon}
            action={() => hideController.hideSingleMessage(message, chId)}
        />,
        <Menu.MenuItem
            key="hm-multi-select"
            id="hm-multi-select"
            label="Select Multiple to Hide"
            icon={MultiSelectIcon}
            action={() => hideController.startSelectWithMessage(chId, message.id)}
        />,
        <Menu.MenuItem
            key="hm-hidden-submenu"
            id="hm-hidden-submenu"
            label={`Hidden Messages (${hiddenCount})`}
            icon={HiddenListIcon}
        >
            <Menu.MenuItem
                id="hm-open-manager"
                label={`Open Hidden List (${hiddenCount})`}
                action={() => openHiddenManagerModal()}
            />
            <Menu.MenuCheckboxItem
                id="hm-toggle-peek"
                label="Peek Hidden Messages"
                checked={peekOn}
                action={() => hideController.togglePeekMode()}
            />
            {hideController.canUndoLastHide() && (
                <Menu.MenuItem
                    id="hm-undo-last"
                    label="Undo Last Hide"
                    action={() => hideController.undoLastHide()}
                />
            )}
            <Menu.MenuSeparator />
            {chId && (
                <Menu.MenuItem
                    id="hm-restore-chat"
                    label="Restore Hidden in This Chat"
                    action={() => hideController.restoreChannel(chId)}
                />
            )}
            <Menu.MenuItem
                id="hm-restore-all"
                label="Restore All Hidden"
                color="danger"
                action={() => { hideController.restoreAll(); }}
            />
        </Menu.MenuItem>,
    ];

    const deleteGroup = findGroupChildrenByChildId("delete", children);
    if (deleteGroup) {
        const idx = deleteGroup.findIndex((c: any) => c?.props?.id === "delete");
        if (idx !== -1) {
            deleteGroup.splice(idx + 1, 0, ...hideItems);
        } else {
            deleteGroup.push(...hideItems);
        }
        return;
    }

    const fallbackGroup =
        findGroupChildrenByChildId("copy-link", children) ??
        findGroupChildrenByChildId("mark-unread", children) ??
        findGroupChildrenByChildId("reply", children);

    if (fallbackGroup) {
        fallbackGroup.push(<Menu.MenuSeparator key="hm-sep" />, ...hideItems);
    } else {
        children.push(<Menu.MenuSeparator key="hm-sep" />, ...hideItems);
    }
};

export default definePlugin({
    name: "LocalHideMessages",
    description: "Hide single or multiple messages locally from your view only while keeping them visible to everyone else, with Shift+Click multi-select and full restore manager.",
    authors: [EquicordDevs.Abodahem5],
    tags: ["Chat", "Utility", "Privacy"],
    settings,
    managedStyle,

    patches: [
        {
            // Patch the message <li> props cleanly while preserving compatibility with MessageLogger
            find: "Message must not be a thread starter message",
            replacement: {
                match: /\)\("li",\{(.+?),className:/,
                replace: ')("li",{$1,onClickCapture:$self.getMessageClickHandler(arguments[0]?.message),className:$self.getMessageClassName(arguments[0]?.message)+'
            }
        },
        {
            // Mount the React Portal overlay only while Multi-Select mode is active (renders null otherwise)
            find: "#{intl::USER_PROFILE_ACCOUNT_POPOUT_BUTTON_A11Y_LABEL}",
            replacement: {
                match: /children:\[(?=(?:(?!children:\[).){0,700}?accountContainerRef)/,
                replace: "children:[$self.MultiSelectOverlay(),"
            }
        }
    ],

    contextMenus: {
        "message": messageContextMenuPatch,
        "message-actions": messageContextMenuPatch,
    },

    getMessageClassName(message?: Message | null): string {
        return hideController.getMessageClassName(message);
    },

    getMessageClickHandler(message?: Message | null) {
        return hideController.getMessageClickHandler(message);
    },

    MultiSelectOverlay: ErrorBoundary.wrap(MultiSelectOverlay, { noop: true }),

    start() {
        registerHideSettingsCallbacks({
            onOpenManager: () => openHiddenManagerModal(),
            onRestoreAll: () => hideController.restoreAll(),
        });
        void hideController.start();
    },

    stop() {
        hideController.stop();
    },
});
