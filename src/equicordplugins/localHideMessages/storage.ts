/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";

const STORE_KEY = "HideMessage_Hidden_v1";

export interface HiddenMessageRecord {
    id: string;
    channelId: string;
    channelName: string;
    authorName: string;
    content: string;
    messageTimestamp: number;
    hiddenAt: number;
}

let records: HiddenMessageRecord[] = [];
let hiddenIdSet = new Set<string>();
let saveTimer: number | null = null;
const listeners = new Set<() => void>();

function rebuildSet() {
    hiddenIdSet = new Set(records.map(r => r.id));
}

function notify() {
    listeners.forEach(fn => {
        try {
            fn();
        } catch {}
    });
}

function scheduleSave() {
    if (saveTimer !== null) return;
    saveTimer = window.setTimeout(() => {
        saveTimer = null;
        DataStore.set(STORE_KEY, records).catch(() => {});
    }, 400);
}

export function subscribeHidden(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function getHiddenRecords(): HiddenMessageRecord[] {
    return records;
}

export function isMessageHidden(messageId: string): boolean {
    return hiddenIdSet.has(messageId);
}

export async function loadHiddenRecords(): Promise<HiddenMessageRecord[]> {
    try {
        const saved = await DataStore.get<HiddenMessageRecord[]>(STORE_KEY);
        if (Array.isArray(saved)) {
            records = saved.filter(r => r && typeof r.id === "string" && typeof r.channelId === "string");
        }
    } catch {
        records = [];
    }
    rebuildSet();
    notify();
    return records;
}

export function addHiddenRecords(newItems: HiddenMessageRecord[]): HiddenMessageRecord[] {
    const added: HiddenMessageRecord[] = [];
    for (const item of newItems) {
        if (!item.id || hiddenIdSet.has(item.id)) continue;
        hiddenIdSet.add(item.id);
        added.push(item);
    }
    if (added.length === 0) return [];
    records = [...added, ...records];
    scheduleSave();
    notify();
    return added;
}

export function removeHiddenByIds(ids: string[]): HiddenMessageRecord[] {
    if (ids.length === 0) return [];
    const target = new Set(ids);
    const removed: HiddenMessageRecord[] = [];
    records = records.filter(r => {
        if (target.has(r.id)) {
            removed.push(r);
            return false;
        }
        return true;
    });
    if (removed.length > 0) {
        rebuildSet();
        scheduleSave();
        notify();
    }
    return removed;
}

export function removeHiddenByChannel(channelId: string): HiddenMessageRecord[] {
    const removed: HiddenMessageRecord[] = [];
    records = records.filter(r => {
        if (r.channelId === channelId) {
            removed.push(r);
            return false;
        }
        return true;
    });
    if (removed.length > 0) {
        rebuildSet();
        scheduleSave();
        notify();
    }
    return removed;
}

export function clearAllHiddenRecords(): HiddenMessageRecord[] {
    if (records.length === 0) return [];
    const removed = records;
    records = [];
    hiddenIdSet.clear();
    DataStore.set(STORE_KEY, []).catch(() => {});
    notify();
    return removed;
}
