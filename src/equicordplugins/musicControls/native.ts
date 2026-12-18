/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IpcMainInvokeEvent } from "electron";
import { readFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

const SPICY_API_BASE = "https://api.spicylyrics.org/v1/lyrics/";
const LRCLIB_API_BASE = "https://lrclib.net/api/";
const LRCLIB_CLIENT_HEADER = "Equicord MusicControls (https://github.com/Equicord/Equicord)";

export interface LyricsFetchResult {
    ok: boolean;
    status: number;
    data?: unknown;
    error?: string;
}

async function readSpicyKey(): Promise<string | null> {
    const fromEnv = process.env.SPICY_LYRICS_SECRET_KEY?.trim();
    if (fromEnv) return fromEnv;

    const home = homedir();
    const candidates = [
        process.env.SPICY_LYRICS_KEY_FILE,
        join(home, ".config", "spicylyrics", "key"),
        join(home, ".config", "spicylyrics", "spicy.key"),
        join(home, ".config", "spicy", "key"),
    ].filter((path): path is string => Boolean(path));

    for (const path of candidates) {
        try {
            const key = (await readFile(path, "utf8")).trim().replace(/^['"]|['"]$/g, "");
            if (key) return key;
        } catch {
            // Missing key files are expected; keep checking the other paths.
        }
    }

    return null;
}

async function fetchJson(url: string | URL, headers: Record<string, string>): Promise<LyricsFetchResult> {
    try {
        const response = await fetch(url, {
            headers,
            signal: AbortSignal.timeout(15000),
        });

        if (!response.ok) {
            return { ok: false, status: response.status };
        }

        return {
            ok: true,
            status: response.status,
            data: await response.json(),
        };
    } catch (error) {
        return {
            ok: false,
            status: 0,
            error: error instanceof Error ? error.message : "fetch_failed",
        };
    }
}

export async function fetchSpicyLyrics(_: IpcMainInvokeEvent, trackId: string): Promise<LyricsFetchResult> {
    if (!/^[A-Za-z0-9]{1,64}$/.test(trackId)) {
        return { ok: false, status: 400, error: "invalid_track_id" };
    }

    const key = await readSpicyKey();
    if (!key) return { ok: false, status: 0, error: "missing_spicy_lyrics_key" };

    return fetchJson(SPICY_API_BASE + encodeURIComponent(trackId), {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
    });
}

export async function fetchLrclib(
    _: IpcMainInvokeEvent,
    endpoint: "get" | "search",
    params: Record<string, string>
): Promise<LyricsFetchResult> {
    if (endpoint !== "get" && endpoint !== "search") {
        return { ok: false, status: 400, error: "invalid_endpoint" };
    }

    const url = new URL(LRCLIB_API_BASE + endpoint);
    for (const [key, value] of Object.entries(params ?? {})) {
        if (typeof value === "string" && value) {
            url.searchParams.set(key, value);
        }
    }

    return fetchJson(url, {
        "Lrclib-Client": LRCLIB_CLIENT_HEADER,
        Accept: "application/json",
    });
}
