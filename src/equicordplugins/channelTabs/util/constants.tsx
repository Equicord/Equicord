/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { BookmarkBarKeybind, SettingsGroup, StartupTabs } from "@equicordplugins/channelTabs/components/ChannelTabsContainer";
import { IS_MAC } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import { Logger } from "@utils/Logger";
import { makeRange, OptionType } from "@utils/types";

import { Bookmarks, SavedTab } from "./types";

export const cl = classNameFactory("vc-channeltabs-");
export const logger = new Logger("ChannelTabs");

export const bookmarkFolderColors = {
    Red: "#f23f42",
    Blue: "#0052b6",
    Yellow: "#f0b132",
    Green: "#24934f",
    Black: "#000",
    White: "#fff",
    Orange: "#e67e22",
    Pink: "#ff73fa"
} as const;

export const settings = definePluginSettings({
    startupGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="startup" name="Startup" />
    },
    onStartup: {
        type: OptionType.SELECT,
        description: "On startup",
        options: [{
            label: "Start with a single tab",
            value: "nothing"
        }, {
            label: "Remember tabs from last session",
            value: "remember",
            default: true
        }, {
            label: "Open on a specific set of tabs",
            value: "preset"
        }],
    },
    tabSet: {
        component: StartupTabs,
        type: OptionType.COMPONENT,
        default: {} as Record<string, SavedTab[]>
    },
    bookmarksGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="bookmarks" name="Bookmarks" />
    },
    bookmarks: {
        type: OptionType.CUSTOM,
        description: "Saved bookmarks per account",
        default: {} as Record<string, Bookmarks>,
        hidden: true
    },
    showBookmarkBar: {
        description: "Show a bookmark bar",
        type: OptionType.BOOLEAN,
        default: true
    },
    bookmarkBarKeybind: {
        type: OptionType.COMPONENT,
        component: BookmarkBarKeybind,
        default: IS_MAC ? ["meta", "ctrl", "b"] : ["ctrl", "alt", "b"]
    },
    bookmarkBarPosition: {
        type: OptionType.SELECT,
        description: "Where to show the bookmark bar",
        options: [
            { label: "Top", value: "top", default: true },
            { label: "Bottom", value: "bottom" }
        ]
    },
    bookmarkFolderDropdown: {
        description: "Open folders on the bookmark bar as a dropdown that closes once you pick a bookmark",
        type: OptionType.BOOLEAN,
        default: false
    },
    showBookmarks: {
        description: "Show the bookmarks button in the header bar. It bookmarks the current page when the bookmark bar is on and opens your bookmarks when it is off",
        type: OptionType.BOOLEAN,
        default: true
    },
    bookmarkClickAction: {
        type: OptionType.SELECT,
        description: "What clicking a bookmark does",
        options: [
            { label: "Replace the current tab", value: "replace", default: true },
            { label: "Open a new tab", value: "newTab" },
            { label: "Highlight the bookmark and leave your tabs alone", value: "highlight" }
        ]
    },
    bookmarkNotificationDot: {
        description: "Show unread badges on bookmarks",
        type: OptionType.BOOLEAN,
        default: true
    },
    appearanceGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="appearance" name="Tab appearance" />
    },
    tabWidthScale: {
        type: OptionType.SLIDER,
        description: "Tab width (percentage)",
        markers: [50, 75, 100, 125, 150, 175, 200],
        default: 100,
        stickToMarkers: false
    },
    showTabNumbers: {
        type: OptionType.BOOLEAN,
        description: "Show the number used by the jump to tab shortcut on each tab",
        default: false
    },
    tabNumberPosition: {
        type: OptionType.SELECT,
        description: "Where to display the numbered badge on tabs",
        options: [
            { label: "Left side (before icon)", value: "left", default: true },
            { label: "Right side (after content)", value: "right" }
        ]
    },
    showStatusIndicators: {
        description: "Show status indicators for DM's",
        type: OptionType.BOOLEAN,
        default: true
    },
    persistUnreadCountFallback: {
        description: "Persist unread badge fallbacks across reloads for tabs and bookmarks",
        type: OptionType.BOOLEAN,
        default: true
    },
    openNewTabsInCompactMode: {
        type: OptionType.BOOLEAN,
        description: "Open all newly created tabs in compact mode by default",
        default: false
    },
    compactAutoExpandSelected: {
        type: OptionType.BOOLEAN,
        description: "Automatically expand compact tabs when selected to show the full channel name",
        default: true
    },
    compactAutoExpandOnHover: {
        type: OptionType.BOOLEAN,
        description: "Automatically expand compact tabs on hover to show the full channel name",
        default: true
    },
    navigationGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="navigation" name="Opening tabs" />
    },
    openInNewTabAutoSwitch: {
        type: OptionType.BOOLEAN,
        description: "Automatically switch to new tabs opened from 'Open in New Tab' context menu",
        default: true
    },
    switchToExistingTab: {
        type: OptionType.BOOLEAN,
        description: "Switch to tab if it already exists for the channel you're navigating to",
        default: false
    },
    createNewTabIfNotExists: {
        type: OptionType.BOOLEAN,
        description: "Create a new tab if one doesn't exist for the channel you're navigating to",
        default: false
    },
    enableRapidNavigation: {
        type: OptionType.BOOLEAN,
        description: "Replace the current tab instead of creating new ones when quickly navigating between channels",
        default: false
    },
    rapidNavigationThreshold: {
        type: OptionType.SLIDER,
        description: "Time window (in seconds) for rapid navigation",
        markers: [1, 2, 3, 5, 10, 20, 30, 40, 50, 60],
        default: 3,
        stickToMarkers: false
    },
    oneTabPerServer: {
        type: OptionType.BOOLEAN,
        description: "Limit to one tab per server, so opening a new channel in that server will use the existing tab",
        default: false
    },
    maxOpenTabs: {
        type: OptionType.SLIDER,
        description: "Maximum number of open tabs (0 = unlimited)",
        markers: makeRange(0, 20, 1),
        default: 0,
        stickToMarkers: true
    }
});
