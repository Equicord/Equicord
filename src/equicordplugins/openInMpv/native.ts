/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { spawn } from "child_process";
import { IpcMainInvokeEvent } from "electron";

export async function openInMpv(_: IpcMainInvokeEvent, url: unknown) {
    if (typeof url !== "string" || !url || url.length > 8192 || url.includes("\0") || !URL.canParse(url))
        return { success: false, error: "Only Discord media links can be opened." };
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || !/^(?:cdn\.discordapp\.com|media\.discordapp\.net|images-ext-[12]\.discordapp\.net)$/.test(parsed.hostname)) return { success: false, error: "Only Discord media links can be opened." };

    return new Promise<{ success: boolean; error?: string; }>(resolve => {
        try {
            const child = spawn("mpv", ["--force-window=immediate", "--loop-file=inf", "--keep-open=yes", "--ytdl=no", "--", parsed.href], { detached: true, stdio: "ignore", windowsHide: true });
            child.once("spawn", () => {
                child.unref();
                resolve({ success: true });
            });
            child.once("error", error => resolve({ success: false, error: error.message }));
        } catch {
            resolve({ success: false, error: "Could not start mpv." });
        }
    });
}
