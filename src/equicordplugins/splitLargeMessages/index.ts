/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { MessageSendListener, SendMessageOptions } from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import { EquicordDevs } from "@utils/constants";
import { copyWithToast, getCurrentChannel, insertTextIntoChatInputBox } from "@utils/discord";
import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import definePlugin, { makeRange, OptionType } from "@utils/types";
import type { Channel, CloudUpload } from "@vencord/discord-types";
import { ChannelStore, ComponentDispatch, DraftType, FluxDispatcher, lodash, MessageActions, PermissionsBits, PermissionStore, showToast, UploadAttachmentStore, UploadManager, UserStore } from "@webpack/common";

import { splitMessage, type SplitMode } from "./splitMessage";

const MESSAGE_LIMIT = 2000;
const NITRO_MESSAGE_LIMIT = 4000;
const ATTACHMENT_LIMIT = 10;
const SLOWMODE_BUFFER_MS = 250;
const logger = new Logger("SplitLargeMessages");
const splitModes = new Set<SplitMode>(["characters", "spaces", "newlines"]);

interface MessagePart {
    content: string;
    uploads: CloudUpload[];
}

const settings = definePluginSettings({
    sendDelay: {
        type: OptionType.SLIDER,
        description: "Minimum delay between each chunk in seconds.",
        markers: makeRange(0.5, 10, 0.5),
        default: 1,
        stickToMarkers: true,
    },
    splitMode: {
        type: OptionType.SELECT,
        description: "Prefer this boundary when splitting a message.",
        options: [
            { value: "newlines", label: "Newlines", default: true },
            { value: "spaces", label: "Spaces" },
            { value: "characters", label: "Strict character limit" },
        ],
    },
    splitInSlowmode: {
        type: OptionType.BOOLEAN,
        description: "Allow splitting in slowmode when its delay is within the configured maximum.",
        default: false,
    },
    slowmodeMax: {
        type: OptionType.SLIDER,
        description: "Maximum slowmode duration allowed when splitting messages.",
        markers: makeRange(1, 30, 1),
        default: 5,
        stickToMarkers: true,
    },
});

function getMessageLimit() {
    return UserStore.getCurrentUser()?.premiumType === 2 ? NITRO_MESSAGE_LIMIT : MESSAGE_LIMIT;
}

function getSplitMode(value: unknown): SplitMode {
    return typeof value === "string" && splitModes.has(value as SplitMode)
        ? value as SplitMode
        : "newlines";
}

function canBypassSlowmode(channel: Channel) {
    return PermissionStore.can(PermissionsBits.MANAGE_MESSAGES, channel)
        || PermissionStore.can(PermissionsBits.MANAGE_CHANNELS, channel);
}

function getSendDelay(channel: Channel) {
    const configuredDelay = settings.store.sendDelay * 1000;
    const slowmodeDelay = channel.rateLimitPerUser * 1000;

    return canBypassSlowmode(channel)
        ? configuredDelay
        : Math.max(configuredDelay, slowmodeDelay + SLOWMODE_BUFFER_MS);
}

function canSplitInChannel(channel: Channel | undefined) {
    if (!channel) return false;
    if (!channel.rateLimitPerUser || canBypassSlowmode(channel)) return true;

    return settings.store.splitInSlowmode
        && channel.rateLimitPerUser <= settings.store.slowmodeMax;
}

async function sendParts(channelId: string, parts: MessagePart[], options: SendMessageOptions, delay: number) {
    let sent = 0;

    try {
        for (const [index, { content, uploads }] of parts.entries()) {
            await MessageActions.sendMessage(channelId, {
                content,
                tts: false,
                invalidEmojis: [],
                validNonShortcutEmojis: []
            }, true, {
                ...index === 0 ? options : { location: options.location },
                eagerDispatch: !uploads.length,
                attachmentsToUpload: uploads,
                onAttachmentUploadError(_file: unknown, code: unknown) {
                    throw new Error(`Attachment upload failed with code ${code}`);
                }
            });
            sent++;

            if (index < parts.length - 1) await sleep(delay);
        }
    } catch (error) {
        logger.error(`Failed after sending ${sent}/${parts.length} message parts.`, error);
        return sent;
    }

    return sent;
}

