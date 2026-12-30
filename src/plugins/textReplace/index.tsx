/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2023 Vendicated and contributors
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

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
import { getUserSettingLazy } from "@api/UserSettings";
import { Button } from "@components/Button";
import { ExpandableSection } from "@components/ExpandableCard";
import { Flex } from "@components/Flex";
import { FormSwitch } from "@components/FormSwitch";
import { Heading } from "@components/Heading";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
import { Span } from "@components/Span";
import { TooltipContainer } from "@components/TooltipContainer";
import { Devs, EquicordDevs, SUPPORT_CHANNEL_IDS } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import { Logger } from "@utils/Logger";
import { escapeRegExp } from "@utils/text";
import definePlugin, { OptionType } from "@utils/types";
import { chooseFile, saveFile } from "@utils/web";
import { Channel, Message } from "@vencord/discord-types";
import { findByPropsLazy } from "@webpack";
import { React, Select, showToast, TextInput, UserStore, useState } from "@webpack/common";

const cl = classNameFactory("vc-textReplace-");
const Transforms = findByPropsLazy("insertNodes", "textToText");
const Editor = findByPropsLazy("start", "end", "toSlateRange");
const EditorHistory = findByPropsLazy("withSingleEntry", "withMergedEntry");
const LegacyChatInput = getUserSettingLazy<boolean>("textAndImages", "useLegacyChatInput")!;

interface Rule {
    name?: string;
    find: string;
    replace: string;
    onlyIfIncludes: string;
    onlyIfNotIncludes?: string;
    scope: string;
    live?: boolean;
    id: string;
}

interface SlateEditor {
    children: { type: string; children: { text: string; }[]; }[];
    selection: { anchor: { path: number[]; offset: number; }; } | null;
    insertText(text: string): void;
}

interface TextReplaceProps {
    title: string;
    description: string;
    rulesArray: Rule[];
    isRegex?: boolean;
}

interface RuleWithIndex {
    rule: Rule;
    index: number;
}

const makeEmptyRule: () => Rule = () => ({
    name: "",
    find: "",
    replace: "",
    onlyIfIncludes: "",
    onlyIfNotIncludes: "",
    scope: "myMessages",
    id: crypto.randomUUID()
});

const makeEmptyRuleArray = () => [makeEmptyRule()];
const RULE_SETTINGS: ("stringRules" | "regexRules")[] = ["stringRules", "regexRules"];

const settings = definePluginSettings({
    replace: {
        type: OptionType.COMPONENT,
        component: () => {
            const { stringRules, regexRules } = settings.use(["stringRules", "regexRules"]);

            return (
                <>
                    <TextReplaceTesting />
                    <TextReplace
                        title="Simple Replacements"
                        description="Simple find and replace rules. For example, find 'brb' and replace it with 'be right back'"
                        rulesArray={stringRules}
                    />
                    <TextReplace
                        title="Regex Replacements"
                        description="More powerful replacements using Regular Expressions. This section is for advanced users. If you don't understand it, just ignore it"
                        rulesArray={regexRules}
                        isRegex
                    />
                    <TextReplaceImportExport />
                </>
            );
        }
    },
    stringRules: {
        type: OptionType.CUSTOM,
        default: makeEmptyRuleArray(),
        description: "Rules for replacing text using string matching."
    },
    regexRules: {
        type: OptionType.CUSTOM,
        default: makeEmptyRuleArray(),
        description: "Rules for replacing text using regular expressions."
    }
});

function TextReplaceImportExport() {
    return (
        <div>
            <Heading className={Margins.bottom8}>Import and Export</Heading>
            <Paragraph>Export your rules as a JSON file or import rules to add them to your existing rules.</Paragraph>
            <Flex className={cl("import-export-buttons")}>
                <Button onClick={exportRules}>Export JSON</Button>
                <Button onClick={importRules}>Import JSON</Button>
            </Flex>
        </div>
    );
}

function exportRules() {
    const { stringRules, regexRules } = settings.plain;
    const json = JSON.stringify({ stringRules, regexRules }, (key, value) => key === "id" ? undefined : value, 4);

    if (IS_DISCORD_DESKTOP) DiscordNative.fileManager.saveWithDialog(new TextEncoder().encode(json), "textreplace-rules.json");
    else saveFile(new File([json], "textreplace-rules.json", { type: "application/json" }));
}

