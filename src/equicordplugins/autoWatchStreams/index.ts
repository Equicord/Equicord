/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { ApplicationStream } from "@vencord/discord-types";
import { findByCodeLazy } from "@webpack";
import { ApplicationStreamingStore, SelectedChannelStore, UserStore, VoiceStateStore } from "@webpack/common";

const watchStream: (stream: ApplicationStream, options: { forceMultiple: boolean; }) => void = findByCodeLazy('type:"STREAM_WATCH"');

const settings = definePluginSettings({
    whitelist: {
        type: OptionType.STRING,
        description: "Comma separated list of user IDs to watch. Leave empty to watch everyone.",
        default: ""
    },
    blacklist: {
        type: OptionType.STRING,
        description: "Comma separated list of user IDs to never watch.",
        default: ""
    }
});

let knownStreamers = new Set<string>();

export default definePlugin({
    name: "AutoWatchStreams",
    description: "Automatically watches streams in your voice channel when you join or when someone starts streaming.",
    tags: ["Media", "Voice"],
    authors: [Devs.thororen],
    settings,

    flux: {
        VOICE_STATE_UPDATES() {
            const channelId = SelectedChannelStore.getVoiceChannelId();
            const streams = channelId && VoiceStateStore.isInChannel(channelId)
                ? ApplicationStreamingStore.getAllApplicationStreamsForChannel(channelId)
                : [];

            const previousStreamers = knownStreamers;
            knownStreamers = new Set(streams.map(s => s.ownerId));

            const { whitelist, blacklist } = settings.store;
            const myId = UserStore.getCurrentUser().id;

            for (const stream of streams) {
                const { ownerId } = stream;
                if (ownerId === myId || previousStreamers.has(ownerId)) continue;
                if (whitelist.trim() && !whitelist.includes(ownerId) || blacklist.includes(ownerId)) continue;

                watchStream(stream, { forceMultiple: true });
            }
        }
    },

    stop() {
        knownStreamers.clear();
    }
});
