/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { EquicordDevs } from "@utils/constants";
import { parseUrl } from "@utils/misc";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import { findCssClassesLazy } from "@webpack";
import { Clickable, Menu, showToast, Tooltip } from "@webpack/common";
import type { MouseEvent } from "react";

const Native = VencordNative.pluginHelpers.OpenInMpv as PluginNative<typeof import("./native")>;

const settings = definePluginSettings({
    openOnClick: {
        type: OptionType.BOOLEAN,
        description: "Open videos in mpv when clicked. Hold Alt or Shift to play them inline.",
        default: false
    },
    profile: {
        type: OptionType.STRING,
        description: "Optional mpv.conf profile name.",
        default: ""
    },
    mpvArgs: {
        type: OptionType.STRING,
        description: "Flags passed to mpv.",
        default: "--force-window=immediate --loop-file=inf --keep-open=yes --hwdec=no",
        hidden: IS_WEB
    },
    mpvPath: {
        type: OptionType.STRING,
        description: "Executable name or path.",
        default: "mpv",
        hidden: IS_WEB
    }
});

const ButtonClasses = findCssClassesLazy("hoverButton", "hoverButtonGroup");

const VIDEO_EXTENSION = /\.(?:mp4|m4v|webm|mov|mkv|ogv|avi)$/i;

interface MediaPlayer {
    props: { src: string; type: string; playable?: boolean; };
    state: { playing: boolean; hasClickedPlay: boolean; };
}

interface MenuProps {
    target?: unknown;
    mediaItem?: { url?: string; contentType?: string; };
    [key: string]: unknown;
}

interface ToolbarProps {
    mimeType: string[];
    downloadURL: string;
    isVisualMediaType: boolean;
}

function getHttpUrl(url: unknown) {
    const parsed = typeof url === "string" && parseUrl(url);
    if (parsed && (parsed.protocol === "http:" || parsed.protocol === "https:")) return parsed;
}

function isVideoUrl(url: unknown): url is string {
    return VIDEO_EXTENSION.test(getHttpUrl(url)?.pathname ?? "");
}

function base64Url(value: string) {
    let binary = "";
    for (const byte of new TextEncoder().encode(value)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function openInMpv(url: string) {
    const profile = settings.store.profile.trim();
    if (IS_WEB) {
        location.href = `mpv-handler://play/${base64Url(url)}${profile ? `/?profile=${encodeURIComponent(profile)}` : ""}`;
        return;
    }

    Native.openInMpv(url).then(
        result => { if (!result.success) showToast({ text: `Failed to open mpv: ${result.error}`, variant: "critical" }); },
        error => showToast({ text: `Failed to open mpv: ${error}`, variant: "critical" })
    );
}

function PlayExternalIcon() {
    return (
        <svg aria-hidden role="img" width="20" height="20" fill="none" viewBox="0 0 24 24">
            <path fill="currentColor" d="M4 5a1 1 0 0 1 1-1h6a1 1 0 1 0 0-2H5a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3v-6a1 1 0 1 0-2 0v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5Z" />
            <path fill="currentColor" d="M15 2a1 1 0 1 0 0 2h3.59l-5.3 5.3a1 1 0 0 0 1.42 1.4L20 5.42V9a1 1 0 1 0 2 0V3a1 1 0 0 0-1-1h-6ZM8 9.27v6.46a.75.75 0 0 0 1.14.64l5.24-3.23a.75.75 0 0 0 0-1.28L9.14 8.63A.75.75 0 0 0 8 9.27Z" />
        </svg>
    );
}

const OpenButton = ErrorBoundary.wrap(({ mimeType, downloadURL, isVisualMediaType }: ToolbarProps) => {
    if (!isVisualMediaType || (mimeType[0] !== "video" && !isVideoUrl(downloadURL))) return null;

    return (
        <Tooltip text="Open in mpv">
            {tooltipProps => (
                <Clickable {...tooltipProps} focusProps={{ offset: 2 }} className={ButtonClasses.hoverButton} onClick={() => openInMpv(downloadURL)}>
                    <PlayExternalIcon />
                </Clickable>
            )}
        </Tooltip>
    );
}, { noop: true });

function contextMenuPatch(groupId: string, keys: string[]): NavContextMenuPatchCallback {
    return (children, props: MenuProps) => {
        const video = props.target instanceof HTMLVideoElement ? props.target : undefined;
        if (video?.loop && video.autoplay && video.muted) return;

        const { mediaItem } = props;
        const url = keys.map(key => props[key]).find(isVideoUrl)
            ?? (mediaItem?.contentType?.startsWith("video/") ? getHttpUrl(mediaItem.url)?.href : undefined)
            ?? getHttpUrl(video?.currentSrc || video?.src)?.href;
        if (!url) return;

        (findGroupChildrenByChildId(groupId, children) ?? children).push(
            <Menu.MenuItem id="open-in-mpv" label="Open in mpv" icon={PlayExternalIcon} action={() => openInMpv(url)} />
        );
    };
}

export default definePlugin({
    name: "OpenInMpv",
    description: "Opens video attachments and embeds in mpv.",
    tags: ["Media"],
    authors: [EquicordDevs.greyxp1],
    settings,
    patches: [
        {
            find: '["VIDEO","CLIP","AUDIO"]',
            replacement: {
                match: /(?<=\[\i>0&&\i\.length>0.{0,150}?children:)(?:\[|\i\.slice\(\i\))/,
                replace: (children: string) => children === "["
                    ? "[$self.renderButton(arguments[0]),"
                    : `${children}.toSpliced(0,0,$self.renderButton(arguments[0]))`
            }
        },
        {
            find: "shouldUnmuteOnFirstInteraction()",
            replacement: {
                match: /(?<=handleVideoClick=(\i)=>\{)/,
                replace: "if($self.handleVideoClick($1,this))return;"
            }
        }
    ],
    contextMenus: {
        "message": contextMenuPatch("copy-link", ["itemHref", "itemSrc"]),
        "image-context": contextMenuPatch("copy-native-link", ["src", "href"])
    },

    renderButton: (props: ToolbarProps) => <OpenButton key="open-in-mpv" {...props} />,

    handleVideoClick(event: MouseEvent, { props, state }: MediaPlayer) {
        if (!settings.store.openOnClick || props.type !== "VIDEO" || props.playable === false || state.playing || state.hasClickedPlay) return false;
        if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey || !getHttpUrl(props.src)) return false;

        event.stopPropagation();
        openInMpv(props.src);
        return true;
    }
});
