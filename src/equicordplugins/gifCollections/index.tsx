/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";
import { ContextMenuApi, FluxDispatcher, GIFPickerViewStore, Menu } from "@webpack/common";
import type { MouseEvent } from "react";

import { addCollectionContextMenuPatch, getGifPickerContextMenuItems, RemoveItemContextMenuItems } from "./components/contextMenus";
import { settings, SortingOptions } from "./settings";
import { Category, Collection, Gif, GifPickerInstance, GifPickerView } from "./types";
import { cache_collections, getGifById, refreshCacheCollection, updateGif, useCollections } from "./utils/collectionManager";
import { getFormat } from "./utils/getFormat";
import { addLocalFavorite, loadLocalFavorites, localFavorites, refreshLocalFavorites, removeLocalFavorite, setLocalFavoriteCategory, useFavorites } from "./utils/localFavorites";
import { logger, stripPrefix } from "./utils/misc";
import { batchRefreshAttachmentUrls, isCdnUrlExpired } from "./utils/refreshUrl";

let GIF_COLLECTION_PREFIX: string;
let GIF_ITEM_PREFIX: string;
let refreshingUrls = false;
let oldTrendingCat: Category[] | null = null;

const gifPickerContextMenuPatch: NavContextMenuPatchCallback = (children, props) => {
    if (!props) return;
    const { name, id } = props;

    if (name?.startsWith(GIF_COLLECTION_PREFIX)) {
        children.push(RemoveItemContextMenuItems({ type: "collection", nameOrId: name }));
        return;
    }

    if (id?.startsWith(GIF_ITEM_PREFIX) && getGifById(id)) {
        children.push(RemoveItemContextMenuItems({ type: "gif", nameOrId: id }));
        return;
    }

    const { src, url, height, width } = props;
    if (!src || !url || !height || !width) return;

    children.push(getGifPickerContextMenuItems(src, url, height, width));
};

