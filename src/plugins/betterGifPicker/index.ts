/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Devs, EquicordDevs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";

const settings = definePluginSettings({
    openFavorites: {
        description: "Open the favorites category by default.",
        type: OptionType.BOOLEAN,
        default: true,
        restartNeeded: true
    },
    keepOpen: {
        description: "Keep the GIF picker open after selecting a GIF.",
        type: OptionType.BOOLEAN,
        default: false,
        restartNeeded: true
    }
});

export default definePlugin({
    name: "BetterGifPicker",
    description: "Makes the gif picker open the favorite category by default",
    tags: ["Emotes", "Customisation"],
    authors: [Devs.Samwich, EquicordDevs.justjxke],
    isModified: true,
    settings,
    patches: [
        {
            find: "renderHeaderContent(){",
            predicate: () => settings.store.openFavorites,
            replacement: [
                {
                    match: /(?<=state={resultType:)null/,
                    replace: '"Favorites"'
                }
            ]
        },
        {
            find: ".insertGIF(",
            predicate: () => settings.store.keepOpen,
            replacement: [
                {
                    match: /(?<=\.insertGIF\(.{0,500}\})\(0,\i\.\i\)\(\),\i\.current\?\.focus\(\)(?=\})/,
                    replace: ""
                },
                {
                    match: /(?<=isGif:(\i),.{0,400}?)\(0,\i\.\i\)\(\),\i&&\i\.current\?\.focus\(\)/,
                    replace: "$1||($&)"
                }
            ]
        },
    ],
});
