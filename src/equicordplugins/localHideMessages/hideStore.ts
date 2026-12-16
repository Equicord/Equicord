/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { updateMessage } from "@api/MessageUpdater";
import { showNotification } from "@api/Notifications";
import type { Message } from "@vencord/discord-types";
import {
    ChannelStore,
    GuildStore,
    MessageStore,
    SelectedChannelStore,
    UserStore,
} from "@webpack/common";

import { settings } from "./settings";
import {
    addHiddenRecords,
    clearAllHiddenRecords,
    getHiddenRecords,
    HiddenMessageRecord,
    isMessageHidden,
    loadHiddenRecords,
    removeHiddenByChannel,
    removeHiddenByIds,
} from "./storage";

interface SelectedRef {
    channelId: string;
    messageId: string;
}

function matchesHotkey(e: KeyboardEvent, hotkeyStr: string): boolean {
    const raw = (hotkeyStr || "").trim().toLowerCase();
    if (!raw) return false;
    const parts = raw.split("+").map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) return false;

    const mainKey = parts[parts.length - 1];
    const needCtrl = parts.includes("ctrl") || parts.includes("control");
    const needAlt = parts.includes("alt");
    const needShift = parts.includes("shift");

    const ek = (e.key || "").toLowerCase();
    const ec = (e.code || "").toLowerCase();
    const matched =
        ek === mainKey ||
        ec === mainKey ||
        (mainKey.length === 1 && /^[a-z]$/.test(mainKey) && ec === "key" + mainKey) ||
        (mainKey.length === 1 && /^[0-9]$/.test(mainKey) && ec === "digit" + mainKey);

    return matched && e.ctrlKey === needCtrl && e.altKey === needAlt && e.shiftKey === needShift;
}

