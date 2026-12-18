/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { LyricsFetchResult } from "@equicordplugins/musicControls/native";
import { LyricsData, Provider, SyncedLyric } from "@equicordplugins/musicControls/spotify/lyrics/providers/types";
import { Track } from "@equicordplugins/musicControls/spotify/SpotifyStore";
import { PluginNative } from "@utils/types";

const Native = VencordNative?.pluginHelpers?.MusicControls as PluginNative<typeof import("../../../../native")> | undefined;

interface LrclibRecord {
    duration: number;
    instrumental: boolean;
    syncedLyrics: string | null;
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

function parseTimestamp(minutes: string, seconds: string, fraction?: string) {
    const ms = fraction ? Number(fraction.padEnd(3, "0").slice(0, 3)) : 0;
    return Number(minutes) * 60 + Number(seconds) + ms / 1000;
}

function parseLrc(lrc: string): SyncedLyric[] | null {
    const lines: SyncedLyric[] = [];
    let offsetMs = 0;

    for (const rawLine of lrc.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;

        const offsetMatch = line.match(/^\[offset:([+-]?\d+)\]$/i);
        if (offsetMatch) {
            offsetMs = Number(offsetMatch[1]);
            continue;
        }

        const timestamps = [...line.matchAll(TIMESTAMP_RE)];
        if (!timestamps.length) continue;

        const text = line
            .replace(TIMESTAMP_RE, "")
            .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, "")
            .trim();

        const normalizedText = !text || /^[♪♫♬]+$/.test(text) ? null : text;

        for (const timestamp of timestamps) {
            const time = parseTimestamp(timestamp[1], timestamp[2], timestamp[3]) - offsetMs / 1000;
            lines.push({
                time: Math.max(0, time),
                text: normalizedText,
            });
        }
    }

    if (!lines.length) return null;

    return lines.sort((a, b) => a.time - b.time);
}

async function fetchJson<T>(endpoint: "get" | "search", params: Record<string, string>): Promise<T | null> {
    if (!Native?.fetchLrclib) return null;

    try {
        const result = await Native.fetchLrclib(endpoint, params) as LyricsFetchResult;
        if (!result?.ok) return null;
        return result.data as T;
    } catch {
        return null;
    }
}

function recordLyrics(record: LrclibRecord | null | undefined): SyncedLyric[] | null {
    if (!record || record.instrumental || !record.syncedLyrics) return null;
    return parseLrc(record.syncedLyrics);
}

async function fetchLrclibLyrics(track: Track): Promise<SyncedLyric[] | null> {
    const title = track.name?.trim();
    const artist = track.artists?.[0]?.name?.trim();
    const album = track.album?.name?.trim();
    const duration = Math.round((track.duration ?? 0) / 1000);

    if (!title || !artist) return null;

    if (duration > 0) {
        const params: Record<string, string> = {
            track_name: title,
            artist_name: artist,
            duration: String(duration),
        };
        if (album) params.album_name = album;

        const exact = await fetchJson<LrclibRecord>("get", params);
        const exactLyrics = recordLyrics(exact);
        if (exactLyrics) return exactLyrics;
    }

    const results = await fetchJson<LrclibRecord[]>("search", {
        track_name: title,
        artist_name: artist,
    });
    if (!Array.isArray(results) || !results.length) return null;

    const targetDuration = duration > 0 ? duration : null;
    const candidates = results
        .filter(result => !result.instrumental && result.syncedLyrics)
        .sort((a, b) => {
            if (targetDuration == null) return 0;
            return Math.abs(a.duration - targetDuration) - Math.abs(b.duration - targetDuration);
        });

    for (const candidate of candidates) {
        if (targetDuration != null && candidate.duration > 0 && Math.abs(candidate.duration - targetDuration) > 10) {
            continue;
        }
        const lyrics = recordLyrics(candidate);
        if (lyrics) return lyrics;
    }

    return null;
}

export async function getLyricsLrclib(track: Track): Promise<LyricsData | null> {
    const lyrics = await fetchLrclibLyrics(track);
    if (!lyrics) return null;

    return {
        useLyric: Provider.LRCLIB,
        lyricsVersions: {
            [Provider.LRCLIB]: lyrics,
        },
    };
}
