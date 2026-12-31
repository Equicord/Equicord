/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { ChevronSmallDownIcon, ChevronSmallUpIcon } from "@components/Icons";
import { SettingsSection } from "@components/settings/tabs/plugins/components/Common";
import { bookmarkPlaceholderName, ChannelTabsStore, cl, SavedTab, settings, toSavedTab } from "@equicordplugins/channelTabs/util";
import { comboFromEvent, formatCombo, setHotkeysSuspended } from "@equicordplugins/commandPalette/ui/keyboard";
import { Clickable, useEffect, UserStore, useState } from "@webpack/common";

import { BookmarkIcon } from "./BookmarkContainer";

export function SettingsGroup({ id, name }: { id: string; name: string; }) {
    const [isOpen, setIsOpen] = useState(true);
    const Arrow = isOpen ? ChevronSmallUpIcon : ChevronSmallDownIcon;

    return (
        <Clickable
            className={cl("group", `group-${id}`, { "group-collapsed": !isOpen })}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
        >
            <Heading tag="h4">{name}</Heading>
            <Arrow width={16} height={16} />
        </Clickable>
    );
}

export function BookmarkBarKeybind({ setValue }: { setValue: (value: string[]) => void; }) {
    const [isRecording, setIsRecording] = useState(false);
    const { bookmarkBarKeybind } = settings.use(["bookmarkBarKeybind"]);

    useEffect(() => {
        if (!isRecording) return;

        const stopRecording = () => setIsRecording(false);
        const onKeyDown = (e: KeyboardEvent) => {
            e.preventDefault();
            e.stopImmediatePropagation();

            const combo = e.key === "Escape" ? [] : comboFromEvent(e);
            const isTyping = e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey;
            if (!combo || isTyping) return;

            setValue(combo);
            stopRecording();
        };

        setHotkeysSuspended(true);
        window.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("blur", stopRecording);
        return () => {
            setHotkeysSuspended(false);
            window.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("blur", stopRecording);
        };
    }, [isRecording]);

    return (
        <SettingsSection id="bookmarkBarKeybind" description="Keybind to show or hide the bookmark bar. Press Escape while recording to remove it" inlineSetting>
            <Button variant="secondary" onClick={() => setIsRecording(true)}>
                {isRecording ? "Press keys..." : formatCombo(bookmarkBarKeybind) || "None"}
            </Button>
        </SettingsSection>
    );
}

export function StartupTabs({ setValue }: { setValue: (value: Record<string, SavedTab[]>) => void; }) {
    const { id } = UserStore.getCurrentUser();
    const { tabSet } = settings.use(["tabSet"]);

    return (
        <Flex flexDirection="column" gap="8px">
            <Heading>Startup tabs</Heading>
            {tabSet[id]?.length > 0 && (
                <Flex flexWrap="wrap" gap="8px">
                    {tabSet[id].map((tab, i) => (
                        <div key={i} className={cl("startup-tab")}>
                            <BookmarkIcon bookmark={{ ...tab, name: "" }} />
                            {bookmarkPlaceholderName(tab)}
                        </div>
                    ))}
                </Flex>
            )}
            <Button
                onClick={() => setValue({
                    ...tabSet,
                    [id]: ChannelTabsStore.getTabs().map(tab => ({
                        ...toSavedTab(tab),
                        pinned: tab.pinned,
                        compact: tab.compact
                    }))
                })}
            >Set to currently open tabs</Button>
        </Flex>
    );
}