function isTypingElement(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;
    return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

class HideMessageController {
    private running = false;
    private selectMode = false;
    private peekMode = false;
    private selected = new Map<string, SelectedRef>();
    private lastClickedId: string | null = null;
    private lastHiddenBatch: string[] = [];
    private listeners = new Set<() => void>();

    private boundKeyDown = (e: KeyboardEvent) => {
        if (!this.running || e.repeat) return;

        const hotkey = settings.store.toggleHotkey || "";
        if (hotkey && matchesHotkey(e, hotkey)) {
            e.preventDefault();
            e.stopPropagation();
            this.toggleSelectMode();
            return;
        }

        if (!this.selectMode) return;

        if (e.key === "Escape") {
            e.preventDefault();
            this.setSelectMode(false);
            return;
        }

        if (e.key === "Delete" && !isTypingElement(e.target) && this.selected.size > 0) {
            e.preventDefault();
            this.hideSelectedMessages();
        }
    };

    public async start() {
        if (this.running) return;
        this.running = true;

        window.addEventListener("keydown", this.boundKeyDown, true);
        await loadHiddenRecords();

        // Re-render already mounted messages in the active channel once DataStore finishes loading
        this.refreshCurrentChannel();
        this.emit();
    }

    public stop() {
        if (!this.running) return;
        this.running = false;

        window.removeEventListener("keydown", this.boundKeyDown, true);
        this.selectMode = false;
        this.peekMode = false;
        this.selected.clear();
        this.lastClickedId = null;

        this.refreshCurrentChannel();
        this.emit();
    }

    public subscribe(fn: () => void): () => void {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    private emit() {
        this.listeners.forEach(fn => {
            try {
                fn();
            } catch {}
        });
    }

    public isRunning(): boolean {
        return this.running;
    }

    public isSelectMode(): boolean {
        return this.selectMode;
    }

    public isPeekMode(): boolean {
        return this.peekMode;
    }

    public getSelectedCount(): number {
        return this.selected.size;
    }

    public getHiddenCount(): number {
        return getHiddenRecords().length;
    }

    public canUndoLastHide(): boolean {
        return this.lastHiddenBatch.length > 0;
    }

    public getMessageClassName(message?: Message | null): string {
        if (!this.running || !message?.id) return "";

        const hidden = isMessageHidden(message.id);
        if (hidden) {
            return this.peekMode ? "hm-peek " : "hm-hidden ";
        }

        if (this.selectMode) {
            return this.selected.has(message.id)
                ? "hm-selectable hm-selected "
                : "hm-selectable ";
        }

        return "";
    }

    public getMessageClickHandler(message?: Message | null): ((e: React.MouseEvent) => void) | undefined {
        if (!this.running || !this.selectMode || !message?.id) return undefined;
        if (isMessageHidden(message.id)) return undefined;

        return (e: React.MouseEvent) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();

            const channelId = message.channel_id || SelectedChannelStore.getChannelId();
            if (!channelId) return;

            if (e.shiftKey && this.lastClickedId) {
                this.selectRange(channelId, this.lastClickedId, message.id);
            } else {
                this.toggleMessageSelection(channelId, message.id);
            }
            this.lastClickedId = message.id;
        };
    }

    private getChannelMessages(channelId: string): Message[] {
        try {
            const cache = MessageStore.getMessages(channelId) as unknown as {
                toArray?: () => Message[];
                _array?: Message[];
            } | undefined;
            if (!cache) return [];
            if (typeof cache.toArray === "function") return cache.toArray();
            if (Array.isArray(cache._array)) return cache._array;
        } catch {}
        return [];
    }

    private refreshMessage(channelId: string, messageId: string) {
        try {
            updateMessage(channelId, messageId);
        } catch {}
    }

    private refreshMessages(refs: Array<{ channelId: string; messageId: string; }>) {
        for (const ref of refs) {
            this.refreshMessage(ref.channelId, ref.messageId);
        }
    }

    public refreshCurrentChannel() {
        const channelId = SelectedChannelStore.getChannelId();
        if (!channelId) return;
        const list = this.getChannelMessages(channelId);
        for (const msg of list) {
            if (msg?.id) this.refreshMessage(channelId, msg.id);
        }
    }

    public togglePeekMode() {
        this.peekMode = !this.peekMode;
        const channelId = SelectedChannelStore.getChannelId();
        if (channelId) {
            const hiddenInChat = getHiddenRecords().filter(r => r.channelId === channelId);
            this.refreshMessages(hiddenInChat.map(r => ({ channelId: r.channelId, messageId: r.id })));
        }
        if (settings.store.showToasts) {
            showNotification({
                title: "LocalHideMessages",
                body: this.peekMode
                    ? "Peek Mode ON â€” Hidden messages are temporarily visible."
                    : "Peek Mode OFF â€” Hidden messages concealed again.",
            });
        }
        this.emit();
    }

    public toggleSelectMode() {
        this.setSelectMode(!this.selectMode);
    }

    public setSelectMode(enabled: boolean) {
        if (this.selectMode === enabled) return;
        this.selectMode = enabled;

        if (!enabled) {
            this.selected.clear();
            this.lastClickedId = null;
        }

        this.refreshCurrentChannel();
        this.emit();
    }

    public startSelectWithMessage(channelId: string, messageId: string) {
        const wasEnabled = this.selectMode;
        this.selectMode = true;
        this.selected.set(messageId, { channelId, messageId });
        this.lastClickedId = messageId;

        if (!wasEnabled) {
            this.refreshCurrentChannel();
        } else {
            this.refreshMessage(channelId, messageId);
        }
        this.emit();
    }

    public toggleMessageSelection(channelId: string, messageId: string) {
        if (this.selected.has(messageId)) {
            this.selected.delete(messageId);
        } else {
            this.selected.set(messageId, { channelId, messageId });
        }
        this.refreshMessage(channelId, messageId);
        this.emit();
    }

    public clearSelection() {
        const prev = Array.from(this.selected.values());
        this.selected.clear();
        this.lastClickedId = null;
        this.refreshMessages(prev);
        this.emit();
    }

    public selectAllInCurrentChat() {
        const channelId = SelectedChannelStore.getChannelId();
        if (!channelId) return;

        const list = this.getChannelMessages(channelId);
        const toRefresh: SelectedRef[] = [];

        for (const msg of list) {
            if (!msg?.id || isMessageHidden(msg.id)) continue;
            if (!this.selected.has(msg.id)) {
                const ref = { channelId, messageId: msg.id };
                this.selected.set(msg.id, ref);
                toRefresh.push(ref);
            }
        }

        this.refreshMessages(toRefresh);
        this.emit();
    }

    private selectRange(channelId: string, fromId: string, toId: string) {
        const list = this.getChannelMessages(channelId).filter(m => m?.id && !isMessageHidden(m.id));
        const i1 = list.findIndex(m => m.id === fromId);
        const i2 = list.findIndex(m => m.id === toId);

        if (i1 === -1 || i2 === -1) {
            this.toggleMessageSelection(channelId, toId);
            return;
        }

        const start = Math.min(i1, i2);
        const end = Math.max(i1, i2);
        const toRefresh: SelectedRef[] = [];

        for (let i = start; i <= end; i++) {
            const msg = list[i];
            if (!this.selected.has(msg.id)) {
                const ref = { channelId, messageId: msg.id };
                this.selected.set(msg.id, ref);
                toRefresh.push(ref);
            }
        }

        this.refreshMessages(toRefresh);
        this.emit();
    }

    private resolveChannelName(channelId: string): string {
        try {
            const ch = ChannelStore.getChannel(channelId) as unknown as {
                name?: string;
                guild_id?: string;
                type?: number;
                recipients?: string[];
                rawRecipients?: Array<{ id?: string; username?: string; global_name?: string; }>;
            } | undefined;

            if (!ch) return `Chat ${channelId.slice(-4)}`;
            if (ch.name) {
                const gName = ch.guild_id ? GuildStore.getGuild(ch.guild_id)?.name : null;
                return gName ? `#${ch.name} (${gName})` : `#${ch.name}`;
            }
            if (ch.type === 1) {
                const recipientId = ch.recipients?.[0] ?? ch.rawRecipients?.[0]?.id;
                const u = recipientId ? UserStore.getUser(recipientId) : undefined;
                const raw = ch.rawRecipients?.[0];
                const name = u?.globalName || u?.username || raw?.global_name || raw?.username;
                return name ? `DM: ${name}` : "Direct Message";
            }
            if (ch.type === 3) return "Group DM";
        } catch {}
        return `Chat ${channelId.slice(-4)}`;
    }

    private buildRecord(channelId: string, messageId: string, rawMsg?: Message): HiddenMessageRecord {
        const msg = rawMsg ?? MessageStore.getMessage(channelId, messageId);

        let authorName = "Unknown";
        let content = "[Message]";
        let messageTimestamp = Date.now();

        if (msg) {
            authorName = msg.author?.globalName || msg.author?.username || "Unknown";

            const rawText = typeof msg.content === "string" ? msg.content.trim() : "";
            if (rawText) {
                content = rawText.slice(0, 180);
            } else if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
                content = `[${msg.attachments.length} Attachment${msg.attachments.length > 1 ? "s" : ""}]`;
            } else if (Array.isArray(msg.embeds) && msg.embeds.length > 0) {
                content = "[Embed]";
            } else if (Array.isArray(msg.stickerItems) && msg.stickerItems.length > 0) {
                content = "[Sticker]";
            }

            if (msg.timestamp) {
                const parsed = typeof msg.timestamp === "number"
                    ? msg.timestamp
                    : typeof (msg.timestamp as { valueOf?: () => number; }).valueOf === "function"
                        ? (msg.timestamp as { valueOf: () => number; }).valueOf()
                        : Date.parse(String(msg.timestamp));
                if (Number.isFinite(parsed) && parsed > 0) {
                    messageTimestamp = parsed;
                }
            }
        }

        return {
            id: messageId,
            channelId,
            channelName: this.resolveChannelName(channelId),
            authorName,
            content,
            messageTimestamp,
            hiddenAt: Date.now(),
        };
    }

    public hideSingleMessage(message: Message, fallbackChannelId?: string) {
        const msgId = message?.id;
        const chId = message?.channel_id || fallbackChannelId || SelectedChannelStore.getChannelId() || "";
        if (!msgId || !chId) return;

        const rec = this.buildRecord(chId, msgId, message);
        const added = addHiddenRecords([rec]);
        if (added.length > 0) {
            this.lastHiddenBatch = [msgId];
            this.selected.delete(msgId);
            if (this.peekMode) this.peekMode = false;

            this.refreshMessage(chId, msgId);
            if (settings.store.showToasts) {
                showNotification({
                    title: "LocalHideMessages",
                    body: "Message hidden for you only (still visible to others).",
                });
            }
            this.emit();
        }
    }

    public hideSelectedMessages() {
        if (this.selected.size === 0) return;

        const refs = Array.from(this.selected.values());
        const built = refs.map(ref => this.buildRecord(ref.channelId, ref.messageId));
        const added = addHiddenRecords(built);

        if (added.length > 0) {
            this.lastHiddenBatch = added.map(r => r.id);
            if (this.peekMode) this.peekMode = false;

            if (settings.store.showToasts) {
                showNotification({
                    title: "LocalHideMessages",
                    body: `Hidden ${added.length} message(s) for you only.`,
                });
            }
        }

        this.setSelectMode(false);
    }

    public undoLastHide() {
        if (this.lastHiddenBatch.length === 0) return;
        const restored = removeHiddenByIds(this.lastHiddenBatch);
        this.lastHiddenBatch = [];
        this.refreshMessages(restored.map(r => ({ channelId: r.channelId, messageId: r.id })));
        if (restored.length > 0 && settings.store.showToasts) {
            showNotification({
                title: "LocalHideMessages",
                body: `Restored ${restored.length} message(s).`,
            });
        }
        this.emit();
    }

    public restoreMessage(messageId: string) {
        const restored = removeHiddenByIds([messageId]);
        this.refreshMessages(restored.map(r => ({ channelId: r.channelId, messageId: r.id })));
        this.emit();
    }

    public restoreChannel(channelId: string): number {
        const restored = removeHiddenByChannel(channelId);
        this.refreshMessages(restored.map(r => ({ channelId: r.channelId, messageId: r.id })));
        if (restored.length > 0 && settings.store.showToasts) {
            showNotification({
                title: "LocalHideMessages",
                body: `Restored ${restored.length} message(s) in this chat.`,
            });
        }
        this.emit();
        return restored.length;
    }

    public restoreAll(): number {
        this.lastHiddenBatch = [];
        const restored = clearAllHiddenRecords();
        const activeChannelId = SelectedChannelStore.getChannelId();
        if (activeChannelId) {
            const inActive = restored.filter(r => r.channelId === activeChannelId);
            this.refreshMessages(inActive.map(r => ({ channelId: r.channelId, messageId: r.id })));
        }
        this.emit();
        return restored.length;
    }
}

export const hideController = new HideMessageController();