function restoreUnsentParts(channelId: string, unsentParts: MessagePart[]) {
    const unsentUploads = unsentParts.flatMap(part => part.uploads);
    if (unsentUploads.length) {
        UploadManager.setUploads({
            channelId,
            uploads: [...unsentUploads, ...UploadAttachmentStore.getUploads(channelId, DraftType.ChannelMessage)],
            draftType: DraftType.ChannelMessage
        });
    }

    const unsentContent = unsentParts.map(part => part.content).join("");
    if (!unsentContent) return;

    if (getCurrentChannel()?.id === channelId) {
        insertTextIntoChatInputBox(unsentContent);
    } else {
        copyWithToast(unsentContent, "Unsent message parts copied to clipboard.");
    }
}

const listener: MessageSendListener = (channelId, message, options) => {
    const limit = getMessageLimit();
    const uploads = [...options.uploads ?? [], ...options.attachmentsToUpload ?? []];
    if (message.content.length <= limit && uploads.length <= ATTACHMENT_LIMIT) return;
    if (options.scheduledTimestamp) return;

    const channel = ChannelStore.getChannel(channelId);
    if (!canSplitInChannel(channel)) {
        showToast({ text: "Cannot split this message because of the channel's slowmode.", variant: "critical" });
        return { cancel: true };
    }

    if (uploads.some(upload => upload.isPreparing)) {
        showToast({ text: "Wait for your clips to finish processing before sending.", variant: "critical" });
        return { cancel: true };
    }

    const chunks = splitMessage(message.content, limit, getSplitMode(settings.store.splitMode));
    const [firstUploads = [], ...otherUploads] = lodash.chunk(uploads, ATTACHMENT_LIMIT);
    const parts: MessagePart[] = [
        ...chunks.slice(0, -1).map(content => ({ content, uploads: [] })),
        { content: chunks.at(-1) ?? "", uploads: firstUploads },
        ...otherUploads.map(uploads => ({ content: "", uploads }))
    ];

    ComponentDispatch.dispatchToLastSubscribed("CLEAR_TEXT");
    UploadManager.clearAll(channelId, DraftType.ChannelMessage);
    FluxDispatcher.dispatch({ type: "DELETE_PENDING_REPLY", channelId });
    FluxDispatcher.dispatch({ type: "CLEAR_STICKER_PREVIEW", channelId, draftType: DraftType.ChannelMessage });

    sendParts(channelId, parts, options, getSendDelay(channel)).then(sent => {
        if (sent === parts.length) return;

        restoreUnsentParts(channelId, parts.slice(sent));
        showToast({ text: `Only ${sent}/${parts.length} message parts were sent.`, variant: "critical" });
    });

    return { cancel: true };
};

export default definePlugin({
    name: "SplitLargeMessages",
    description: "Splits messages that are too long or have more than 10 attachments into multiple messages.",
    dependencies: ["MessageEventsAPI"],
    tags: ["Chat", "Utility"],
    authors: [EquicordDevs.Reycko, EquicordDevs.justjxke],
    settings,
    onBeforeMessageSend: listener,

    patches: [
        {
            find: 'type:"MESSAGE_LENGTH_UPSELL"', // bypass message length check
            replacement: {
                match: /if\(\i.length>\i/,
                replace: "if(false",
            },
        },
        {
            find: ".onHideAutocomplete?", // disable file conversion
            replacement: {
                match: /(?<=getData\(\i\.type\);)if\(\i.length>\i\)/,
                replace: "if(false)",
            },
        },
        {
            find: "Unexpected mismatch between files and file metadata",
            replacement: {
                match: /\i\.\i\.getUploadCount\(\i\.id,\i\)\+\i\.length>10/,
                replace: "(arguments[2]!==0||arguments[3]?.requireConfirm===false)&&$&",
            },
        },
        {
            find: '"UploadAttachmentStore"',
            replacement: {
                match: /\.length\+\i\.length>10&&(?=(\i)!==)/,
                replace: "$&$1!==0&&",
            },
        },
    ],
});