export default definePlugin({
    name: "GifCollections",
    description: "Allows you to create collections of gifs and keep favoriting past Discord's limit.",
    tags: ["Chat", "Emotes"],
    authors: [Devs.creations],
    settings,
    contextMenus: {
        "message": addCollectionContextMenuPatch,
        "gif-picker": gifPickerContextMenuPatch,
    },
    flux: {
        GIF_PICKER_INITIALIZE: refreshLocalFavorites,
    },

    patches: [
        {
            find: "hideFavoritesTile",
            replacement: [
                {
                    match: /(render\(\){)(.{1,50}getItemGrid)/,
                    replace: "$1;$self.insertCollections(this);$2",
                },
                {
                    match: /(\i)\.name\),renderExtras:\i\.\i,/,
                    replace: "$&onContextMenu:(e)=>$self.openCategoryContextMenu(e,$1),"
                },
            ],
        },
        {
            find: "truncateName:!0",
            replacement: {
                match: /("span",\{className:.{0,30}?,children:)(\i)/,
                replace: "$1$self.hidePrefix($2),",
            },
        },
        {
            find: "renderHeaderContent()",
            replacement: {
                match: /(renderContent\(\){)(.{1,50}resultItems)/,
                replace: "$1$self.renderContent(this);$2",
            },
        },
        {
            find: "type:\"GIF_PICKER_QUERY\"",
            replacement: {
                match: /(function \i\(.{1,10}\){)(.{1,200}.GIFS_SEARCH,query:)/,
                replace: "$1if($self.shouldStopFetch(arguments[0])) return;$2",
            },
        },
        // Favorites past the limit
        {
            find: ".GIF_UNFAVORITED,",
            replacement: [
                {
                    match: /(?<=\.map\(\i=>\i\.order\))(?=\)\?\?0)/,
                    replace: ".concat($self.getLocalOrders())"
                },
                {
                    match: /\((\i),(\i),\i,!0\),\i\.\i\.toBinary\(\i\)\.length>762880\)return /,
                    replace: "$&$self.addLocalFavorite($2,$1.gifs[$2])||"
                },
                {
                    match: /(\i) in (\i)\.gifs\?delete \2\.gifs\[\1\]:delete \2\.gifs\[(\i\(\1\))\]/,
                    replace: "if($self.removeLocalFavorite($3)&&!($3 in $2.gifs))return!1;$&"
                }
            ]
        },
        {
            find: ".favoriteGifs?.categories??",
            replacement: {
                match: /(?<=return )\i\.favoriteGifs\?\.gifs\?\?\i/,
                replace: "$self.useFavorites($&)"
            }
        },
        {
            find: ".categoryIds.length>=100",
            replacement: {
                match: /function\(\i,(\i),(\i),(\i)\)\{let (\i)=\i\.gifs\[\1\];/,
                replace: "$&if(null==$4)return $self.setLocalFavoriteCategory($1,$2,$3);"
            }
        },
        // Redesigned picker
        {
            find: '"gif-trending"',
            replacement: [
                {
                    match: /(?<==)\i\.useMemo\(\(\)=>\i\.filter\(\i=>\i\.type===\i\.\i\.TRENDING_CATEGORY\),\[\i\]\)/,
                    replace: "$self.useCategories($&)"
                },
                {
                    match: /(?="failed"!==\i\.status&&\i\.push\(\{id:"gif-trending")/,
                    replace: "$self.settings.store.onlyShowCollections||"
                },
                {
                    match: /(?<=lineClamp:1,children:)\i\.name(?=\}\)\}\),\[\i\.name\]\))/,
                    replace: "$self.hidePrefix($&)"
                },
                {
                    match: /(?<=onClick:\i,)(renderExtras:\i,focused:!1,.{0,100}?"aria-label":)(\i\.name)/,
                    replace: "onContextMenu:$self.openCategoryContextMenu,$1$self.hidePrefix($2)"
                },
                {
                    // Remount the tile when the collection cover changes
                    match: /(?<=onSelect:\i\},)(\i)\.name(?=\)\))/,
                    replace: "$&+$1.src"
                },
                {
                    match: /(?<=\}, \$\{)(\i)(\}`,onClick:\i,children:)\1(?=\}\),\i\]\}\))/,
                    replace: "$self.hidePrefix($1)$2$self.hidePrefix($1)"
                },
                {
                    match: /(renderResults\(\i,(\i),\i\)\{let\{[^}]+\}=)(this\.props)(;return\(0,\i\.jsx\)\(\i\.\i,\{)/,
                    replace: "$1$self.getResultProps($3,$2)$4key:$2,"
                },
                {
                    match: /(?<=resultQuery:(\i),query:)(\i)(?=,searchOffset:0,searchLimit:null)/,
                    replace: "$self.shouldStopFetch($2)?$1:$2"
                },
                {
                    match: /(?<=searchConfig:\i\}=this\.props,\{view:\i\}=)this\.state/,
                    replace: "$self.getViewState($&)"
                },
                {
                    match: /(?<=\.\.\.\i,)(?=forwardedRef:\i,query:\i,resultQuery:\i,.{0,100}analyticsLocation:)/,
                    replace: "vcCollections:$self.useCollections(),"
                }
            ],
        }
    ],

    start() {
        refreshCacheCollection();
        loadLocalFavorites();
        GIF_COLLECTION_PREFIX = settings.store.collectionPrefix;
        GIF_ITEM_PREFIX = settings.store.itemPrefix;
    },

    sortedCollections(): Collection[] {
        const sorted = [...cache_collections];
        const sortType = settings.store.collectionsSortType;
        const sortOrder = settings.store.collectionsSortOrder === "asc" ? 1 : -1;

        return sorted.sort((a, b) => {
            switch (sortType) {
                case SortingOptions.NAME:
                    return a.name.localeCompare(b.name) * sortOrder;
                case SortingOptions.CREATION_DATE:
                    return ((a.createdAt ?? 0) - (b.createdAt ?? 0)) * sortOrder;
                case SortingOptions.MODIFIED_DATE:
                    return ((a.lastUpdated ?? 0) - (b.lastUpdated ?? 0)) * sortOrder;
                default:
                    return 0;
            }
        });
    },

    useCollections,
    useFavorites,
    addLocalFavorite,
    removeLocalFavorite,
    setLocalFavoriteCategory,
    getLocalOrders: () => Object.values(localFavorites).map(g => g.order),

    useCategories(categories: Category[]) {
        useCollections();
        return settings.store.onlyShowCollections ? this.sortedCollections() : [...this.sortedCollections(), ...categories];
    },

    getViewState(state: { view: GifPickerView; }): { view: GifPickerView; } {
        const { view } = state;
        const isDeleted = view.kind === "category" && view.name.startsWith(GIF_COLLECTION_PREFIX) && !this.shouldStopFetch(view.name);
        return isDeleted ? { view: { kind: "front" } } : state;
    },

    getResultProps(props: GifPickerInstance["props"], query: string) {
        const resultItems = this.getCollectionItems(query);
        return resultItems ? { ...props, resultItems } : props;
    },

    renderContent(instance: GifPickerInstance) {
        instance.props.resultItems = this.getCollectionItems(instance.props.query) ?? instance.props.resultItems;
    },

    getCollectionItems(query: string): GifPickerInstance["props"]["resultItems"] | undefined {
        if (!query.startsWith(GIF_COLLECTION_PREFIX)) return;

        const collection = cache_collections.find(c => c.name === query);
        if (!collection) return;

        const items = collection.gifs.map(g => ({
            id: g.id,
            format: getFormat(g.src),
            src: g.src,
            url: g.url,
            width: g.width,
            height: g.height,
        })).reverse();

        const expiredGifs = collection.gifs.filter(g => g.src && g.url && (isCdnUrlExpired(g.src) || isCdnUrlExpired(g.url)));
        if (expiredGifs.length === 0) return items;

        const allUrls = [...new Set<string>(
            expiredGifs.flatMap(g => [g.src, g.url].filter((u): u is string => !!u && isCdnUrlExpired(u)))
        )];

        if (!refreshingUrls) this.refreshExpiredUrls(allUrls, expiredGifs, query);
        return items;
    },

    async refreshExpiredUrls(urls: string[], expiredGifs: Gif[], query: string) {
        refreshingUrls = true;
        try {
            const fullMap: Record<string, string> = {};
            for (let i = 0; i < urls.length; i += 50) {
                const result = await batchRefreshAttachmentUrls(urls.slice(i, i + 50));
                Object.assign(fullMap, result);
            }

            if (!Object.keys(fullMap).length) return;

            let anyUpdated = false;
            for (const gif of expiredGifs) {
                const newSrc = fullMap[gif.src] ?? gif.src;
                const newUrl = fullMap[gif.url] ?? gif.url;
                if (newSrc !== gif.src || newUrl !== gif.url) {
                    await updateGif(gif.id, { ...gif, src: newSrc, url: newUrl });
                    anyUpdated = true;
                }
            }

            if (!anyUpdated || GIFPickerViewStore.getQuery() !== query) return;

            FluxDispatcher.dispatch({ type: "GIF_PICKER_QUERY", query: "" });
            FluxDispatcher.dispatch({ type: "GIF_PICKER_QUERY", query });
        } finally {
            refreshingUrls = false;
        }
    },

    hidePrefix: stripPrefix,

    insertCollections(instance: GifPickerInstance) {
        try {
            if (instance.props.trendingCategories.length && instance.props.trendingCategories[0].type === "Trending") {
                oldTrendingCat = instance.props.trendingCategories;
            }
            if (settings.store.onlyShowCollections) {
                instance.props.trendingCategories = this.sortedCollections();
            } else if (oldTrendingCat != null) {
                instance.props.trendingCategories = [...this.sortedCollections(), ...oldTrendingCat];
            }
        } catch (err) {
            logger.error("Failed to insert collections", err);
        }
    },

    shouldStopFetch(query: string) {
        return query.startsWith(GIF_COLLECTION_PREFIX) && cache_collections.some(c => c.name === query);
    },

    openCategoryContextMenu(e: MouseEvent, item: any) {
        if (!item?.name?.startsWith(GIF_COLLECTION_PREFIX)) return;

        const children = [RemoveItemContextMenuItems({ type: "collection", nameOrId: item.name })];

        ContextMenuApi.openContextMenu(e, () =>
            <Menu.Menu
                navId="gif-picker-category"
                onClose={() => FluxDispatcher.dispatch({ type: "CONTEXT_MENU_CLOSE" })}
                aria-label="GIF Picker Category Options"
            >
                {children}
            </Menu.Menu>
        );
    },
});
