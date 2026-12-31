/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { Devs, EquicordDevs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import { parseUrl } from "@utils/misc";
import definePlugin, { OptionType } from "@utils/types";
import { UserSettingsProtoStore } from "@webpack/common";

interface Gif {
    url: string;
    src: string;
    width: number;
    height: number;
    format: number;
}

interface GifTile {
    props: { item: Gif; src: string; };
    state: { loaded: boolean; };
    _image: HTMLImageElement | null;
    _video: HTMLVideoElement | null;
}

const VIDEO_FORMAT = 2;

const qualities = {
    medium: { tenorVideo: "P1", tenorImage: "A1", giphy: "200w", klipy: "tinymp4", width: 250 },
    low: { tenorVideo: "P2", tenorImage: "A2", giphy: "100w", klipy: "nanomp4", width: 130 }
};

const logger = new Logger("BetterGifLoad");
const cachedGifs = new Map<string, { blob: Blob; src?: string; }>();
let store: DataStore.UseStore;

function getStore() {
    return store ??= DataStore.createStore("BetterGifLoad", "gifs");
}

function getKey({ format, url }: Gif) {
    return `${format}:${url}`;
}

function clearLoadedGifs() {
    for (const { src } of cachedGifs.values()) {
        if (src) URL.revokeObjectURL(src);
    }
    cachedGifs.clear();
}

const settings = definePluginSettings({
    quality: {
        type: OptionType.SELECT,
        description: "Quality of GIFs in the picker. Klipy favorites keep the quality they were saved in. Changing this clears the cached GIFs.",
        options: [
            { label: "Original", value: "original" },
            { label: "Medium", value: "medium", default: true },
            { label: "Low", value: "low" }
        ],
        onChange() {
            clearLoadedGifs();
            DataStore.clear(getStore());
        }
    }
});

export default definePlugin({
    name: "BetterGifLoad",
    description: "Caches your favorite GIFs and loads smaller previews in the GIF picker so it opens faster on slow connections.",
    tags: ["Media", "Utility"],
    authors: [EquicordDevs.Leon135, EquicordDevs.nexpid, Devs.thororen],
    settings,
    patches: [
        {
            find: '"GIFPickerViewStore"',
            replacement: {
                match: /(?<=getSelectedFormat\(\)\{return )\i/,
                replace: "$self.getFormat($&)"
            }
        },
        {
            find: "renderEmptyFavorite",
            replacement: [
                {
                    match: /(?<=,src:)(\i)\.src(?=,coords:\i,onClick:this\.handleClickItem)/,
                    replace: "$self.getSrc($1)"
                },
                {
                    match: /(?<=componentWillUnmount\(\)\{)(?=this\._mounted=!1)/,
                    replace: "$self.cacheGif(this);"
                },
                {
                    match: /(?=this\._image\.src=)/,
                    replace: "$self.addFallback(this,this._image),"
                },
                {
                    match: /(?<=\.oncanplay=this\.handleCanPlay,)(?=(\i)\.src=)/,
                    replace: "$self.addFallback(this,$1),"
                },
                {
                    match: /(?<="img",\{src:)\i\(\i\)/,
                    replace: "this._image?.src??$&"
                }
            ]
        }
    ],

    async start() {
        for (const [key, blob] of await DataStore.entries<string, Blob>(getStore())) {
            cachedGifs.set(key, { blob });
        }
    },

    stop: clearLoadedGifs,

    getFormat(format: string) {
        const quality = qualities[settings.store.quality];
        return quality && format === "webm" ? quality.klipy : format;
    },

    addFallback({ props: { item, src } }: GifTile, element: HTMLImageElement | HTMLVideoElement) {
        if (src === item.src) return;

        element.onerror = () => {
            element.onerror = null;
            element.src = item.src;
        };
    },

    getSrc(gif: Gif) {
        const cached = cachedGifs.get(getKey(gif));
        if (cached) return cached.src ??= URL.createObjectURL(cached.blob);

        const { src, width, height, format } = gif;
        const quality = qualities[settings.store.quality];
        if (!quality) return src;

        const isVideo = format === VIDEO_FORMAT;

        const tenor = src.match(/\btenor\.com\/(?:m\/)?([\w-]+AAA)\w\w\//);
        if (tenor) return `https://media.tenor.com/${tenor[1]}${isVideo ? `${quality.tenorVideo}/tenor.mp4` : `${quality.tenorImage}/tenor.webp`}`;

        const giphy = src.match(/\bgiphy\.com\/media\/(?:v1\.[^/]+\/)?(\w+)\//);
        if (giphy) return `https://i.giphy.com/media/${giphy[1]}/${quality.giphy}.${isVideo ? "mp4" : "webp"}`;

        const url = parseUrl(src);
        if (isVideo || width <= quality.width || !url?.hostname.endsWith(".discordapp.net")) return src;

        url.searchParams.set("format", "webp");
        url.searchParams.set("animated", "true");
        url.searchParams.set("width", String(quality.width));
        url.searchParams.set("height", String(Math.round(height * quality.width / width)));
        return url.toString();
    },

    async cacheGif({ props: { item }, state, _image, _video }: GifTile) {
        const key = getKey(item);
        const element = _video ?? _image;
        if (element) element.onerror = null;

        try {
            if (!UserSettingsProtoStore.frecencyWithoutFetchingLatest.favoriteGifs?.gifs[item.url]) {
                if (cachedGifs.delete(key)) await DataStore.del(key, getStore());
                return;
            }

            if (!element || !state.loaded || cachedGifs.has(key)) return;
            // Fetching a partly buffered video would download it a second time
            if (_video && _video.buffered.end(_video.buffered.length - 1) < _video.duration - 0.1) return;

            const res = await fetch(element.src, { cache: "force-cache" });
            if (!res.ok) return;

            const blob = await res.blob();
            cachedGifs.set(key, { blob });
            await DataStore.set(key, blob, getStore());
        } catch (e) {
            logger.warn("Failed to update the GIF cache", e);
        }
    }
});
