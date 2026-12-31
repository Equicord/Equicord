/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { sleep } from "@utils/misc";
import { Message } from "@vencord/discord-types";
import { findByCodeLazy } from "@webpack";
import { MessageStore, showToast } from "@webpack/common";

import plugin, { ForwardOptions, settings } from ".";

interface ForwardModalOptions {
    message: Message;
    source: string;
    forwardOptions?: ForwardOptions;
    customSendHandler?: unknown;
}

interface SendOptions extends ForwardOptions {
    withMessage?: string;
}

interface Forwarder {
    sendForwards(message: Message, channelIds: string[], options: SendOptions): Promise<PromiseSettledResult<void>[]>;
}

const canForward: (message: Message) => boolean = findByCodeLazy("FORWARDABLE.has(");

let messages: Message[] = [];

export const isMultiForward = () => messages.length > 1;

export const getForwardTitle = () => messages.length > 1 ? `Forward ${messages.length} Messages To` : undefined;

export function onForward({ message, source, forwardOptions, customSendHandler }: ForwardModalOptions) {
    messages = [];

    const selection = window.getSelection();
    if (!selection?.rangeCount || forwardOptions || customSendHandler || source === "retry-modal") return;

    const { endContainer, endOffset } = selection.getRangeAt(0);
    const selected = MessageStore.getMessages(message.channel_id)._array.filter(m => {
        const element = document.getElementById(`chat-messages-${m.channel_id}-${m.id}`);
        if (!element || !selection.containsNode(element, true)) return false;
        // Triple clicking a message ends the selection at the very start of the next one
        if (endOffset === 0 && element.contains(endContainer) && !document.getElementById(`message-accessories-${m.id}`)?.contains(endContainer)) return false;
        return canForward(m);
    });

    if (selected.some(m => m.id === message.id)) messages = selected;
}

export async function forwardAll(forwarder: Forwarder, message: Message, channelIds: string[], options: SendOptions): Promise<void> {
    const queue = messages;
    const { baseDelay, randomizeDelay, cooldownCount, cooldownDelay, resendOnFail } = settings.store;
    const silent = options.withMessage?.match(/^@silent(?=\s|$)/)?.[0];
    let failed = 0;

    showToast({ text: `Forwarding ${queue.length} messages...` });

    for (const [i, m] of queue.entries()) {
        if (i > 0) {
            const cooldown = cooldownCount > 0 && i % cooldownCount === 0 ? cooldownDelay : 0;
            await sleep(baseDelay + (Math.random() * 2 - 1) * randomizeDelay + cooldown);
        }

        const isLast = i === queue.length - 1;
        const forwardOptions = m.id === message.id ? options : {};
        const results = await forwarder.sendForwards(m, channelIds, {
            ...forwardOptions,
            withMessage: isLast ? options.withMessage : silent
        });

        const failedChannels = channelIds.filter((_, index) => results[index].status === "rejected");
        if (!failedChannels.length) continue;

        if (resendOnFail) await plugin.sendForward(isLast ? options.withMessage : undefined, failedChannels.map(id => ({ id, type: "channel" })), m, forwardOptions);
        else failed++;
    }

    if (failed) showToast({ text: `Failed to forward ${failed} of ${queue.length} messages.`, variant: "critical" });
    else showToast({ text: `Forwarded ${queue.length} messages!`, variant: "success" });
}
