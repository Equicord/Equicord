/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface DiffPart {
    type: "added" | "removed" | "unchanged";
    text: string;
}

function tokenizeMessage(text: string): string[] {
    const tokens: string[] = [];
    let i = 0;

    while (i < text.length) {
        // handle Discord custom emojis: <:name:id> or <a:name:id>
        if (text[i] === "<" && (text.slice(i + 1, i + 3) === ":" || text.slice(i + 1, i + 3) === "a:")) {
            const endIndex = text.indexOf(">", i);
            if (endIndex !== -1) {
                tokens.push(text.slice(i, endIndex + 1));
                i = endIndex + 1;
                continue;
            }
        }

        // handle mentions: <@id>, <@!id>, <@&id>, <#id>
        if (text[i] === "<" && text[i + 1] === "@" ||
            (text[i] === "<" && text[i + 1] === "#")) {
            const endIndex = text.indexOf(">", i);
            if (endIndex !== -1) {
                tokens.push(text.slice(i, endIndex + 1));
                i = endIndex + 1;
                continue;
            }
        }

        const WORD_RE = /[\p{L}\p{N}_]+/uy;
        WORD_RE.lastIndex = i;
        const word = WORD_RE.exec(text);
        if (word) {
            tokens.push(word[0]);
            i += word[0].length;
            continue;
        }

        // handle regular characters (including Unicode emojis)
        const char = Array.from(text.slice(i))[0];
        tokens.push(char);
        i += char.length;
    }

    return tokens;
}

// chooses whether to keep the char diffs or diff the entire word
function refineWordEdit(removed: string, added: string): DiffPart[] | null {
    const PATTERN = /^[\p{L}\p{N}_]+$/u;
    if (!PATTERN.test(removed) || !PATTERN.test(added)) return null;

    const parts = diffTokens(Array.from(removed), Array.from(added));
    const kept = parts.reduce((n, p) => p.type === "unchanged" ? n + p.text.length : n, 0);
    return kept * 2 > Math.max(removed.length, added.length) ? parts : null;
}

export function createWordDiff(oldText: string, newText: string): DiffPart[] {
    // suffix shit, if oldText is shorter than newText and newText starts with oldText
    if (oldText.length < newText.length && newText.startsWith(oldText)) {
        const added = newText.slice(oldText.length);
        const parts: DiffPart[] = [];
        if (oldText.length > 0) {
            parts.push({ type: "unchanged", text: oldText });
        }
        parts.push({ type: "added", text: added });
        return parts;
    }

    // For complex cases, fall back to LCS algorithm
    const wordParts = diffTokens(tokenizeMessage(oldText), tokenizeMessage(newText));
    const result: DiffPart[] = [];
    for (let i = 0; i < wordParts.length; i++) {
        const part = wordParts[i];
        const next = wordParts[i + 1];
    
        if (next && part.type !== "unchanged" && next.type !== "unchanged") {
            const [removed, added] = part.type === "removed" ? [part, next] : [next, part];
            const refined = refineWordEdit(removed.text, added.text);
            if (refined) {
                result.push(...refined);
                i++;
                continue;
            }
        }
        result.push(part);
    }
    return result;
}

function diffTokens(oldChars: string[], newChars: string[]): DiffPart[] {
    const dp: number[][] = [];

    for (let i = 0; i <= oldChars.length; i++) {
        dp[i] = [];
        for (let j = 0; j <= newChars.length; j++) {
            dp[i][j] = 0;
        }
    }

    for (let i = 1; i <= oldChars.length; i++) {
        for (let j = 1; j <= newChars.length; j++) {
            if (oldChars[i - 1] === newChars[j - 1]) {
                dp[i][j] = dp[i - 1][j - 1] + 1;
            } else {
                dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
            }
        }
    }

    let i = oldChars.length;
    let j = newChars.length;

    const diffParts: DiffPart[] = [];

    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && oldChars[i - 1] === newChars[j - 1]) {
            diffParts.unshift({ type: "unchanged", text: oldChars[i - 1] });
            i--;
            j--;
        } else if (j > 0 && (i === 0 || dp[i][j - 1] > dp[i - 1][j])) {
            diffParts.unshift({ type: "added", text: newChars[j - 1] });
            j--;
        } else if (i > 0) {
            diffParts.unshift({ type: "removed", text: oldChars[i - 1] });
            i--;
        }
    }

    const groupedParts: DiffPart[] = [];
    for (const part of diffParts) {
        const lastPart = groupedParts[groupedParts.length - 1];
        if (lastPart && lastPart.type === part.type) {
            lastPart.text += part.text;
        } else {
            groupedParts.push(part);
        }
    }

    return groupedParts;
}

export function createMessageDiff(previousContent: string, currentContent: string): DiffPart[] {
    return createWordDiff(previousContent, currentContent);
}
