/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { showNotification } from "@api/Notifications";
import type { RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, React, SelectedChannelStore, useEffect, useState } from "@webpack/common";

import { hideController } from "./hideStore";
import { getHiddenRecords, subscribeHidden } from "./storage";

function formatShortTime(ts: number): string {
    try {
        return new Date(ts).toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return "";
    }
}

function HiddenManagerModalContent({ modalProps }: { modalProps: RenderModalProps; }) {
    const [, setTick] = useState(0);
    const [scope, setScope] = useState<"current" | "all">("current");
    const [search, setSearch] = useState("");

    useEffect(() => {
        const unsub1 = subscribeHidden(() => setTick(t => t + 1));
        const unsub2 = hideController.subscribe(() => setTick(t => t + 1));
        return () => {
            unsub1();
            unsub2();
        };
    }, []);

    const currentChannelId = SelectedChannelStore.getChannelId() ?? null;
    const allRecords = getHiddenRecords();
    const peekOn = hideController.isPeekMode();

    const currentChatRecords = currentChannelId
        ? allRecords.filter(r => r.channelId === currentChannelId)
        : [];

    const baseList = scope === "current" && currentChannelId ? currentChatRecords : allRecords;
    const q = search.trim().toLowerCase();
    const filtered = baseList.filter(r => {
        if (!q) return true;
        return (
            r.authorName.toLowerCase().includes(q) ||
            r.content.toLowerCase().includes(q) ||
            r.channelName.toLowerCase().includes(q)
        );
    });

    return (
        <Modal
            {...modalProps}
            title={
                <div className="hm-modal-title-group">
                    <span className="hm-modal-title">LocalHideMessages</span>
                    <span className="hm-badge info">{allRecords.length} Hidden Locally</span>
                    {peekOn && <span className="hm-badge warn">PEEK MODE ON</span>}
                </div>
            }
        >
            <div className="hm-modal">
                <div className="hm-section">
                    <div className="hm-row-between">
                        <div className="hm-tabs">
                            <button
                                type="button"
                                className={`hm-tab ${scope === "current" ? "active" : ""}`}
                                onClick={() => setScope("current")}
                            >
                                This Chat ({currentChatRecords.length})
                            </button>
                            <button
                                type="button"
                                className={`hm-tab ${scope === "all" ? "active" : ""}`}
                                onClick={() => setScope("all")}
                            >
                                All Chats ({allRecords.length})
                            </button>
                        </div>

                        <div className="hm-btns">
                            <button
                                type="button"
                                className={`hm-btn ${peekOn ? "warn" : ""}`}
                                title="Temporarily display hidden messages faded in chat"
                                onClick={() => hideController.togglePeekMode()}
                            >
                                Peek: {peekOn ? "ON" : "OFF"}
                            </button>
                            {currentChannelId && currentChatRecords.length > 0 && (
                                <button
                                    type="button"
                                    className="hm-btn"
                                    onClick={() => hideController.restoreChannel(currentChannelId)}
                                >
                                    Restore Chat
                                </button>
                            )}
                            {allRecords.length > 0 && (
                                <button
                                    type="button"
                                    className="hm-btn danger"
                                    onClick={() => {
                                        const count = hideController.restoreAll();
                                        showNotification({
                                            title: "LocalHideMessages",
                                            body: `Restored all ${count} hidden message(s).`,
                                        });
                                    }}
                                >
                                    Restore All
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="hm-search-row">
                        <input
                            type="text"
                            className="hm-search"
                            placeholder="Search hidden messages by text, author, or chat..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                        {search && (
                            <button type="button" className="hm-btn" onClick={() => setSearch("")}>
                                أ—
                            </button>
                        )}
                        <button
                            type="button"
                            className="hm-btn primary"
                            onClick={() => {
                                modalProps.onClose();
                                hideController.setSelectMode(true);
                            }}
                        >
                            + Multi-Select
                        </button>
                    </div>
                </div>

                <div className="hm-list">
                    {filtered.length === 0 ? (
                        <div className="hm-empty">
                            {allRecords.length === 0
                                ? "No messages hidden yet. Right-click any message (or click â€¢â€¢â€¢) to hide it locally."
                                : "No hidden messages match your search."}
                        </div>
                    ) : (
                        filtered.map(rec => (
                            <div key={rec.id} className="hm-item">
                                <div className="hm-item-body">
                                    <div className="hm-item-top">
                                        <span className="hm-author">{rec.authorName}</span>
                                        <span className="hm-badge">{rec.channelName}</span>
                                        <span className="hm-time">{formatShortTime(rec.messageTimestamp)}</span>
                                    </div>
                                    <div className="hm-content">{rec.content}</div>
                                </div>
                                <button
                                    type="button"
                                    className="hm-btn"
                                    title="Make this message visible again"
                                    onClick={() => hideController.restoreMessage(rec.id)}
                                >
                                    Restore
                                </button>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </Modal>
    );
}

export function openHiddenManagerModal() {
    openModal(modalProps => <HiddenManagerModalContent modalProps={modalProps} />);
}
