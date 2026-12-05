/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface DiffPart {
    type: "added" | "removed" | "unchanged";
    text: string;
}

type TokenKind = "word" | "space" | "punct" | "atomic";

interface Token {
    text: string;
    kind: TokenKind;
}

interface TokenOp<T> {
    type: DiffPart["type"];
    token: T;
}

type Segment =
    | { kind: "unchanged"; tokens: Token[]; }
    | { kind: "edit"; removed: Token[]; added: Token[]; refined?: DiffPart[]; };

const DISCORD_TOKEN_RE = /<(?:a?:\w+:\d+|(?:@!?|@&|#)\d+|t:-?\d+(?::[tTdDfFR])?|\/[\w -]+:\d+|id:[\w-]+)>/uy;
const URL_RE = /https?:\/\/[^\s<>]+/uy;
const KEYCAP_RE = /[0-9#*]\uFE0F?\u20E3/uy;
const WORD_RE = /[\p{L}\p{N}_][\p{L}\p{N}_\p{M}]*(?:['’][\p{L}\p{N}_][\p{L}\p{N}_\p{M}]*)*/uy;
const SPACE_RE = /\r?\n|[^\S\r\n]+/uy;
const NON_ASCII_RE = /[^\p{L}\p{N}_\s\x00-\x7F]+/uy;
const PUNCT_RE = /^\p{P}+$/u;
const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const MAX_DP_CELLS = 250_000;

function hasUnmatchedClose(str: string, open: string, close: string): boolean {
    let depth = 0;
    for (let i = 0; i < str.length; i++) {
        if (str[i] === open) depth++;
        else if (str[i] === close) depth--;
    }
    return depth < 0;
}

function trimUrl(url: string): string {
    let end = url.length;
    while (end > 0) {
        const ch = url[end - 1];
        if (".,!?;:'\"".includes(ch)) {
            end--;
        } else if (ch === ")" && hasUnmatchedClose(url.slice(0, end), "(", ")")) {
            end--;
        } else if (ch === "]" && hasUnmatchedClose(url.slice(0, end), "[", "]")) {
            end--;
        } else {
            break;
        }
    }
    return url.slice(0, end);
}

function splitGraphemes(text: string): string[] {
    return Array.from(GRAPHEME_SEGMENTER.segment(text), s => s.segment);
}

function tokenizeMessage(text: string): Token[] {
    const tokens: Token[] = [];
    let i = 0;

    while (i < text.length) {
        if (text[i] === "<") {
            DISCORD_TOKEN_RE.lastIndex = i;
            const match = DISCORD_TOKEN_RE.exec(text);
            if (match) {
                tokens.push({ text: match[0], kind: "atomic" });
                i += match[0].length;
                continue;
            }
        }

        if (text[i] === "h") {
            URL_RE.lastIndex = i;
            const match = URL_RE.exec(text);
            if (match) {
                const url = trimUrl(match[0]);
                if (url.length > url.indexOf("://") + 3) {
                    tokens.push({ text: url, kind: "atomic" });
                    i += url.length;
                    continue;
                }
            }
        }

        KEYCAP_RE.lastIndex = i;
        const keycap = KEYCAP_RE.exec(text);
        if (keycap) {
            tokens.push({ text: keycap[0], kind: "atomic" });
            i += keycap[0].length;
            continue;
        }

        WORD_RE.lastIndex = i;
        const word = WORD_RE.exec(text);
        if (word) {
            tokens.push({ text: word[0], kind: "word" });
            i += word[0].length;
            continue;
        }

        SPACE_RE.lastIndex = i;
        const space = SPACE_RE.exec(text);
        if (space) {
            tokens.push({ text: space[0], kind: "space" });
            i += space[0].length;
            continue;
        }

        if (text.charCodeAt(i) < 128) {
            tokens.push({ text: text[i], kind: "punct" });
            i++;
            continue;
        }

        NON_ASCII_RE.lastIndex = i;
        const nonAscii = NON_ASCII_RE.exec(text);
        if (nonAscii) {
            for (const { segment } of GRAPHEME_SEGMENTER.segment(nonAscii[0])) {
                tokens.push({ text: segment, kind: PUNCT_RE.test(segment) ? "punct" : "atomic" });
            }
            i += nonAscii[0].length;
            continue;
        }

        tokens.push({ text: text[i], kind: "punct" });
        i++;
    }

    return tokens;
}

function tokenWeight(token: Token): number {
    if (token.kind === "space" || token.kind === "punct") return 1;
    return Math.max(16, token.text.length * 4);
}

function diffSequence<T>(
    oldItems: T[],
    newItems: T[],
    getKey: (item: T) => string,
    getWeight?: (item: T) => number
): TokenOp<T>[] {
    let prefix = 0;
    const minLen = Math.min(oldItems.length, newItems.length);
    while (prefix < minLen && getKey(oldItems[prefix]) === getKey(newItems[prefix])) {
        prefix++;
    }

    let suffix = 0;
    while (
        suffix < minLen - prefix &&
        getKey(oldItems[oldItems.length - 1 - suffix]) === getKey(newItems[newItems.length - 1 - suffix])
    ) {
        suffix++;
    }

    const ops: TokenOp<T>[] = [];
    for (let k = 0; k < prefix; k++) {
        ops.push({ type: "unchanged", token: oldItems[k] });
    }

    const oldMid = oldItems.slice(prefix, oldItems.length - suffix);
    const newMid = newItems.slice(prefix, newItems.length - suffix);
    const n = oldMid.length;
    const m = newMid.length;

    if (n === 0 || m === 0 || n * m > MAX_DP_CELLS) {
        for (const token of oldMid) ops.push({ type: "removed", token });
        for (const token of newMid) ops.push({ type: "added", token });
    } else {
        const cols = m + 1;
        const dp = new Int32Array((n + 1) * cols);

        for (let i = 1; i <= n; i++) {
            const oldKey = getKey(oldMid[i - 1]);
            const weight = getWeight ? getWeight(oldMid[i - 1]) : 1;
            const row = i * cols;
            const prevRow = (i - 1) * cols;

            for (let j = 1; j <= m; j++) {
                if (oldKey === getKey(newMid[j - 1])) {
                    dp[row + j] = dp[prevRow + j - 1] + weight;
                } else {
                    const up = dp[prevRow + j];
                    const left = dp[row + j - 1];
                    dp[row + j] = up >= left ? up : left;
                }
            }
        }

        const midOps: TokenOp<T>[] = [];
        let i = n;
        let j = m;

        while (i > 0 || j > 0) {
            if (i > 0 && j > 0 && getKey(oldMid[i - 1]) === getKey(newMid[j - 1])) {
                midOps.push({ type: "unchanged", token: oldMid[i - 1] });
                i--;
                j--;
            } else if (j > 0 && (i === 0 || dp[i * cols + (j - 1)] >= dp[(i - 1) * cols + j])) {
                midOps.push({ type: "added", token: newMid[j - 1] });
                j--;
            } else {
                midOps.push({ type: "removed", token: oldMid[i - 1] });
                i--;
            }
        }

        for (let k = midOps.length - 1; k >= 0; k--) {
            ops.push(midOps[k]);
        }
    }

    for (let k = oldItems.length - suffix; k < oldItems.length; k++) {
        ops.push({ type: "unchanged", token: oldItems[k] });
    }

    return ops;
}

function pushPart(parts: DiffPart[], type: DiffPart["type"], text: string) {
    if (!text) return;
    const last = parts[parts.length - 1];
    if (last && last.type === type) {
        last.text += text;
    } else {
        parts.push({ type, text });
    }
}

function refineEdit(removed: Token[], added: Token[]): DiffPart[] | undefined {
    if (!removed.length || !added.length) return undefined;
    if (
        removed.some(t => t.kind === "space" || t.kind === "atomic") ||
        added.some(t => t.kind === "space" || t.kind === "atomic")
    ) {
        return undefined;
    }
    if (!removed.some(t => t.kind === "word") || !added.some(t => t.kind === "word")) {
        return undefined;
    }

    const oldGraphemes = splitGraphemes(joinTokens(removed));
    const newGraphemes = splitGraphemes(joinTokens(added));
    const ops = diffSequence(oldGraphemes, newGraphemes, s => s);

    let kept = 0;
    const parts: DiffPart[] = [];
    for (const op of ops) {
        if (op.type === "unchanged") kept++;
        pushPart(parts, op.type, op.token);
    }

    return kept * 2 > Math.max(oldGraphemes.length, newGraphemes.length) ? parts : undefined;
}

function isCollapsibleSpace(tokens: Token[]): boolean {
    return tokens.every(t => t.kind === "space" && !t.text.includes("\n"));
}

function joinTokens(tokens: Token[]): string {
    return tokens.map(t => t.text).join("");
}

export function createWordDiff(oldText: string, newText: string): DiffPart[] {
    if (oldText === newText) {
        return oldText ? [{ type: "unchanged", text: oldText }] : [];
    }

    const ops = diffSequence(tokenizeMessage(oldText), tokenizeMessage(newText), t => t.text, tokenWeight);
    const segments: Segment[] = [];

    for (const op of ops) {
        const last = segments[segments.length - 1];
        if (op.type === "unchanged") {
            if (last?.kind === "unchanged") {
                last.tokens.push(op.token);
            } else {
                segments.push({ kind: "unchanged", tokens: [op.token] });
            }
        } else if (last?.kind === "edit") {
            if (op.type === "removed") last.removed.push(op.token);
            else last.added.push(op.token);
        } else {
            segments.push({
                kind: "edit",
                removed: op.type === "removed" ? [op.token] : [],
                added: op.type === "added" ? [op.token] : [],
            });
        }
    }

    for (const seg of segments) {
        if (seg.kind === "edit") {
            seg.refined = refineEdit(seg.removed, seg.added);
        }
    }

    const merged: Segment[] = [];
    for (const seg of segments) {
        const prev = merged[merged.length - 1];
        const prevEdit = merged[merged.length - 2];
        if (
            seg.kind === "edit" &&
            !seg.refined &&
            prev?.kind === "unchanged" &&
            isCollapsibleSpace(prev.tokens) &&
            prevEdit?.kind === "edit" &&
            !prevEdit.refined
        ) {
            merged.pop();
            prevEdit.removed.push(...prev.tokens, ...seg.removed);
            prevEdit.added.push(...prev.tokens, ...seg.added);
            continue;
        }
        merged.push(seg);
    }

    const result: DiffPart[] = [];
    for (const seg of merged) {
        if (seg.kind === "unchanged") {
            pushPart(result, "unchanged", joinTokens(seg.tokens));
        } else if (seg.refined) {
            for (const part of seg.refined) {
                pushPart(result, part.type, part.text);
            }
        } else {
            pushPart(result, "removed", joinTokens(seg.removed));
            pushPart(result, "added", joinTokens(seg.added));
        }
    }

    return result;
}

export function createMessageDiff(previousContent: string, currentContent: string): DiffPart[] {
    return createWordDiff(previousContent, currentContent);
}
