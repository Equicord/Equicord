/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { currentNotice, NoticeColors, noticesQueue, showNotice } from "@api/Notices";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { makeRange, OptionType } from "@utils/types";
import { FluxDispatcher, SelfPresenceStore } from "@webpack/common";

const settings = definePluginSettings({
    idleTimeout: {
        description: "Minutes before Discord goes idle (0 to disable auto-idle)",
        type: OptionType.SLIDER,
        markers: makeRange(0, 60, 5),
        default: 10,
        stickToMarkers: false,
        restartNeeded: true // Because of the setInterval patch
    },
    offlineTimeout: {
        description: "Minutes of inactivity before going from idle to invisible (0 to disable)",
        type: OptionType.SLIDER,
        markers: makeRange(0, 240, 30),
        default: 0,
        stickToMarkers: false
    },
    remainInIdle: {
        description: "When you come back to Discord, remain idle until you confirm you want to go online",
        type: OptionType.BOOLEAN,
        default: true
    }
});

let isOffline = false;

export default definePlugin({
    name: "CustomIdle",
    description: "Allows you to set the time before Discord goes idle (or disable auto-idle)",
    tags: ["Activity", "Customisation"],
    authors: [Devs.newwares],
    isModified: true,
    settings,
    patches: [
        {
            find: 'type:"IDLE",idle:',
            replacement: [
                {
                    match: /(?<=Date\.now\(\)-\i>)6e5(?=\|\|)/,
                    replace: "$self.getIdleTimeout()"
                },
                {
                    match: /Math\.min\((\i\*\i\.\i\.\i\.SECOND),6e5\)/,
                    replace: "$1" // Decouple idle from afk (phone notifications will remain at user setting or 10 min maximum)
                },
                {
                    match: /\i\.\i\.dispatch\({type:"IDLE",idle:!1}\)/,
                    replace: "$self.handleOnline()"
                },
                {
                    match: /let \i;(?=Date\.now\(\)-(\i)>)/,
                    replace: "$&$self.handleOffline($1);"
                }
            ]
        }
    ],

    handleOnline() {
        if (!settings.store.remainInIdle) {
            FluxDispatcher.dispatch({
                type: "IDLE",
                idle: false
            });
            return;
        }

        const backOnlineMessage = "Welcome back! Click the button to go online. Click the X to stay idle until reload.";
        if (
            currentNotice?.message === backOnlineMessage ||
            noticesQueue.some(notice => notice.message === backOnlineMessage)
        ) return;

        showNotice({
            message: backOnlineMessage,
            buttonText: "Exit idle",
            color: NoticeColors.DEFAULT,
            callback({ dismiss }) {
                dismiss();
                FluxDispatcher.dispatch({
                    type: "IDLE",
                    idle: false
                });
            }
        });
    },

    handleOffline(lastActive: number) {
        const { offlineTimeout } = settings.store;
        const inactive = offlineTimeout !== 0 && Date.now() - lastActive > offlineTimeout * 60000;
        if (inactive ? SelfPresenceStore.getStatus() !== "idle" : !isOffline) return;

        isOffline = inactive;
        FluxDispatcher.dispatch({ type: "FORCE_INVISIBLE", invisible: inactive });
    },

    getIdleTimeout() {
        // milliseconds, default is 6e5
        const { idleTimeout } = settings.store;
        return idleTimeout === 0 ? Infinity : idleTimeout * 60000;
    }
});
