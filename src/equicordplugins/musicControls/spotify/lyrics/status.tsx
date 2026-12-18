/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { HeaderBarButton } from "@api/HeaderBar";
import { isPluginEnabled, plugins } from "@api/PluginManager";
import { getUserSettingLazy } from "@api/UserSettings";
import { settings } from "@equicordplugins/musicControls/settings";
import { getLyrics } from "@equicordplugins/musicControls/spotify/lyrics/api";
import { SyncedLyric } from "@equicordplugins/musicControls/spotify/lyrics/providers/types";
import { SpotifyStore, Track } from "@equicordplugins/musicControls/spotify/SpotifyStore";
import { Logger } from "@utils/Logger";
import { useEffect, useState } from "@webpack/common";

const logger = new Logger("SpotifyLyricsStatus");

interface CustomStatusValue {
    text?: string;
    emojiId?: string;
    emojiName?: string;
    createdAtMs?: string;
    expiresAtMs?: string;
}

interface StatusRotatorPlugin {
    suspendRotation?: () => void;
    stopRotation?: () => void;
    resumeRotation?: () => void;
}

const CustomStatus = getUserSettingLazy<CustomStatusValue>("status", "customStatus")!;

const MAX_STATUS_LENGTH = 128;
const STATUS_REFRESH_MS = 500;
const BLANK_STATUS: CustomStatusValue = {
    text: "",
    emojiName: "",
    emojiId: "0",
    createdAtMs: "0",
    expiresAtMs: "0",
};

let active = false;
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let currentTrackId: string | null = null;
let currentLines: SyncedLyric[] | null = null;
let loadingTrackId: string | null = null;
let lastAppliedText: string | null = null;
let statusSnapshot: CustomStatusValue | null = null;
let applyQueue: Promise<void> = Promise.resolve();
let rotatorState: { plugin: StatusRotatorPlugin; suspended: boolean; } | null = null;
let session = 0;

const listeners = new Set<() => void>();

function notifyListeners() {
    for (const listener of listeners) listener();
}

function readCurrentStatus(): CustomStatusValue | null {
    const value = CustomStatus?.getSetting?.();
    if (!value) return null;

    const hasText = Boolean(value.text?.trim());
    const hasEmoji = Boolean(value.emojiName) || Boolean(value.emojiId && value.emojiId !== "0");
    if (!hasText && !hasEmoji) return null;

    return { ...value };
}

function normalizeStatusText(text: string) {
    const normalized = text.replace(/\s+/g, " ").trim();
    if (!normalized) return "";
    return normalized.slice(0, MAX_STATUS_LENGTH);
}

function statusForText(text: string): CustomStatusValue {
    return {
        text,
        emojiName: "",
        emojiId: "0",
        createdAtMs: String(Date.now()),
        expiresAtMs: "0",
    };
}

function queueStatusUpdate(value: CustomStatusValue) {
    // serialize writes, otherwise a slow old line update can land after the next line and overwrite it
    applyQueue = applyQueue
        .then(() => CustomStatus.updateSetting(value))
        .catch(error => {
            logger.error("Failed to update custom status", error);
        });
    return applyQueue;
}

function applyLyricText(rawText: string) {
    if (!active) return;

    const text = normalizeStatusText(rawText) || "♪";
    if (text === lastAppliedText) return;

    lastAppliedText = text;
    queueStatusUpdate(statusForText(text));
}

async function restoreStatusIfOurs() {
    if (lastAppliedText == null) return;

    await applyQueue;
    if (!active) return;

    const current = readCurrentStatus();
    if (current?.text !== lastAppliedText) {
        lastAppliedText = null;
        return;
    }

    lastAppliedText = null;
    await queueStatusUpdate(statusSnapshot ?? BLANK_STATUS);
}

