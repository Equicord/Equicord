/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { EquicordDevs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";

const logger = new Logger("WebcamPro");

const STYLE_ID = "vc-webcam-pro-flip";

const ALLOWED_RESOLUTIONS: Record<string, { width: number; height: number; }> = {
    "1280x720": { width: 1280, height: 720 },
    "1920x1080": { width: 1920, height: 1080 },
    "2560x1440": { width: 2560, height: 1440 },
    "3840x2160": { width: 3840, height: 2160 }
};

interface VideoResolution {
    width: number;
    height: number;
    framerate?: number;
    pixelCount: number;
}

interface VideoQuality {
    capture?: VideoResolution;
    encode?: VideoResolution;
    bitrateMin?: number;
    bitrateMax?: number;
    bitrateTarget?: number;
    localWant?: number;
}

interface RtcConnectionLike {
    destroyed?: boolean;
    sourceDesktopDegradationPreference?: unknown;
    updateVideoQuality?: () => void;
    applyVideoTransportOptions?: () => void;
}

interface VideoQualityManagerLike {
    isStreamContext?: boolean;
    connection?: RtcConnectionLike;
}

const activeConnections = new Set<RtcConnectionLike>();
let isRunning = false;

function cloneWithPrototype<T extends object>(obj: T, patch: Partial<T>): T {
    return Object.assign(Object.create(Object.getPrototypeOf(obj)), obj, patch);
}

function getValidatedResolution(value: unknown): { width: number; height: number; } {
    if (typeof value === "string" && Object.prototype.hasOwnProperty.call(ALLOWED_RESOLUTIONS, value)) {
        return ALLOWED_RESOLUTIONS[value];
    }
    return ALLOWED_RESOLUTIONS["1920x1080"];
}

function getValidatedFps(value: unknown): number {
    return Number(value) === 60 ? 60 : 30;
}

function getValidatedBitratesBps(minKbpsRaw: unknown, maxKbpsRaw: unknown): { minBps: number; maxBps: number; } {
    const minKbps = Number.isFinite(Number(minKbpsRaw)) ? Math.min(20_000, Math.max(150, Number(minKbpsRaw))) : 2500;
    const maxKbps = Number.isFinite(Number(maxKbpsRaw)) ? Math.min(20_000, Math.max(150, Number(maxKbpsRaw))) : 6000;
    const maxBps = Math.round(maxKbps * 1000);
    const minBps = Math.min(maxBps, Math.round(minKbps * 1000));
    return { minBps, maxBps };
}

function pruneDestroyedConnections() {
    for (const conn of activeConnections) {
        if (conn.destroyed) activeConnections.delete(conn);
    }
}

function updatePreviewFlipCss() {
    let styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;

    if (!isRunning) {
        styleEl?.remove();
        return;
    }

    const { flipHorizontal, flipVertical } = settings.store;
    let transform: string | null = null;

    if (flipHorizontal && flipVertical) {
        transform = "scaleY(-1)";
    } else if (flipHorizontal) {
        transform = "none";
    } else if (flipVertical) {
        transform = "scale(-1, -1)";
    }

    if (!transform) {
        styleEl?.remove();
        return;
    }

    if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = STYLE_ID;
        document.head.appendChild(styleEl);
    }

    styleEl.textContent = `[class^="mirror_"], [class*=" mirror_"] { transform: ${transform} !important; }`;
}

function refreshActiveConnections() {
    pruneDestroyedConnections();
    for (const conn of activeConnections) {
        try {
            conn.updateVideoQuality?.();
            conn.applyVideoTransportOptions?.();
        } catch (err) {
            logger.warn("Failed to refresh active RTC connection quality", err);
        }
    }
}

function formatBitrateMarker(kbps: number): string {
    const mbps = kbps / 1000;
    return Number.isInteger(mbps) ? `${mbps}M` : `${mbps.toFixed(1)}M`;
}

function formatBitrateValue(kbps: number): string {
    return `${Math.round(kbps)} kbps`;
}

