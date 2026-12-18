/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { LyricsFetchResult } from "@equicordplugins/musicControls/native";
import { LyricsData, Provider, SyncedLyric } from "@equicordplugins/musicControls/spotify/lyrics/providers/types";
import { Track } from "@equicordplugins/musicControls/spotify/SpotifyStore";
import { PluginNative } from "@utils/types";

interface SpicySyllable {
    Text?: string;
    IsPartOfWord?: boolean;
    StartTime?: number;
}

interface SpicyLineLead {
    Text?: string;
    StartTime?: number;
    Syllables?: SpicySyllable[];
}

interface SpicyLineContent {
    Lead?: SpicyLineLead;
    Text?: string;
    StartTime?: number;
}

interface SpicyResponse {
    Body?: {
        Type?: string;
        Content?: SpicyLineContent[];
    };
}

const Native = VencordNative?.pluginHelpers?.MusicControls as PluginNative<typeof import("../../../../native")> | undefined;

function joinSyllables(syllables: SpicySyllable[]): string {
    let text = "";
    for (const syllable of syllables) {
        text += syllable.Text ?? "";
        if (!syllable.IsPartOfWord) text += " ";
    }
    return text.trim();
}

function parseSpicyLine(part: SpicyLineContent): SyncedLyric | null {
    const lead = part.Lead ?? part;
    const start = Number(lead.StartTime ?? part.StartTime ?? 0);
    if (!Number.isFinite(start)) return null;

    const syllables = "Syllables" in lead ? lead.Syllables : undefined;
    const text = (syllables?.length ? joinSyllables(syllables) : (lead.Text ?? part.Text ?? "").trim());
    const normalizedText = !text || /^[♪♫♬]+$/.test(text) ? null : text;

    return {
        time: start,
        text: normalizedText,
    };
}

function parseSpicyLyrics(payload: unknown): SyncedLyric[] | null {
    const body = (payload as SpicyResponse | null)?.Body;
    if (!body) return null;

    // syllable and line responses are timed. static lyrics have no timing, so let the next provider handle them.
    if (body.Type !== "Syllable" && body.Type !== "Line") return null;

    const content = body.Content;
    if (!Array.isArray(content) || !content.length) return null;

    const lines: SyncedLyric[] = [];
    for (const part of content) {
        if (!part || typeof part !== "object") continue;
        const line = parseSpicyLine(part);
        if (line) lines.push(line);
    }

    if (!lines.length) return null;

    return lines.sort((a, b) => a.time - b.time);
}

async function fetchSpicyLyrics(track: Track): Promise<SyncedLyric[] | null> {
    if (!track.id || !Native?.fetchSpicyLyrics) return null;

    try {
        const result = await Native.fetchSpicyLyrics(track.id) as LyricsFetchResult;
        if (!result?.ok) return null;
        return parseSpicyLyrics(result.data);
    } catch {
        return null;
    }
}

export async function getLyricsSpicyLyrics(track: Track): Promise<LyricsData | null> {
    const lyrics = await fetchSpicyLyrics(track);
    if (!lyrics) return null;

    return {
        useLyric: Provider.SpicyLyrics,
        lyricsVersions: {
            [Provider.SpicyLyrics]: lyrics,
        },
    };
}
