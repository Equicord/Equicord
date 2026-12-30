/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings, migratePluginSetting } from "@api/Settings";
import { StartupTabs } from "@equicordplugins/channelTabs/components/ChannelTabsContainer";
import { classNameFactory } from "@utils/css";
import { Logger } from "@utils/Logger";
import { makeRange, OptionType } from "@utils/types";

import { Bookmarks, SavedTab } from "./types";

migratePluginSetting("ChannelTabs", "bookmarkBarPosition", "tabBarPosition");
migratePluginSetting("ChannelTabs", "bookmarksOpenInNewTab", "bookmarksIndependentFromTabs");
migratePluginSetting("ChannelTabs", "widerBookmarks", "widerTabsAndBookmarks");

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
    bookmarks: {
        type: OptionType.CUSTOM,
        description: "Saved bookmarks per account",
        default: {} as Record<string, Bookmarks>,
        hidden: true
    },
    showBookmarkBar: {
        description: "Show the bookmark bar",
        type: OptionType.BOOLEAN,
        default: true
    },
    bookmarkBarPosition: {
        type: OptionType.SELECT,
        description: "Where to show the bookmark bar",
        options: [
            { label: "Top", value: "top", default: true },
            { label: "Bottom", value: "bottom" }
        ]
    },
    bookmarksOpenInNewTab: {
        type: OptionType.BOOLEAN,
        description: "Open bookmarks in their own tab instead of replacing the current one",
        default: true
    },
    widerBookmarks: {
        description: "Extend the length of bookmarks for larger monitors",
        type: OptionType.BOOLEAN,
        default: false
    },
    bookmarkNotificationDot: {
        description: "Show notification dot for bookmarks",
        type: OptionType.BOOLEAN,
        default: true
    },
    persistUnreadCountFallback: {
        description: "Persist unread badge fallbacks across reloads for tabs and bookmarks",
        type: OptionType.BOOLEAN,
        default: true
    },
    showStatusIndicators: {
        description: "Show status indicators for DM's",
        type: OptionType.BOOLEAN,
        default: true
    },
    tabWidthScale: {
        type: OptionType.SLIDER,
        description: "Tab and bookmark width (percentage)",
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
