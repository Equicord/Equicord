/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { RendererSettings } from "@main/settings";
import { spawn } from "child_process";
import { IpcMainInvokeEvent } from "electron";

function parseArgs(input: string) {
    const args: string[] = [];
    let arg: string | undefined;
    let quote = "";
    for (let i = 0; i < input.length; i++) {
        const char = input[i];
        if (!quote && /\s/.test(char)) {
            if (arg !== undefined) args.push(arg);
            arg = undefined;
            continue;
        }
        arg ??= "";
        const next = input[i + 1] ?? "";
        if (char === quote) quote = "";
        else if (!quote && (char === '"' || char === "'")) quote = char;
        else if (char === "\\" && quote !== "'" && (quote ? /["\\]/ : /[\s"'\\]/).test(next)) arg += input[++i];
        else arg += char;
    }
    if (arg !== undefined) args.push(arg);
    return args;
}

const isSafeString = (value: unknown, maxLength: number): value is string =>
    typeof value === "string" && value.length <= maxLength && !value.includes("\0");

export async function openInMpv(_: IpcMainInvokeEvent, url: unknown) {
    if (!isSafeString(url, 8192) || !URL.canParse(url) || !["http:", "https:"].includes(new URL(url).protocol))
        return { success: false, error: "Only http and https links can be opened." };

    const {
        mpvPath = "mpv",
        mpvArgs = "--force-window=immediate --loop-file=inf --keep-open=yes --hwdec=no",
        profile = ""
    }: Record<string, unknown> = RendererSettings.store.plugins?.OpenInMpv ?? {};
    if (!isSafeString(mpvPath, 4096) || !isSafeString(mpvArgs, 4096) || !isSafeString(profile, 256))
        return { success: false, error: "Invalid mpv settings." };

    const profileName = profile.trim();
    const args = [...(profileName ? [`--profile=${profileName}`] : []), ...parseArgs(mpvArgs), "--", url];

    return new Promise<{ success: boolean; error?: string; }>(resolve => {
        try {
            const child = spawn(mpvPath || "mpv", args, { detached: true, stdio: "ignore", windowsHide: true });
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
