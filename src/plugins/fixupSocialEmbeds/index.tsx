/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Ported from https://github.com/mia-cx/equicord-plugins/blob/main/fixupSocialEmbeds/index.tsx
 */

import { MessageObject } from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { TextInput, useState } from "@webpack/common";

interface HostReplacement {
    inputHost: string;
    outputHost: string;
}

interface NormalizedHostReplacement {
    inputHost: string;
    outputHost: string;
}

const DEFAULT_REPLACEMENTS: HostReplacement[] = [
    { inputHost: "x.com", outputHost: "fixupx.com" },
    { inputHost: "instagram.com", outputHost: "hhinstagram.com" },
    { inputHost: "reddit.com", outputHost: "rxddit.com" },
    { inputHost: "bsky.app", outputHost: "fxbsky.app" },
    { inputHost: "twitter.com", outputHost: "fxtwitter.com" }
];

const URL_REGEX = /https?:\/\/[^\s<>"']+/gi;

const TRAILING_PUNCTUATION = /[.,!?;:)\]|*_~]+$/;

function normalizeHost(value: string): string {
    const trimmed = value.trim().toLowerCase();

    if (!trimmed) return "";

    const hasProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed);

    if (
        (hasProtocol && !/^https?:\/\//i.test(trimmed))
        || (!hasProtocol && /[/?#@\\\s]/.test(trimmed))
    ) {
        return "";
    }

    try {
        const url = new URL(hasProtocol ? trimmed : "https://" + trimmed);

        if (
            !url.hostname
            || url.username
            || url.password
            || url.pathname !== "/"
            || url.search
            || url.hash
            || url.port
        ) {
            return "";
        }

        return url.hostname.toLowerCase();
    } catch {
        return "";
    }
}

function normalizeReplacements(replacements: HostReplacement[]): NormalizedHostReplacement[] {
    return replacements.flatMap(rule => {
        const inputHost = normalizeHost(rule.inputHost);
        const outputHost = normalizeHost(rule.outputHost);

        return inputHost && outputHost
            ? [{ inputHost, outputHost }]
            : [];
    });
}

function matchesHost(currentHost: string, targetHost: string): boolean {
    return currentHost === targetHost
        || currentHost.endsWith(`.${targetHost}`);
}

function replaceUrlHost(
    value: string,
    replacements: NormalizedHostReplacement[]
): string {
    let url: URL;

    try {
        url = new URL(value);
    } catch {
        return value;
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
        return value;
    }

    const currentHost = url.hostname.toLowerCase();
    const replacement = replacements.find(rule =>
        matchesHost(currentHost, rule.inputHost)
    );

    if (!replacement) return value;

    const subdomain = currentHost === replacement.inputHost
        ? ""
        : currentHost.slice(0, -(replacement.inputHost.length + 1));

    url.hostname = subdomain && subdomain !== "www"
        ? `${subdomain}.${replacement.outputHost}`
        : replacement.outputHost;

    return url.toString();
}

function replaceUrlWithPunctuation(
    value: string,
    replacements: NormalizedHostReplacement[]
): string {
    const punctuation = value.match(TRAILING_PUNCTUATION)?.[0] ?? "";
    const url = punctuation ? value.slice(0, -punctuation.length) : value;

    return replaceUrlHost(url, replacements) + punctuation;
}

export function replaceSocialHosts(
    content: string,
    replacements: HostReplacement[]
): string {
    if (!/https?:\/\//i.test(content)) return content;

    const normalizedReplacements = normalizeReplacements(replacements);

    if (!normalizedReplacements.length) return content;

    return content.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]*`)/g)
        .map(part => {
            if (
                part.startsWith("```")
                || part.startsWith("~~~")
                || (part.startsWith("`") && part.endsWith("`"))
            ) {
                return part;
            }

            return part.replace(URL_REGEX, url =>
                replaceUrlWithPunctuation(url, normalizedReplacements)
            );
        })
        .join("");
}

function HostReplacementSettings() {
    const [hostReplacements, setHostReplacements] = useState<HostReplacement[]>(
        () => settings.store.hostReplacements
    );

    const update = (next: HostReplacement[]) => {
        setHostReplacements(next);
        settings.store.hostReplacements = next;
    };

    const updateRule = (index: number, changes: Partial<HostReplacement>) =>
        update(hostReplacements.map((rule, ruleIndex) =>
            ruleIndex === index ? { ...rule, ...changes } : rule
        ));

    const isInvalid = (host: string) =>
        host.trim() !== "" && normalizeHost(host) === "";

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <Paragraph>
                Replace URL hosts immediately before messages are sent or edited.
                Enter hostnames or HTTP(S) URLs. Subdomains are supported.
                Paths, query parameters, and fragments are preserved.
            </Paragraph>

            {hostReplacements.map((rule, index) => (
                <div
                    key={index}
                    style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto",
                        gap: "8px",
                        alignItems: "center"
                    }}
                >
                    <TextInput
                        value={rule.inputHost}
                        placeholder="x.com"
                        aria-label={`Input host ${index + 1}`}
                        spellCheck={false}
                        onChange={inputHost => updateRule(index, { inputHost })}
                    />

                    <TextInput
                        value={rule.outputHost}
                        placeholder="fixupx.com"
                        aria-label={`Output host ${index + 1}`}
                        spellCheck={false}
                        onChange={outputHost => updateRule(index, { outputHost })}
                    />

                    <Button
                        variant="dangerPrimary"
                        size="small"
                        onClick={() => update(hostReplacements.filter(
                            (_, ruleIndex) => ruleIndex !== index
                        ))}
                    >
                        Remove
                    </Button>

                    {(isInvalid(rule.inputHost) || isInvalid(rule.outputHost)) && (
                        <div style={{ gridColumn: "1 / -1" }}>
                            <Paragraph>
                                Invalid hostname. Enter a hostname or HTTP(S) URL
                                without a path, query, or fragment.
                            </Paragraph>
                        </div>
                    )}
                </div>
            ))}

            {!hostReplacements.length && (
                <Paragraph>No host replacements configured.</Paragraph>
            )}

            <Button
                size="small"
                onClick={() => update([
                    ...hostReplacements,
                    { inputHost: "", outputHost: "" }
                ])}
            >
                Add replacement
            </Button>
        </div>
    );
}

const settings = definePluginSettings({
    hostReplacements: {
        type: OptionType.COMPONENT,
        description: "Configure URL host replacements.",
        default: DEFAULT_REPLACEMENTS,
        component: HostReplacementSettings
    }
});

function fixMessage(message: MessageObject): void {
    message.content = replaceSocialHosts(
        message.content,
        settings.store.hostReplacements
    );
}

export default definePlugin({
    name: "FixupSocialEmbeds",
    description: "Replaces social media URL hosts with embed-friendly alternatives before sending.",
    authors: [Devs.maartix1],
    tags: ["Chat", "Utility"],
    dependencies: ["MessageEventsAPI"],
    settings,

    onBeforeMessageSend(_channelId, message) {
        fixMessage(message);
    },

    onBeforeMessageEdit(_channelId, _messageId, message) {
        fixMessage(message);
    }
});
