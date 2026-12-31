/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { HeaderBarButton } from "@api/HeaderBar";
import { isPluginEnabled } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { FluxDispatcher, IdleStore, WindowStore } from "@webpack/common";
import type { SVGProps } from "react";

const settings = definePluginSettings({
    active: {
        type: OptionType.BOOLEAN,
        description: "Send notifications to your phone while Discord is open on this computer. The title bar button toggles this too.",
        default: true,
        onChange: updateAfk
    },
    whileFocused: {
        type: OptionType.BOOLEAN,
        description: "Also send them while you are looking at Discord.",
        default: false,
        onChange: updateAfk
    }
});

let forced = false;

function updateAfk() {
    if (!isPluginEnabled(settings.pluginName)) return;

    const { active, whileFocused } = settings.store;
    forced = active && (whileFocused || !WindowStore.isAppFocused());
    if (forced !== IdleStore.isAFK()) FluxDispatcher.dispatch({ type: "AFK", afk: forced });
}

function onWindowChange() {
    if (settings.store.active) updateAfk();
}

function PhoneIcon(props: SVGProps<SVGSVGElement>) {
    const { active } = settings.use(["active"]);

    return (
        <svg viewBox="0 0 24 24" width={props.width} height={props.height} className={props.className} fill="currentColor">
            <path fillRule="evenodd" d="M8 1a3 3 0 0 0-3 3v16a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V4a3 3 0 0 0-3-3H8Zm-1 4h10v12H7V5Zm5 16a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />
            {!active && <path d="M2 22 22 2" stroke="var(--status-danger)" strokeWidth={2.5} strokeLinecap="round" />}
        </svg>
    );
}

function MobilePushButton() {
    const { active } = settings.use(["active"]);

    return (
        <HeaderBarButton
            icon={PhoneIcon}
            tooltip={active ? "Disable Mobile Push" : "Enable Mobile Push"}
            onClick={() => settings.store.active = !active}
        />
    );
}

export default definePlugin({
    name: "MobilePush",
    description: "Sends notifications to your phone as soon as you switch away from Discord, even while you are using your computer.",
    authors: [Devs.thororen],
    tags: ["Notifications", "Utility"],
    searchTerms: ["afk", "phone", "mobile notifications"],
    settings,

    patches: [
        {
            find: 'type:"AFK",afk:',
            replacement: {
                match: /0===\(\i=\i\.\i\.getSetting\(\)\)\|\|/,
                replace: "$self.isForced()||$&"
            }
        }
    ],

    headerBarButton: {
        icon: PhoneIcon,
        render: MobilePushButton
    },

    isForced: () => forced,

    start() {
        WindowStore.addChangeListener(onWindowChange);
        onWindowChange();
    },

    stop() {
        WindowStore.removeChangeListener(onWindowChange);
        forced = false;
    }
});
