/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { bookmarkPlaceholderName, ChannelTabsStore, cl, SavedTab, settings, toSavedTab } from "@equicordplugins/channelTabs/util";
import { UserStore } from "@webpack/common";

import { BookmarkIcon } from "./BookmarkContainer";

export function StartupTabs({ setValue }: { setValue: (value: Record<string, SavedTab[]>) => void; }) {
    const { id } = UserStore.getCurrentUser();
    const { tabSet } = settings.use(["tabSet"]);

    return (
        <>
            <Heading>Startup tabs</Heading>
            <Flex flexWrap="wrap" gap="8px">
                {tabSet[id]?.map((tab, i) => (
                    <div key={i} className={cl("startup-tab")}>
                        <BookmarkIcon bookmark={{ ...tab, name: "" }} />
                        {bookmarkPlaceholderName(tab)}
                    </div>
                ))}
            </Flex>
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
        </>
    );
}
