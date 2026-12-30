/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface SavedTab {
    guildId: string;
    channelId: string;
    pinned?: boolean;
    compact?: boolean;
}

export type TabLocation =
    | { kind: "channel"; channelId: string; guildId: string | null; }
    | { kind: "route"; routePath: string; routeLabel: string; };

export type Tab = TabLocation & {
    id: string;
    pinned: boolean;
    compact?: boolean;
    entries: TabLocation[];
    index: number;
};

export interface Bookmark {
    channelId: string;
    guildId: string;
    name: string;
}
export interface BookmarkFolder {
    bookmarks: Bookmark[];
    name: string;
    iconColor: string;
    iconName?: string;
}
export interface BookmarkPosition {
    index: number;
    folderIndex?: number;
}
export interface BookmarkProps extends BookmarkPosition {
    bookmark: Bookmark | BookmarkFolder;
    bookmarks: Bookmarks;
    methods: UseBookmarkMethods;
}
export type Bookmarks = (Bookmark | BookmarkFolder)[];
export type UseBookmarkMethods = {
    addBookmark: (bookmark: Omit<Bookmark, "name"> & { name?: string; }, folderIndex?: number) => void;
    addFolder: (name?: string, iconColor?: string, iconName?: string) => number;
    deleteBookmark: (index: number, folderIndex?: number) => void;
    editBookmark: (index: number, bookmark: Partial<Bookmark | BookmarkFolder>, folderIndex?: number) => void;
    moveBookmark: (from: BookmarkPosition, to: BookmarkPosition) => void;
};
export type UseBookmark = [Bookmarks | undefined, UseBookmarkMethods];
