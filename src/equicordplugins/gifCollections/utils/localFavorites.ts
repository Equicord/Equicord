/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { DataStore } from "@api/index";
import { FavoriteGif } from "@equicordplugins/gifCollections/types";
import { GIFPickerViewStore, lodash, showToast, useMemo, useStateFromStores } from "@webpack/common";

import { batchRefreshAttachmentUrls, isCdnUrlExpired } from "./refreshUrl";

const DATA_FAVORITES_NAME = "gif-collections-favorites";

export let localFavorites: Record<string, FavoriteGif> = {};

export async function loadLocalFavorites() {
    localFavorites = (await DataStore.get<Record<string, FavoriteGif>>(DATA_FAVORITES_NAME)) ?? {};
}

export async function saveLocalFavorites(favorites: Record<string, FavoriteGif>) {
    localFavorites = favorites;
    GIFPickerViewStore.emitChange();
    await DataStore.set(DATA_FAVORITES_NAME, favorites);
}

export function useFavorites(favorites: Record<string, FavoriteGif>) {
    const local = useStateFromStores([GIFPickerViewStore], () => localFavorites);
    return useMemo(() => ({ ...local, ...favorites }), [local, favorites]);
}

export function addLocalFavorite(url: string, gif: FavoriteGif) {
    // FavoriteAnything stores files without a format and only lists them from Discord's settings
    if (!gif.format) return false;

    void saveLocalFavorites({ ...localFavorites, [url]: gif });
    showToast({ text: "Discord's favorite limit is reached, saved on this device instead", variant: "success", duration: 3000, position: "bottom" });
    return true;
}

export function removeLocalFavorite(url: string) {
    if (!(url in localFavorites)) return false;

    const favorites = { ...localFavorites };
    delete favorites[url];
    void saveLocalFavorites(favorites);
    return true;
}

export function setLocalFavoriteCategory(url: string, categoryId: string, add: boolean) {
    const gif = localFavorites[url];
    if (gif) {
        const categoryIds = gif.categoryIds.filter(id => id !== categoryId);
        if (add) categoryIds.push(categoryId);
        void saveLocalFavorites({ ...localFavorites, [url]: { ...gif, categoryIds } });
    }
    return false;
}

export async function refreshLocalFavorites() {
    const expired = Object.values(localFavorites).map(g => g.src).filter(src => isCdnUrlExpired(src));
    if (!expired.length) return;

    const refreshed: Record<string, string> = {};
    for (let i = 0; i < expired.length; i += 50) {
        Object.assign(refreshed, await batchRefreshAttachmentUrls(expired.slice(i, i + 50)));
    }

    await saveLocalFavorites(lodash.mapValues(localFavorites, gif => {
        if (!refreshed[gif.src]) return gif;

        const src = new URL(gif.src);
        new URL(refreshed[gif.src]).searchParams.forEach((value, key) => src.searchParams.set(key, value));
        return { ...gif, src: src.href };
    }));
}
