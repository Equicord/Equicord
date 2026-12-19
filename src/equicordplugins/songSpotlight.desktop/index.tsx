/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import ErrorBoundary from "@components/ErrorBoundary";
import { EquicordDevs } from "@utils/constants";
import definePlugin from "@utils/types";

import { useAuthorizationStore } from "./lib/stores/AuthorizationStore";
import { useSongStore } from "./lib/stores/SongStore";
import settings from "./settings";
import ProfileSongs from "./ui/songs/ProfileSongs";
import WidgetSongs from "./ui/songs/WidgetSongs";

export default definePlugin({
    name: "SongSpotlight",
    description: "Show off songs on your profile",
    dependencies: ["ProfileCollectionsAPI"],
    tags: ["Appearance", "Media"],
    authors: [EquicordDevs.nexpid],
    settings,
    patches: [
        // Full profile modal sections (lazy loaded)
        {
            find: ".MUTUAL_GUILDS})),",
            replacement: {
                match: /(\i)\.push\(\{text.{0,50}\.WIDGETS.{0,25}\}\),\1\.push\(\{text.{0,50}\.ACTIVITY\}\),/,
                replace: '$&$1.push({text:"Song Spotlight",section:"SONG_SPOTLIGHT"}),',
            },
        },
        {
            find: ".hasUnsavedChanges()&&",
            replacement: {
                match: /return (\i===(?=\i\.\i\.ACTIVITY))/,
                replace: '$&"SONG_SPOTLIGHT"?$self.renderWidgetSongs({user:arguments[0].user}):$1',
            },
        },
    ],

    flux: {
        CONNECTION_OPEN: () => {
            useSongStore.getState().$refresh();
        },
    },
    start() {
        useSongStore.getState().$refresh();
        useAuthorizationStore.persist.rehydrate();
    },

    renderProfileCollection: {
        render: ProfileSongs,
        priority: 0,
    },
    renderWidgetSongs: ErrorBoundary.wrap(WidgetSongs, { noop: true }),
});