const settings = definePluginSettings({
    forceQuality: {
        type: OptionType.BOOLEAN,
        displayName: "Force Max Webcam Quality",
        description: "Lock webcam resolution, FPS, and bitrate floor to prevent mid-call quality drops (does not affect screen shares).",
        default: true,
        onChange: () => refreshActiveConnections()
    },
    resolution: {
        type: OptionType.SELECT,
        displayName: "Webcam Resolution",
        description: "Target capture and encode resolution for your webcam.",
        options: [
            { label: "720p (1280x720)", value: "1280x720" },
            { label: "1080p (1920x1080)", value: "1920x1080", default: true },
            { label: "1440p (2560x1440)", value: "2560x1440" },
            { label: "4K (3840x2160)", value: "3840x2160" }
        ],
        onChange: () => refreshActiveConnections()
    },
    fps: {
        type: OptionType.SELECT,
        displayName: "Webcam Frame Rate",
        description: "Target frame rate. Also prevents Discord from dropping FPS after 15 seconds of silence or while muted.",
        options: [
            { label: "30 FPS", value: 30, default: true },
            { label: "60 FPS", value: 60 }
        ],
        onChange: () => refreshActiveConnections()
    },
    minBitrateKbps: {
        type: OptionType.SLIDER,
        displayName: "Minimum Bitrate (kbps)",
        description: "Lowest bitrate Discord is allowed to drop your webcam to (default Discord floor is 150 kbps).",
        markers: [500, 1000, 1500, 2000, 2500, 3000, 4000, 5000],
        default: 2500,
        stickToMarkers: false,
        componentProps: {
            onMarkerRender: formatBitrateMarker,
            onValueRender: formatBitrateValue
        },
        onChange: () => refreshActiveConnections()
    },
    maxBitrateKbps: {
        type: OptionType.SLIDER,
        displayName: "Maximum Bitrate (kbps)",
        description: "Target and ceiling bitrate for your webcam (default Discord max is 2500 kbps).",
        markers: [2500, 3500, 4500, 6000, 8000, 10000],
        default: 6000,
        stickToMarkers: false,
        componentProps: {
            onMarkerRender: formatBitrateMarker,
            onValueRender: formatBitrateValue
        },
        onChange: () => refreshActiveConnections()
    },
    preventDegradation: {
        type: OptionType.BOOLEAN,
        displayName: "Prevent Resolution Downscaling",
        description: "Uses Discord's native no-degradation encoder preference for your webcam.",
        default: true,
        onChange: () => refreshActiveConnections()
    },
    flipHorizontal: {
        type: OptionType.BOOLEAN,
        displayName: "Flip Own Preview Horizontally (Un-Mirror)",
        description: "Un-mirrors your own webcam preview locally without changing what others see.",
        default: false,
        onChange: () => updatePreviewFlipCss()
    },
    flipVertical: {
        type: OptionType.BOOLEAN,
        displayName: "Flip Own Preview Vertically",
        description: "Flips your own webcam preview vertically (local only).",
        default: false,
        onChange: () => updatePreviewFlipCss()
    }
});

export default definePlugin({
    name: "WebcamPro",
    description: "Locks webcam resolution, FPS, and bitrate floor to prevent quality drops, and adds local-only preview flip toggles.",
    tags: ["Voice", "Utility"],
    authors: [EquicordDevs.doughknee],
    settings,

    patches: [
        {
            find: "getGoliveQuality(",
            replacement: {
                match: /return (null!=this\.qualityOverwrite\?new \i\(\{encode:\i\.extend\(\i\.encode,this\.qualityOverwrite\.encode\),capture:\i\.extend\(\i\.capture,this\.qualityOverwrite\.capture\),bitrateMin:this\.qualityOverwrite\.bitrateMin\?\?\i\.bitrateMin,bitrateMax:this\.qualityOverwrite\.bitrateMax\?\?\i\.bitrateMax,bitrateTarget:this\.qualityOverwrite\.bitrateTarget\?\?\i\.bitrateTarget,localWant:\i\.localWant\}\):\i)\}/,
                replace: "return $self.overrideQuality(this,$1)}"
            }
        },
        {
            find: "getGoliveQuality(",
            replacement: {
                match: /applyQualityConstraints\((\i),(\i)\)\{let (\i)=this\.getQuality\(\2\);/,
                replace: "applyQualityConstraints($1,$2){let $3=this.getQuality($2);$self.applyDegradationOverride(this,$1);"
            }
        }
    ],

    start() {
        isRunning = true;
        updatePreviewFlipCss();
        refreshActiveConnections();
    },

    stop() {
        isRunning = false;
        updatePreviewFlipCss();
        refreshActiveConnections();
        activeConnections.clear();
    },

    overrideQuality(manager: VideoQualityManagerLike, quality: VideoQuality): VideoQuality {
        try {
            if (!manager || manager.isStreamContext || !quality) return quality;

            if (isRunning && manager.connection && !manager.connection.destroyed) {
                pruneDestroyedConnections();
                activeConnections.add(manager.connection);
            }

            if (!isRunning || !settings.store.forceQuality) return quality;

            const { width, height } = getValidatedResolution(settings.store.resolution);
            const fps = getValidatedFps(settings.store.fps);
            const pixelCount = width * height;
            const { minBps, maxBps } = getValidatedBitratesBps(
                settings.store.minBitrateKbps,
                settings.store.maxBitrateKbps
            );

            const resPatch: VideoResolution = { width, height, framerate: fps, pixelCount };
            const capture = quality.capture ? cloneWithPrototype(quality.capture, resPatch) : { ...resPatch };
            const encode = quality.encode ? cloneWithPrototype(quality.encode, resPatch) : { ...resPatch };

            return cloneWithPrototype(quality, {
                capture,
                encode,
                bitrateMin: minBps,
                bitrateMax: maxBps,
                bitrateTarget: maxBps,
                localWant: 100
            });
        } catch (err) {
            logger.warn("overrideQuality failed; falling back to Discord default", err);
            return quality;
        }
    },

    applyDegradationOverride(manager: VideoQualityManagerLike, constraints: Record<string, unknown>) {
        if (!isRunning || !settings.store.forceQuality || !settings.store.preventDegradation) return;
        if (!manager || manager.isStreamContext || !constraints) return;

        const pref = manager.connection?.sourceDesktopDegradationPreference;
        if (pref != null) {
            constraints.encodingVideoDegradationPreference = pref;
        }
    }
});
