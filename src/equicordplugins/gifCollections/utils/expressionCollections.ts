/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { DataStore } from "@api/index";
import { isNonNullish } from "@utils/guards";
import { CustomEmoji, Guild, Sticker, UnicodeEmoji } from "@vencord/discord-types";
import { findByPropsLazy } from "@webpack";
import { EmojiStore, IconUtils, lodash, SnowflakeUtils, StickersStore, useMemo, UserSettingsActionCreators, useStateFromStores } from "@webpack/common";

const DATA_EXPRESSIONS_NAME = "gif-collections-expressions";
const UnicodeEmojis: { getByName(name: string): UnicodeEmoji | undefined; } = findByPropsLazy("convertNameToSurrogate", "getByName");

export type ExpressionType = "emoji" | "sticker";

export interface ExpressionCollection {
    id: string;
    name: string;
    items: string[];
}

interface ExpressionLayout {
    collections: ExpressionCollection[];
    servers: string[];
}

export interface EmojiPack {
    id: string;
    name: string;
    emojis: { id: string; }[];
    representativeEmojiId?: string;
    src?: string;
    isCollection?: boolean;
}

export interface PickerCategory {
    type: string;
    id?: string;
    name?: string;
    guild?: Guild;
    pack?: EmojiPack;
    emojis?: unknown[];
    stickers?: Sticker[];
    isCollection?: boolean;
}

export let layouts: Record<ExpressionType, ExpressionLayout> = {
    emoji: { collections: [], servers: [] },
    sticker: { collections: [], servers: [] },
};

export async function loadExpressionLayouts() {
    layouts = { ...layouts, ...await DataStore.get<typeof layouts>(DATA_EXPRESSIONS_NAME) };
}

export async function saveExpressionLayouts(newLayouts: typeof layouts) {
    layouts = newLayouts;
    EmojiStore.emitChange();
    StickersStore.emitChange();
    await DataStore.set(DATA_EXPRESSIONS_NAME, layouts);
}

const saveLayout = (type: ExpressionType, layout: Partial<ExpressionLayout>) =>
    saveExpressionLayouts({ ...layouts, [type]: { ...layouts[type], ...layout } });

export const useExpressionLayout = (type: ExpressionType) =>
    useStateFromStores([EmojiStore, StickersStore], () => layouts[type], [type]);

function move<T>(list: T[], from: number, to: number) {
    const moved = [...list];
    moved.splice(to, 0, ...moved.splice(from, 1));
    return moved;
}

export function createExpressionCollection(type: ExpressionType, name: string, item: string) {
    const collection = { id: SnowflakeUtils.fromTimestamp(Date.now()), name, items: [item] };
    return saveLayout(type, { collections: [...layouts[type].collections, collection] });
}

export function renameExpressionCollection(type: ExpressionType, id: string, name: string) {
    return saveLayout(type, { collections: layouts[type].collections.map(c => c.id === id ? { ...c, name } : c) });
}

export function deleteExpressionCollection(type: ExpressionType, id: string) {
    return saveLayout(type, { collections: layouts[type].collections.filter(c => c.id !== id) });
}

export function toggleCollectionItem(type: ExpressionType, id: string, item: string) {
    const collections = layouts[type].collections.map(c => c.id === id ? { ...c, items: lodash.xor(c.items, [item]) } : c);
    return saveLayout(type, { collections: collections.filter(c => c.items.length) });
}

export function moveCollection(type: ExpressionType, source: string, target: string) {
    const { collections } = layouts[type];
    return saveLayout(type, {
        collections: move(collections, collections.findIndex(c => c.id === source), collections.findIndex(c => c.id === target))
    });
}

export function moveCollectionItem(type: ExpressionType, id: string, source: string, target: string) {
    return saveLayout(type, {
        collections: layouts[type].collections.map(c => c.id === id
            ? { ...c, items: move(c.items, c.items.indexOf(source), c.items.indexOf(target)) }
            : c
        )
    });
}