function getCurrentLine(lines: SyncedLyric[], positionMs: number): SyncedLyric | null {
    const position = Math.max(0, positionMs) / 1000;
    let left = 0;
    let right = lines.length - 1;
    let result: SyncedLyric | null = null;

    while (left <= right) {
        const mid = Math.floor((left + right) / 2);
        if (lines[mid].time <= position) {
            result = lines[mid];
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return result;
}

function startLyricsFetch(track: Track, trackSession: number) {
    loadingTrackId = track.id;
    getLyrics(track)
        .then(lyricsInfo => {
            if (!active || session !== trackSession || currentTrackId !== track.id) return;

            currentLines = lyricsInfo?.lyricsVersions[lyricsInfo.useLyric] ?? null;
            loadingTrackId = null;
            tick();
        })
        .catch(error => {
            if (!active || session !== trackSession || currentTrackId !== track.id) return;

            logger.error("Failed to fetch Spotify lyrics for status", error);
            currentLines = null;
            loadingTrackId = null;
            applyLyricText("♪");
        });
}

function tick() {
    if (!active) return;

    const { track } = SpotifyStore;
    if (!track?.id) {
        currentTrackId = null;
        currentLines = null;
        loadingTrackId = null;
        void restoreStatusIfOurs();
        return;
    }

    if (track.id !== currentTrackId) {
        currentTrackId = track.id;
        currentLines = null;
        startLyricsFetch(track, session);
    }

    if (loadingTrackId === track.id) {
        applyLyricText("♪");
        return;
    }

    if (!currentLines?.length) {
        applyLyricText("♪");
        return;
    }

    const line = getCurrentLine(currentLines, SpotifyStore.position);
    applyLyricText(line?.text || "♪");
}

function suspendStatusRotator() {
    // status rotator is a local plugin, not part of core, so duck type its hooks instead of importing it
    const plugin = (plugins as Record<string, StatusRotatorPlugin | undefined>).StatusRotator;
    if (!plugin || !isPluginEnabled("StatusRotator")) return;

    if (typeof plugin.suspendRotation === "function") {
        plugin.suspendRotation();
        rotatorState = { plugin, suspended: true };
    } else if (typeof plugin.stopRotation === "function") {
        plugin.stopRotation();
        rotatorState = { plugin, suspended: false };
    }
}

function resumeStatusRotator() {
    if (!rotatorState) return;

    const { plugin, suspended } = rotatorState;
    rotatorState = null;
    if (suspended && typeof plugin.resumeRotation === "function") {
        plugin.resumeRotation();
    }
}

function updateActiveState(enabled: boolean) {
    if (enabled === active) return;

    active = enabled;
    const currentSession = ++session;

    if (enabled) {
        // remember the old status so it can be restored if it's still ours when sync turns off
        statusSnapshot = readCurrentStatus();
        lastAppliedText = null;
        currentTrackId = null;
        currentLines = null;
        loadingTrackId = null;
        suspendStatusRotator();

        refreshTimer = setInterval(tick, STATUS_REFRESH_MS);
        tick();
    } else {
        if (refreshTimer) {
            clearInterval(refreshTimer);
            refreshTimer = null;
        }

        currentTrackId = null;
        currentLines = null;
        loadingTrackId = null;

        void restoreStatusIfOurs().finally(() => {
            if (session !== currentSession) return;

            statusSnapshot = null;
            resumeStatusRotator();
        });
    }

    notifyListeners();
}

export function setLyricStatusEnabled(enabled: boolean) {
    if (settings.store.syncLyricsToStatus !== enabled) {
        settings.store.syncLyricsToStatus = enabled;
    }
    updateActiveState(enabled);
}

export function stopLyricStatus() {
    updateActiveState(false);
}

export function useLyricStatusEnabled() {
    const [enabled, setEnabled] = useState(active);

    useEffect(() => {
        const listener = () => setEnabled(active);
        listeners.add(listener);
        listener();
        return () => void listeners.delete(listener);
    }, []);

    return enabled;
}

export function LyricsStatusIcon(props: React.SVGProps<SVGSVGElement>) {
    return (
        <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor" aria-hidden="true" {...props}>
            <path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Zm-2 16a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z" />
        </svg>
    );
}

export function LyricsStatusButton() {
    const enabled = useLyricStatusEnabled();
    const label = enabled ? "Stop Spotify lyrics status" : "Sync Spotify lyrics to status";

    return (
        <HeaderBarButton
            icon={LyricsStatusIcon}
            tooltip={label}
            aria-label={label}
            className={enabled ? "vc-spotify-status-button-active" : undefined}
            selected={enabled}
            onClick={() => setLyricStatusEnabled(!enabled)}
        />
    );
}