async function importRules() {
    const file = await chooseFile("application/json");
    if (!file) return;

    try {
        const data = JSON.parse(await file.text());

        for (const key of RULE_SETTINGS) {
            const imported = (data[key] ?? [])
                .filter((rule: Rule) => typeof rule?.find === "string" && rule.find)
                .map((rule: Rule) => ({ ...makeEmptyRule(), ...rule, id: crypto.randomUUID() }));

            settings.store[key] = [...settings.plain[key].filter(rule => !isEmptyRule(rule)), ...imported, makeEmptyRule()];
        }

        showToast({ text: "Rules imported successfully.", variant: "success" });
    } catch (err) {
        new Logger("TextReplace").error("Failed to import rules:", err);
        showToast({ text: "Could not import rules. Choose a valid TextReplace JSON file.", variant: "critical" });
    }
}

function stringToRegex(str: string) {
    const match = str.match(/^(\/)?(.+?)(?:\/([gimsuyv]*))?$/); // Regex to match regex
    return match
        ? new RegExp(
            match[2], // Pattern
            match[3]
                ?.split("") // Remove duplicate flags
                .filter((char, pos, flagArr) => flagArr.indexOf(char) === pos)
                .join("")
            ?? "g"
        )
        : new RegExp(str); // Not a regex, return string
}

function renderFindError(find: string) {
    try {
        stringToRegex(find);
        return null;
    } catch (e) {
        return (
            <span style={{ color: "var(--text-feedback-critical)" }}>
                {String(e)}
            </span>
        );
    }
}

function Input({ initialValue, onChange, placeholder }: {
    placeholder: string;
    initialValue: string;
    onChange(value: string): void;
}) {
    const [value, setValue] = useState(initialValue);
    return (
        <TextInput
            placeholder={placeholder}
            value={value}
            onChange={setValue}
            spellCheck={false}
            onBlur={() => value !== initialValue && setTimeout(() => onChange(value), 0)}
        />
    );
}

function TextRow({ label, description, value, onChange }: { label: string; description: string; value: string; onChange(value: string): void; }) {
    return (
        <>
            <TooltipContainer text={description}>
                <Span weight="medium" size="md">{label}</Span>
            </TooltipContainer>
            <Input
                placeholder={description}
                initialValue={value}
                onChange={onChange}
            />
        </>
    );
}

const isEmptyRule = (rule: Rule) => !rule.find;

function matchesRuleSearch(rule: Rule, query: string) {
    if (!query) return true;

    const normalizedQuery = query.trim().toLowerCase();
    return [rule.name ?? "", rule.find, rule.replace, rule.onlyIfIncludes, rule.onlyIfNotIncludes ?? ""]
        .some(value => value.toLowerCase().includes(normalizedQuery));
}

function normalizeRule(rule: Rule) {
    rule.name ??= "";
    rule.onlyIfNotIncludes ??= "";
    rule.scope ??= "myMessages";
    rule.id ??= crypto.randomUUID();
}

type DropIndicator = { index: number; position: "before" | "after"; };

