/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2022 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";

const settings = definePluginSettings({
    keybind: {
        type: OptionType.STRING,
        description: "Toggle keybind (e.g. ctrl+alt+s)",
        default: "ctrl+alt+s"
    },
    hideDMs: {
        type: OptionType.BOOLEAN,
        description: "Hide the direct messages list",
        default: true
    },
    fakeNames: {
        type: OptionType.BOOLEAN,
        description: "Replace visible usernames with placeholder names",
        default: true
    },
    fakeAvatars: {
        type: OptionType.BOOLEAN,
        description: "Replace visible avatars with a placeholder image",
        default: true
    }
});

const FAKE_NAMES = [
    "Alex", "Sam", "Jordan", "Taylor", "Riley", "Morgan", "Casey", "Jamie",
    "Avery", "Quinn", "Skyler", "Drew", "Parker", "Reese", "Rowan", "Blake",
    "Cameron", "Dakota", "Emerson", "Finley"
];

const FAKE_AVATAR =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
        `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 128 128'>
<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
<stop offset='0' stop-color='#5865f2'/><stop offset='1' stop-color='#eb459e'/>
</linearGradient></defs>
<rect width='128' height='128' fill='url(#g)'/>
<circle cx='64' cy='50' r='22' fill='#fff' fill-opacity='.85'/>
<path d='M20 118c0-26 20-42 44-42s44 16 44 42z' fill='#fff' fill-opacity='.85'/>
</svg>`
    );

const NAME_SELECTOR = [
    '[class*="username_"]',
    '[class*="usernameInner"]',
    '[class*="nameAndDecorators"] [class*="name_"]',
    '[class*="memberInner"] [class*="name_"]'
].join(",");

const STYLE_ID = "vc-streamer-shot-style";

let active = false;
let observer: MutationObserver | null = null;
let raf = 0;
const originals = new WeakMap<Text, string>();
const touched = new Set<Text>();

function hash(s: string) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
}

function fakeName(original: string) {
    return FAKE_NAMES[hash(original) % FAKE_NAMES.length];
}

function buildCss() {
    let css = "";
    if (settings.store.hideDMs) {
        css += `
        ul[aria-label="Direct Messages"],
        ul[aria-label="الرسائل المباشرة"],
        [class*="privateChannels"] [class*="scroller"] { visibility: hidden !important; }
        `;
    }
    if (settings.store.fakeAvatars) {
        css += `
        img[src*="cdn.discordapp.com/avatars/"],
        img[src*="/guilds/"][src*="/avatars/"],
        img[class*="avatar"] { content: url("${FAKE_AVATAR}") !important; object-fit: cover; }
        [class*="avatar"] [style*="background-image"] { background-image: url("${FAKE_AVATAR}") !important; }
        `;
    }
    return css;
}

function applyNames() {
    if (!active || !settings.store.fakeNames) return;

    document.querySelectorAll(NAME_SELECTOR).forEach(el => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
            const text = node as Text;
            const value = text.nodeValue ?? "";
            if (!value.trim()) continue;

            if (!originals.has(text)) {
                originals.set(text, value);
                touched.add(text);
            } else if (value !== fakeName(originals.get(text)!)) {
                originals.set(text, value);
            }

            const replacement = fakeName(originals.get(text)!);
            if (value !== replacement) text.nodeValue = replacement;
        }
    });
}

function restoreNames() {
    touched.forEach(text => {
        const original = originals.get(text);
        if (original !== undefined) text.nodeValue = original;
        originals.delete(text);
    });
    touched.clear();
}

function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
        raf = 0;
        applyNames();
    });
}

function startObserver() {
    if (!observer) observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
}

function enable() {
    active = true;
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
        style = document.createElement("style");
        style.id = STYLE_ID;
        document.head.appendChild(style);
    }
    style.textContent = buildCss();
    applyNames();
    startObserver();
}

function disable() {
    active = false;
    document.getElementById(STYLE_ID)?.remove();
    observer?.disconnect();
    observer = null;
    if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
    }
    restoreNames();
}

function toggle() {
    active ? disable() : enable();
}

function matches(e: KeyboardEvent, combo: string) {
    const parts = combo.toLowerCase().split("+").map(s => s.trim());
    const key = parts.pop();
    return (
        e.ctrlKey === parts.includes("ctrl") &&
        e.altKey === parts.includes("alt") &&
        e.shiftKey === parts.includes("shift") &&
        e.metaKey === parts.includes("meta") &&
        e.key.toLowerCase() === key
    );
}

function onKeyDown(e: KeyboardEvent) {
    if (matches(e, settings.store.keybind)) {
        e.preventDefault();
        e.stopPropagation();
        toggle();
    }
}

export default definePlugin({
    name: "StreamerShot",
    description: "One-key privacy mode for streaming and recording: swaps visible names and avatars with placeholders and hides the DM list. Press again to restore.",
    authors: [{ name: "Rune", id: 0n }],
    settings,

    start() {
        document.addEventListener("keydown", onKeyDown, true);
    },

    stop() {
        document.removeEventListener("keydown", onKeyDown, true);
        disable();
    }
});
