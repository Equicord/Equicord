/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { FluxStore } from "@vencord/discord-types";
import { filters, findByCodeLazy, findStoreLazy, mapMangledModuleLazy } from "@webpack";
import { AuthenticationStore, NavigationRouter } from "@webpack/common";

import { settings } from "./constants";
import { SavedTab, Tab, TabLocation } from "./types";

interface ChannelTabsStore extends FluxStore {
    getTabs(): Tab[];
    getActiveTab(): Tab | null;
    getRecentlyClosed(): unknown[];
}

export const ChannelTabsStore: ChannelTabsStore = findStoreLazy("ChannelTabsStore");

export const TabActions: {
    openFocused(location: TabLocation, method: string): boolean;
    openInBackground(location: TabLocation, method: string): void;
    switchToTab(tabId: string, method: string): void;
    closeTab(tabId: string, source: string): void;
    reopenClosedTab(): void;
} = mapMangledModuleLazy('"reopen_closed_tab"', {
    openFocused: filters.byCode(/sourceTabId:null\},\i,\i\)/),
    openInBackground: filters.byCode("background:!0"),
    switchToTab: filters.byCode('"CHANNEL_TABS_SET_ACTIVE"'),
    closeTab: filters.byCode('"CHANNEL_TABS_CLOSE"'),
    reopenClosedTab: filters.byCode('"reopen_closed_tab"')
});

const TabLocations: { fromPath(path: string): TabLocation | null; } = mapMangledModuleLazy('"collectibles_shop",path:', {
    fromPath: filters.byCode(".params.channelId")
});

const hasRoomForTab: () => boolean = findByCodeLazy('"channel-tabs-max-tabs-reached"');

const legacyPagePaths: Record<string, string> = {
    "__quests__": "/quest-home",
    "__message-requests__": "/message-requests",
    "__friends__": "/channels/@me",
    "__shop__": "/shop",
    "__library__": "/library",
    "__discovery__": "/discovery",
    "__nitro__": "/store",
    "__icymi__": "/icymi",
    "__activity__": "/channels/@me/activity"
};

export function getSavedPath({ guildId, channelId }: SavedTab) {
    if (channelId.startsWith("/")) return channelId;
    return legacyPagePaths[channelId] ?? `/channels/${guildId || "@me"}/${channelId}`;
}

export function getSavedLocation(saved: SavedTab) {
    return TabLocations.fromPath(getSavedPath(saved));
}

export function toSavedTab(tab: TabLocation): SavedTab {
    return tab.kind === "route"
        ? { guildId: tab.routePath.match(/^\/channels\/(\d+)/)?.[1] ?? "@me", channelId: tab.routePath }
        : { guildId: tab.guildId ?? "@me", channelId: tab.channelId };
}

export function getTabPath(tab: TabLocation) {
    return getSavedPath(toSavedTab(tab));
}

export function openInTab(path: string, focus: boolean) {
    const location = TabLocations.fromPath(path);
    if (!location) return NavigationRouter.transitionTo(path);
    if (!hasRoomForTab()) return;

    if (!focus) TabActions.openInBackground(location, "context_menu");
    else if (TabActions.openFocused(location, "context_menu")) NavigationRouter.transitionTo(path);
}

let viewedBookmark: string | null = null;
let replacingPath: string | null = null;

export function getViewedBookmark() {
    return viewedBookmark;
}

export function setViewedBookmark(path: string | null) {
    if (viewedBookmark === path) return;
    viewedBookmark = path;
    ChannelTabsStore.emitChange();
}

export function staysOnViewedBookmark(location: TabLocation, isRedirect = false) {
    if (!viewedBookmark) return false;

    const path = getTabPath(location);
    if (path === viewedBookmark || isRedirect && path.startsWith(viewedBookmark)) return true;
    setViewedBookmark(null);
    return false;
}

export function openSaved(saved: SavedTab, inBackground: boolean) {
    const path = getSavedPath(saved);
    if (inBackground) return openInTab(path, false);

    const { bookmarkClickAction } = settings.store;
    if (bookmarkClickAction !== "newTab") {
        if (bookmarkClickAction === "highlight") setViewedBookmark(path);
        else replacingPath = path;
        return NavigationRouter.transitionTo(path);
    }

    const existingTab = ChannelTabsStore.getTabs().find(tab => getTabPath(tab) === path);
    if (existingTab) TabActions.switchToTab(existingTab.id, "tab_click");
    else openInTab(path, true);
}

export function getMaxTabs() {
    return settings.store.maxOpenTabs || Infinity;
}

function getServerTabs(location: TabLocation, tabs: Tab[]) {
    return settings.store.oneTabPerServer && location.kind === "channel" && location.guildId
        ? tabs.filter(tab => !tab.pinned && tab.kind === "channel" && tab.guildId === location.guildId)
        : [];
}

export function getServerTab(location: TabLocation, tabs: Tab[], activeTabId: string | null) {
    const serverTabs = getServerTabs(location, tabs);
    if (!serverTabs.some(tab => tab.id === activeTabId)) return serverTabs[0];
}

let lastNavigation = 0;

export function shouldUseOwnTab(location: TabLocation, tabs: Tab[]) {
    const { switchToExistingTab, createNewTabIfNotExists, enableRapidNavigation, rapidNavigationThreshold } = settings.store;

    const path = getTabPath(location);
    const isReplacing = path === replacingPath;
    replacingPath = null;
    if (switchToExistingTab && tabs.some(tab => getTabPath(tab) === path)) return true;
    if (isReplacing || !createNewTabIfNotExists || getServerTabs(location, tabs).length) return false;

    const now = Date.now();
    const isRapid = enableRapidNavigation && now - lastNavigation < rapidNavigationThreshold * 1000;
    lastNavigation = now;
    return !isRapid && tabs.length < getMaxTabs();
}

export function getStartupTabs(tabs: Tab[], activeTabId: string | null): [Tab[], string | null] {
    const { onStartup, tabSet } = settings.store;
    const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (onStartup === "remember" || navigation?.type === "reload") return [tabs, activeTabId];
    if (onStartup === "nothing") return [[], null];

    const startupTabs = (tabSet[AuthenticationStore.getId()] ?? []).flatMap((saved, i) => {
        const location = getSavedLocation(saved);
        return location
            ? [{ ...location, id: `startup-${i}`, pinned: !!saved.pinned, compact: !!saved.compact, entries: [location], index: 0 }]
            : [];
    });
    return [
        [...startupTabs.filter(tab => tab.pinned), ...startupTabs.filter(tab => !tab.pinned)],
        startupTabs[0]?.id ?? null
    ];
}
