/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";

import Plugins from "~plugins";

export const newSettings = new Set<string>();

export async function loadNewSettings() {
    const now = Date.now() / 1000;
    const cachedSettings = await DataStore.get<Record<string, Record<string, number>>>("Vencord_existingSettings");
    const existingTimestamps: Record<string, Record<string, number>> = {};

    for (const name in Plugins) {
        const cachedPlugin = cachedSettings?.[name];
        existingTimestamps[name] = {};

        for (const key of Object.keys(Plugins[name].settings?.def ?? {})) {
            const time = existingTimestamps[name][key] = cachedPlugin ? cachedPlugin[key] ?? now : 0;
            if ((time + 60 * 60 * 24 * 7) > now) {
                newSettings.add(`${name}.${key}`);
            }
        }
    }

    await DataStore.set("Vencord_existingSettings", existingTimestamps);
}
