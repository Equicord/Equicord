/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { playAudio } from "@api/AudioPlayer";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Devs } from "@utils/constants";
import definePlugin, { makeRange, OptionType } from "@utils/types";
import { MediaEngineStore } from "@webpack/common";

const settings = definePluginSettings({
    volume: {
        type: OptionType.SLIDER,
        description: "Beep volume.",
        markers: makeRange(0, 100, 10),
        default: 50,
        stickToMarkers: false
    },
    preview: {
        type: OptionType.COMPONENT,
        component: () => <Button onClick={playBeep}>Preview</Button>
    }
});

let wasSpeaking = false;

function playBeep() {
    playAudio("ptt_start", { volume: settings.store.volume });
}

function onChange() {
    const speaking = MediaEngineStore.getSpeakingWhileMuted();
    if (speaking && !wasSpeaking) playBeep();
    wasSpeaking = speaking;
}

export default definePlugin({
    name: "MuteBeep",
    description: "Plays a beep when you talk while muted.",
    authors: [Devs.thororen],
    tags: ["Voice", "Utility"],
    dependencies: ["AudioPlayerAPI"],
    settings,

    start() {
        MediaEngineStore.addChangeListener(onChange);
    },

    stop() {
        MediaEngineStore.removeChangeListener(onChange);
        wasSpeaking = false;
    }
});
