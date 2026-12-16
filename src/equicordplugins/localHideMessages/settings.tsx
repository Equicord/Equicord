/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { showNotification } from "@api/Notifications";
import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";
import { React } from "@webpack/common";

interface HideSettingsCallbacks {
    onOpenManager?: () => void;
    onRestoreAll?: () => number;
}

const callbacks: HideSettingsCallbacks = {};

export function registerHideSettingsCallbacks(cbs: HideSettingsCallbacks) {
    callbacks.onOpenManager = cbs.onOpenManager;
    callbacks.onRestoreAll = cbs.onRestoreAll;
}

function HideControlsComponent() {
    return (
        <div className="hm-settings-stack">
            <div className="hm-settings-card">
                <div>
                    <div className="hm-settings-title">Hidden Messages Manager</div>
                    <div className="hm-settings-desc">
                        View, search, or restore messages you hid locally.
                    </div>
                </div>
                <button
                    type="button"
                    className="hm-btn primary"
                    onClick={() => callbacks.onOpenManager?.()}
                >
                    Open List
                </button>
            </div>

            <div className="hm-settings-card">
                <div>
                    <div className="hm-settings-title">Restore All Hidden Messages</div>
                    <div className="hm-settings-desc">
                        Make all locally hidden messages visible again across every chat.
                    </div>
                </div>
                <button
                    type="button"
                    className="hm-btn danger"
                    onClick={() => {
                        const count = callbacks.onRestoreAll?.() ?? 0;
                        showNotification({
                            title: "LocalHideMessages",
                            body: count > 0
                                ? `Restored ${count} hidden message(s).`
                                : "No hidden messages to restore.",
                        });
                    }}
                >
                    Restore All
                </button>
            </div>
        </div>
    );
}

export const settings = definePluginSettings({
    toggleHotkey: {
        type: OptionType.STRING,
        description: "Hotkey to toggle multi-select mode (e.g. Alt+H, Ctrl+Shift+H, or empty to disable)",
        default: "Alt+H",
    },
    showToasts: {
        type: OptionType.BOOLEAN,
        description: "Show a notification when hiding or restoring messages",
        default: true,
    },
    controls: {
        type: OptionType.COMPONENT,
        description: "Manage locally hidden messages",
        component: HideControlsComponent,
    },
});
