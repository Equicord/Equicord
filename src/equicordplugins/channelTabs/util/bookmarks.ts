/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelStore, useCallback, UserStore } from "@webpack/common";

import { bookmarkFolderColors, logger, settings } from "./constants";
import { getSavedLocation, getSavedPath } from "./tabs";
import { Bookmark, BookmarkFolder, BookmarkPosition, Bookmarks, UseBookmark, UseBookmarkMethods } from "./types";

export function isBookmarkFolder(bookmark: Bookmark | BookmarkFolder): bookmark is BookmarkFolder {
    return "bookmarks" in bookmark;
}

export function bookmarkPlaceholderName(bookmark: Omit<Bookmark | BookmarkFolder, "name">) {
    if (isBookmarkFolder(bookmark as Bookmark | BookmarkFolder)) return "Folder";

    const location = getSavedLocation(bookmark as Bookmark);
    if (location?.kind === "route") return location.routeLabel;

    const channel = ChannelStore.getChannel((bookmark as Bookmark).channelId);

    if (!channel) return "Bookmark";
    if (channel.name) return `#${channel.name}`;
    if (channel.recipients) return UserStore.getUser(channel.recipients?.[0])?.username
        ?? "Unknown User";
    return "Bookmark";
}

export function findBookmark(bookmarks: Bookmarks, path: string): BookmarkPosition | undefined {
    for (const [index, bookmark] of bookmarks.entries()) {
        if (isBookmarkFolder(bookmark)) {
            const childIndex = bookmark.bookmarks.findIndex(b => getSavedPath(b) === path);
            if (childIndex !== -1) return { index: childIndex, folderIndex: index };
        }
        else if (getSavedPath(bookmark) === path) return { index };
    }
}

export function useBookmarks(userId: string): UseBookmark {
    settings.use(["bookmarks"]);
    const bookmarks: { [k: string]: Bookmarks; } = { ...settings.plain.bookmarks };
    bookmarks[userId] ??= [];

    const setBookmarks = useCallback((bookmarks: { [k: string]: Bookmarks; }) => {
        settings.store.bookmarks = bookmarks;
    }, []);

    const getList = (folderIndex?: number) => folderIndex === undefined
        ? bookmarks[userId]
        : (bookmarks[userId][folderIndex] as BookmarkFolder).bookmarks;

    const methods = {
        addBookmark: (bookmark, folderIndex) => {
            if (!bookmarks) return;

            if (typeof folderIndex === "number" && !(isBookmarkFolder(bookmarks[userId][folderIndex])))
                return logger.error("Attempted to add bookmark to non-folder " + folderIndex, bookmarks);

            const name = bookmark.name ?? bookmarkPlaceholderName(bookmark);
            if (typeof folderIndex === "number")
                (bookmarks[userId][folderIndex] as BookmarkFolder).bookmarks.push({ ...bookmark, name });
            else bookmarks[userId].push({ ...bookmark, name });

            setBookmarks({
                ...bookmarks
            });
        },
        addFolder(name, iconColor, iconName) {
            if (!bookmarks) return;
            const length = bookmarks[userId].push({
                name: name?.trim() || "Folder",
                iconColor: iconColor ?? bookmarkFolderColors.Black,
                iconName,
                bookmarks: []
            });

            setBookmarks({
                ...bookmarks
            });
            return length - 1;
        },
        editBookmark(index, newBookmark, folderIndex) {
            if (!bookmarks) return;
            Object.entries(newBookmark).forEach(([k, v]) => {
                getList(folderIndex)[index][k] = v;
            });
            setBookmarks({
                ...bookmarks
            });
        },
        deleteBookmark(index, folderIndex) {
            if (!bookmarks) return;

            if (typeof folderIndex === "number") {
                const folder = bookmarks[userId][folderIndex];
                if (!isBookmarkFolder(folder))
                    return logger.error("Attempted to delete bookmark from non-folder " + folderIndex, bookmarks);

                if (index < 0 || index > (folder.bookmarks.length - 1))
                    return logger.error("Attempted to delete bookmark at index " + index, bookmarks);

                folder.bookmarks.splice(index, 1);
            } else {
                if (index < 0 || index > (bookmarks[userId].length - 1))
                    return logger.error("Attempted to delete bookmark at index " + index, bookmarks);

                bookmarks[userId].splice(index, 1);
            }

            setBookmarks({
                ...bookmarks
            });
        },
        moveBookmark(from, to) {
            const source = getList(from.folderIndex);
            const target = getList(to.folderIndex);
            const [bookmark] = source.splice(from.index, 1);
            target.splice(source === target && from.index < to.index ? to.index - 1 : to.index, 0, bookmark);

            setBookmarks({
                ...bookmarks
            });
        }
    } as UseBookmarkMethods;

    return [bookmarks[userId], methods];
}