function TextReplace({ title, description, rulesArray, isRegex = false }: TextReplaceProps) {
    const [searchQuery, setSearchQuery] = useState("");
    const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
    const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);

    function onClickRemove(index: number) {
        rulesArray.splice(index, 1);
    }

    function onChange(e: string | boolean, index: number, key: string) {
        rulesArray[index][key] = e;

        // If a rule is empty after editing and is not the last rule, remove it
        const rule = rulesArray[index];
        if (rule.name === "" && rule.find === "" && rule.replace === "" && rule.onlyIfIncludes === "" && rule.onlyIfNotIncludes === "" && index !== rulesArray.length - 1) {
            rulesArray.splice(index, 1);
        }
    }

    const scopeOptions = [
        { label: "Apply to your messages (visible to everyone)", value: "myMessages" },
        { label: "Apply to others' messages (only visible to you)", value: "othersMessages" },
        { label: "Apply to all messages", value: "allMessages" }
    ];

    const filteredRules = rulesArray.reduce((acc: RuleWithIndex[], rule, index) => {
        if (matchesRuleSearch(rule, searchQuery)) {
            acc.push({ rule, index });
        }

        return acc;
    }, []);

    const handleDragOver = (index: number) => (e: React.DragEvent) => {
        e.preventDefault();
        if (draggedIndex === null || searchQuery) return;

        const rect = e.currentTarget.getBoundingClientRect();
        const position = e.clientY - rect.top < rect.height / 2 ? "before" : "after";
        setDropIndicator(prev =>
            prev?.index === index && prev.position === position ? prev : { index, position }
        );
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        if (draggedIndex === null || !dropIndicator || searchQuery) {
            setDraggedIndex(null);
            setDropIndicator(null);
            return;
        }

        let targetIndex = dropIndicator.index + (dropIndicator.position === "after" ? 1 : 0);
        if (targetIndex > draggedIndex) targetIndex -= 1;

        if (targetIndex !== draggedIndex) {
            const draggedRule = rulesArray.splice(draggedIndex, 1)[0];
            rulesArray.splice(targetIndex, 0, draggedRule);
        }

        setDraggedIndex(null);
        setDropIndicator(null);
    };

    return (
        <>
            <div>
                <Heading className={Margins.bottom8}>{title}</Heading>
                <Paragraph>{description}</Paragraph>
                <div className={cl("search-input")}>
                    <TextInput
                        placeholder="Search for a rule..."
                        value={searchQuery}
                        onChange={setSearchQuery}
                    />
                </div>
            </div>
            <Flex flexDirection="column" style={{ gap: "0.5em", paddingBottom: "1.25em" }}>
                {!filteredRules.length && searchQuery && (
                    <Paragraph>No rules match your search criteria.</Paragraph>
                )}
                {filteredRules.map(({ rule, index }) =>
                    <div
                        key={rule.id}
                        onDragOver={handleDragOver(index)}
                        onDrop={handleDrop}
                        style={{ opacity: draggedIndex === index ? 0.5 : 1, position: "relative" }}
                    >
                        {dropIndicator?.index === index && dropIndicator.position === "before" && (
                            <div className={cl("drop-indicator")} style={{ top: 0 }} />
                        )}
                        {dropIndicator?.index === index && dropIndicator.position === "after" && (
                            <div className={cl("drop-indicator")} style={{ bottom: 0 }} />
                        )}
                        <ExpandableSection
                            renderContent={() => (
                                <>
                                    <div className={cl("input-grid")}>
                                        <TextRow
                                            label="Name"
                                            description="An optional name to help you identify this rule."
                                            value={rule.name ?? ""}
                                            onChange={e => onChange(e, index, "name")}
                                        />
                                        <TextRow
                                            label="Find"
                                            description={isRegex ? "The regex pattern" : "The text to replace"}
                                            value={rule.find}
                                            onChange={e => onChange(e, index, "find")}
                                        />
                                        <TextRow
                                            label="Replace"
                                            description="The text to replace the found text with"
                                            value={rule.replace}
                                            onChange={e => onChange(e, index, "replace")}
                                        />
                                        <TextRow
                                            label="Only if includes"
                                            description="Optionally, only apply this rule if the message includes this text."
                                            value={rule.onlyIfIncludes}
                                            onChange={e => onChange(e, index, "onlyIfIncludes")}
                                        />
                                        <TextRow
                                            label="Only if not includes"
                                            description="Optionally, only apply this rule if the message does not include this text."
                                            value={rule.onlyIfNotIncludes ?? ""}
                                            onChange={e => onChange(e, index, "onlyIfNotIncludes")}
                                        />
                                    </div>
                                    <div style={{ marginTop: "0.25em" }}>
                                        <Select
                                            options={scopeOptions}
                                            isSelected={e => e === rule.scope}
                                            select={e => onChange(e, index, "scope")}
                                            serialize={e => e}
                                        />
                                    </div>
                                    {rule.scope !== "othersMessages" && (
                                        <FormSwitch
                                            className={Margins.top8}
                                            title="Replace while typing"
                                            value={rule.live ?? false}
                                            onChange={e => onChange(e, index, "live")}
                                            hideBorder
                                        />
                                    )}
                                    {isRegex && renderFindError(rule.find)}
                                    <Button
                                        className={cl("delete-button")}
                                        variant="dangerPrimary"
                                        onClick={() => onClickRemove(index)}
                                    >
                                        Delete Rule
                                    </Button>
                                </>
                            )}
                        >
                            <div
                                draggable={!searchQuery}
                                onDragStart={e => {
                                    setDraggedIndex(index);
                                    e.dataTransfer.setData("text/plain", index.toString());
                                }}
                                onDragEnd={() => {
                                    setDraggedIndex(null);
                                    setDropIndicator(null);
                                }}
                                style={{ cursor: searchQuery ? "default" : "grab", flex: 1 }}
                            >
                                <Paragraph weight="medium" size="md">
                                    {rule.name
                                        ? rule.name
                                        : isEmptyRule(rule)
                                            ? `Empty Rule ${index + 1}`
                                            : `Rule ${index + 1} - ${rule.find}`
                                    }
                                </Paragraph>
                            </div>
                        </ExpandableSection>
                    </div>
                )}
                <Button
                    onClick={() => {
                        setSearchQuery("");
                        rulesArray.push(makeEmptyRule());
                    }}
                    disabled={rulesArray.length > 0 && isEmptyRule(rulesArray[rulesArray.length - 1])}
                >
                    Add Rule
                </Button>
            </Flex>
        </>
    );
}

