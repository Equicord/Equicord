/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { EquicordDevs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType, StartAt } from "@utils/types";
import { findStoreLazy } from "@webpack";

// Client properties sent in the gateway IDENTIFY payload, per platform.
const PLATFORMS = {
    desktop: { os: "Windows", browser: "Discord Client", device: "" },
    web: { os: "Windows", browser: "Discord Web", device: "" },
    android: { os: "Android", browser: "Discord Android", device: "Pixel 8" },
    ios: { os: "iOS", browser: "Discord iOS", device: "iPhone16,2" },
    xbox: { os: "Console", browser: "Discord Embedded", device: "Xbox Series X" },
    playstation: { os: "Console", browser: "Discord Embedded", device: "PlayStation 5" },
    vr: { os: "Console", browser: "Discord VR", device: "VR-Headset" },
} as const;

type Platform = keyof typeof PLATFORMS;

const logger = new Logger("CustomPlatformSpoofer");
const GatewayConnectionStore = findStoreLazy("GatewayConnectionStore");

// The patch stays in Discord's code until restart, so disabling has to be checked at runtime.
let active = false;

// Discord's fast-connect script opens the gateway socket and sends IDENTIFY with the real
// platform before Equicord patches anything. It bails out when window._ws is null, and
// GatewaySocket then connects normally through the patched _doIdentify. So: keep _ws null.
function blockFastConnect() {
    const w = window as any;
    w._ws?.ws?.close(1000);
    Object.defineProperty(w, "_ws", {
        configurable: true,
        get: () => null,
        set: (v) => v?.ws?.close(1000),
    });
}

function unblockFastConnect() {
    delete (window as any)._ws;
}

// End the current session and identify again on a new socket. Close code 1000 makes the
// gateway drop the old session immediately, so it does not linger as a second platform.
function reidentify() {
    const socket = GatewayConnectionStore.getSocket();
    if (!socket?.isSessionEstablished()) return;
    logger.info("Reconnecting to apply platform:", active ? settings.store.platform : "real");
    socket.sessionId = null;
    socket.webSocket?.close(1000);
    socket._handleReconnect();
}

const settings = definePluginSettings({
    platform: {
        type: OptionType.SELECT,
        description: "Platform you show up as",
        options: [
            { label: "VR", value: "vr", default: true },
            { label: "Desktop", value: "desktop" },
            { label: "Web", value: "web" },
            { label: "Android", value: "android" },
            { label: "iOS", value: "ios" },
            { label: "Xbox", value: "xbox" },
            { label: "PlayStation", value: "playstation" },
        ],
        onChange: () => active && reidentify(),
    },
});

export default definePlugin({
    name: "CustomPlatformSpoofer",
    description:
        "Show up as VR, mobile, web, desktop, Xbox or PlayStation instead of your real client",
    authors: [EquicordDevs.andrew],
    settings,
    startAt: StartAt.Init,

    patches: [
        {
            find: "_doIdentify(){",
            replacement: {
                // let u={token:l,capabilities:…,properties:o,presence:c,…}
                match: /(?<=\[IDENTIFY\].{0,120}properties:)(\i)(?=,presence)/,
                replace: "{...$1,...$self.getProperties()}",
            },
        },
    ],

    // Fallback if fast-connect still won the race: redo the session once it is up.
    flux: {
        CONNECTION_OPEN() {
            if (active && GatewayConnectionStore.getSocket()?.isFastConnect) reidentify();
        },
    },

    start() {
        active = true;
        blockFastConnect();
    },

    stop() {
        active = false;
        unblockFastConnect();
        reidentify();
    },

    getProperties() {
        if (!active) return {};
        return PLATFORMS[settings.store.platform as Platform] ?? PLATFORMS.vr;
    },
});