export function moveFavoriteSticker(source: string, target: string) {
    UserSettingsActionCreators.FrecencyUserSettingsActionCreators.updateAsync("favoriteStickers", (favorites: { stickerIds: string[]; }) => {
        favorites.stickerIds = move(favorites.stickerIds, favorites.stickerIds.indexOf(source), favorites.stickerIds.indexOf(target));
    }, 0);
}

export function moveServer(type: ExpressionType, source: string, target: string, visible: string[]) {
    const { servers } = layouts[type];
    const moved = move(visible, visible.indexOf(source), visible.indexOf(target));
    const pinned = moved.slice(0, lodash.findLastIndex(moved, id => id === source || servers.includes(id)) + 1);

    // Not every server is visible in every channel, keep the hidden ones behind the server they followed
    servers.forEach((id, i) => {
        if (!pinned.includes(id)) pinned.splice(pinned.indexOf(servers[i - 1]) + 1, 0, id);
    });

    return saveLayout(type, { servers: pinned });
}

export function unpinServer(type: ExpressionType, id: string) {
    return saveLayout(type, { servers: layouts[type].servers.filter(server => server !== id) });
}

export function getServerId({ type, id, guild, emojis, stickers }: PickerCategory) {
    if (type !== "GUILD" && type !== "EMPTY_GUILD_UPSELL" || !emojis && !stickers) return;
    return guild?.id ?? id;
}

const sortServers = <T,>(items: T[], servers: string[], getId: (item: T) => string | undefined) =>
    lodash.sortBy(items, item => servers.indexOf(getId(item) ?? "") + 1 || Infinity);

export function useServerIds(ids: string[], currentId?: string) {
    const { servers } = useExpressionLayout("emoji");
    return useMemo(
        () => sortServers(currentId ? [currentId, ...ids.filter(id => id !== currentId)] : ids, servers, id => id),
        [ids, currentId, servers]
    );
}

export function useEmojiCategories(categories: PickerCategory[]) {
    const { servers } = useExpressionLayout("emoji");
    return useMemo(() => {
        const start = categories.findIndex(getServerId);
        if (start === -1) return categories;

        const guilds = categories.filter(getServerId);
        return [
            ...categories.slice(0, start),
            ...sortServers(guilds, servers, getServerId),
            ...categories.slice(start + guilds.length)
        ];
    }, [categories, servers]);
}

export function useEmojiPacks(packs: EmojiPack[], showCollections: boolean) {
    const { collections } = useExpressionLayout("emoji");
    return useMemo(() => {
        if (!showCollections || !collections.length) return packs;

        return [...packs, ...collections.map(({ id, name, items }) => {
            const cover: CustomEmoji | UnicodeEmoji | undefined = [...items, "file_folder"]
                .map(item => EmojiStore.getCustomEmojiById(item) ?? UnicodeEmojis.getByName(item))
                .find(isNonNullish);

            return {
                id,
                name,
                emojis: items.map(item => ({ id: item })),
                src: cover?.type === 1 ? IconUtils.getEmojiURL({ id: cover.id, animated: false, size: 48 }) : cover?.url,
                isCollection: true
            };
        })];
    }, [packs, showCollections, collections]);
}

export function useStickerCategories(categories: PickerCategory[]) {
    const { collections, servers } = useExpressionLayout("sticker");
    return useMemo(() => {
        const [pinned, others] = lodash.partition(categories, c => c.type === "FAVORITE" || c.type === "RECENT");
        const [guilds, packs] = lodash.partition(others, getServerId);

        return [
            ...pinned,
            ...collections
                .map(({ id, name, items }) => ({
                    type: "PACK",
                    id,
                    name,
                    stickers: items.map(item => StickersStore.getStickerById(item)).filter(isNonNullish),
                    isCollection: true
                }))
                .filter(c => c.stickers.length),
            ...sortServers(guilds, servers, getServerId),
            ...packs
        ];
    }, [categories, collections, servers]);
}