function TextReplaceTesting() {
    const [value, setValue] = useState("");

    return (
        <div>
            <Heading className={Margins.bottom8}>Rule Tester</Heading>
            <Flex flexDirection="column" gap={6}>
                <TextInput placeholder="Type a message to test rules on" onChange={setValue} />
                <TextInput placeholder="Message with rules applied" editable={false} value={applyRules(value, "allMessages")} style={{ opacity: 0.7 }} />
            </Flex>
        </div>
    );
}

function applyRules(content: string, scope: "myMessages" | "othersMessages" | "allMessages", skipLive = false): string {
    if (content.length === 0) {
        return content;
    }

    for (const rule of settings.store.stringRules) {
        if (!rule.find) continue;
        if (rule.onlyIfIncludes && !content.includes(rule.onlyIfIncludes)) continue;
        if (rule.onlyIfNotIncludes && content.includes(rule.onlyIfNotIncludes)) continue;
        if (rule.scope !== "allMessages" && rule.scope !== scope && scope !== "allMessages") continue;
        if (skipLive && rule.live) {
            if (rule.find.trim() && rule.find.endsWith(" ") && ` ${content} `.endsWith(rule.find))
                content = (` ${content} `.slice(0, -rule.find.length) + rule.replace.replaceAll("\\n", "\n")).replace(/^\s|\s$/g, "");
            continue;
        }

        content = ` ${content} `.replaceAll(rule.find, rule.replace.replaceAll("\\n", "\n")).replace(/^\s|\s$/g, "");
    }

    for (const rule of settings.store.regexRules) {
        if (!rule.find) continue;
        if (rule.onlyIfIncludes && !content.includes(rule.onlyIfIncludes)) continue;
        if (rule.onlyIfNotIncludes && content.includes(rule.onlyIfNotIncludes)) continue;
        if (rule.scope !== "allMessages" && rule.scope !== scope && scope !== "allMessages") continue;
        if (skipLive && rule.live) continue;

        try {
            const regex = stringToRegex(rule.find);
            content = content.replace(regex, rule.replace.replaceAll("\\n", "\n"));
        } catch (e) {
            new Logger("TextReplace").error(`Invalid regex: ${rule.find}`);
        }
    }

    content = content.trim();
    return content;
}

function modifyIncomingMessage(message: Message) {
    const currentUser = UserStore.getCurrentUser();
    const messageAuthor = message.author;

    if (!message.content || !currentUser?.id || !messageAuthor?.id || messageAuthor.id === currentUser.id) {
        return message.content;
    }

    return applyRules(message.content, "othersMessages");
}

const TEXT_REPLACE_RULES_EXEMPT_CHANNEL_IDS = [
    "1102784112584040479", // Vencord's Text Replace Rules Channel
    "1419347113745059961", // Equicord's Requests Channel
    ...SUPPORT_CHANNEL_IDS
];

export default definePlugin({
    name: "TextReplace",
    description: "Replace text in your messages. You can find pre-made rules in the #textreplace-rules channel in Vencord's Server",
    dependencies: ["MessagePopoverAPI", "UserSettingsAPI"],
    tags: ["Chat", "Customisation", "Utility"],
    authors: [Devs.AutumnVN, Devs.TheKodeToad, EquicordDevs.Etorix, EquicordDevs.Ape, EquicordDevs.rot],
    isModified: true,
    settings,
    modifyIncomingMessage,

    withLiveReplace(editor: SlateEditor, { channel, chatInputType }: { channel: Channel; chatInputType: { commands?: object; }; }) {
        if (!chatInputType.commands || TEXT_REPLACE_RULES_EXEMPT_CHANNEL_IDS.includes(channel.id)) return editor;

        const { insertText } = editor;
        let isReplacing = false;

        editor.insertText = inserted => {
            insertText(inserted);
            if (isReplacing || !inserted || !editor.selection) return;

            const { path, offset } = editor.selection.anchor;
            const block = editor.children[path[0]];
            if (block.type === "applicationCommand") return;

            const { text } = block.children[path[1]];
            const message = Editor.string(editor, []);
            const prefix = path[1] ? ">" : path[0] ? "\n" : "";
            const suffix = path[1] < block.children.length - 1 ? "<" : path[0] < editor.children.length - 1 ? "\n" : "";
            const original = prefix + text + suffix;
            let content = original;
            let to = prefix.length + offset;
            let from = to - inserted.length;

            for (const key of RULE_SETTINGS) {
                for (const rule of settings.plain[key]) {
                    if (!rule.live || !rule.find || rule.scope === "othersMessages") continue;
                    if (rule.onlyIfIncludes && !message.includes(rule.onlyIfIncludes)) continue;
                    if (rule.onlyIfNotIncludes && message.includes(rule.onlyIfNotIncludes)) continue;

                    const startsWithSpace = key === "stringRules" && rule.find.startsWith(" ");
                    const replace = rule.replace.replaceAll("\\n", "\n");

                    try {
                        const regex = key === "regexRules"
                            ? stringToRegex(rule.find)
                            : new RegExp(startsWithSpace ? `(?:^| )${escapeRegExp(rule.find.slice(1))}` : escapeRegExp(rule.find));
                        const flags = regex.flags.replace(/[gy]/g, "");
                        const globalRegex = new RegExp(regex, flags + "g");
                        const stickyRegex = new RegExp(regex, flags + "y");

                        const previousMatches = [...(content.slice(0, from) + content.slice(to)).matchAll(globalRegex)];
                        const matches = [...content.matchAll(globalRegex)].filter(({ 0: match, index }) => {
                            const end = index + match.length;
                            return match && index >= prefix.length && end <= content.length - suffix.length && index < to && (end > from || end === from && !previousMatches.some(m => m.index === index && m[0] === match));
                        });

                        for (const { 0: match, index } of matches.reverse()) {
                            stickyRegex.lastIndex = index;
                            const replaced = content.replace(stickyRegex, startsWithSpace && !match.startsWith(" ") ? replace.replace(/^ /, "") : replace);

                            from = Math.min(from, index);
                            to = Math.max(to, index + match.length) + replaced.length - content.length;
                            content = replaced;
                        }
                    } catch (e) {
                        new Logger("TextReplace").error(`Invalid regex: ${rule.find}`);
                    }
                }
            }

            if (content === original) return;

            isReplacing = true;
            EditorHistory.withSingleEntry(editor, () => {
                Transforms.select(editor, {
                    anchor: { path, offset: from - prefix.length },
                    focus: { path, offset: to - prefix.length + original.length - content.length }
                });
                editor.insertText(content.slice(from, to));
            });
            isReplacing = false;
        };

        return editor;
    },

    patches: [
        {
            find: "!1,hideSimpleEmbedContent",
            replacement: {
                match: /(let{toAST:.{0,125}?)\(\i\?\?\i\).content/,
                replace: "const textReplaceContent=$self.modifyIncomingMessage(arguments[2]?.contentMessage??arguments[1]);$1textReplaceContent"
            }
        },
        {
            find: 'isMac="MacIntel"===navigator.platform',
            replacement: {
                match: /(?<=\i\(\{\.\.\.(\i),editor:)\i(?=,windowContext:)/,
                replace: "$self.withLiveReplace($&,$1)"
            }
        },
    ],

    start() {
        const { stringRules, regexRules } = settings.store;

        stringRules.forEach(normalizeRule);
        regexRules.forEach(normalizeRule);
    },

    onBeforeMessageSend(channelId, msg, _, { type }) {
        // Replacing text in channels used for sharing/requesting rules may be messy.
        if (TEXT_REPLACE_RULES_EXEMPT_CHANNEL_IDS.includes(channelId)) return;
        msg.content = applyRules(msg.content, "myMessages", !!type.commands && !LegacyChatInput.getSetting());
    }
});
