/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import ErrorBoundary from "@components/ErrorBoundary";
import type { ManaSearchBarProps } from "@equicordplugins/favoriteAnything/types";
import { Devs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import { sleep } from "@utils/misc";
import definePlugin from "@utils/types";
import type { Channel, Message, MessageReaction, ReactionEmoji, User } from "@vencord/discord-types";
import { findByCodeLazy, findByPropsLazy, findComponentByCodeLazy } from "@webpack";
import { showToast, useEffect, useState } from "@webpack/common";
import type { ComponentType } from "react";

interface ReactorListProps {
    message: Message;
    reaction: MessageReaction;
    reactionType: number;
    guildId?: string;
    channel: Channel;
    reactors: User[];
    hasMore: boolean;
}

interface FetchReactorsOptions {
    channelId: string;
    messageId: string;
    emoji: ReactionEmoji;
    limit: number;
    after?: string;
    type: number;
}

const PAGE_SIZE = 100;

const cl = classNameFactory("vc-reaction-search-");

const ManaSearchBar = findComponentByCodeLazy<ManaSearchBarProps>(".MagnifyingGlassIcon,onClear");
const fetchReactors: (options: FetchReactorsOptions) => Promise<{ id: string; }[]> = findByCodeLazy('type:"MESSAGE_REACTION_ADD_USERS"', "after:");
const { getName } = findByPropsLazy("getName", "useName", "getNickname");

function SearchableReactors({ ReactorList, ...props }: ReactorListProps & { ReactorList: ComponentType<ReactorListProps>; }) {
    const { message, reaction: { emoji }, reactionType, guildId, channel, reactors, hasMore } = props;
    const [query, setQuery] = useState("");
    const [loading, setLoading] = useState(false);

    const search = query.trim().toLowerCase();
    const shouldLoad = search !== "" && hasMore;

    useEffect(() => {
        if (!shouldLoad) return;

        let cancelled = false;

        async function loadAll() {
            setLoading(true);
            try {
                let after: string | undefined;
                while (!cancelled) {
                    const page = await fetchReactors({ channelId: channel.id, messageId: message.id, emoji, limit: PAGE_SIZE, after, type: reactionType });
                    if (page.length < PAGE_SIZE) break;

                    after = page[page.length - 1].id;
                    await sleep(250);
                }
            } catch {
                if (!cancelled) showToast({ text: "Could not load everyone who reacted, so some people may be missing.", variant: "critical" });
            }
            if (!cancelled) setLoading(false);
        }

        loadAll();

        return () => { cancelled = true; };
    }, [shouldLoad, channel.id, message.id, emoji.id, emoji.name, reactionType]);

    return (
        <div className={cl("container")}>
            <div className={cl("bar")}>
                <ManaSearchBar query={query} onChange={setQuery} onClear={() => setQuery("")} />
            </div>
            <ReactorList
                {...props}
                reactors={search
                    ? reactors.filter(user => [user.id, user.username, user.globalName, getName(guildId, channel.id, user)].some(name => name?.toLowerCase().includes(search)))
                    : reactors}
                hasMore={search ? hasMore && loading : hasMore}
            />
        </div>
    );
}

export default definePlugin({
    name: "ReactionSearch",
    description: "Adds a search bar to the reactions list to find who reacted to a message.",
    authors: [Devs.thororen],
    tags: ["Reactions", "Chat", "Utility"],

    patches: [
        {
            find: "reactors:[],hasMore:!1",
            replacement: {
                match: /(?<=reactors:\i,hasMore:\i}}\)\()\i/,
                replace: "$self.wrapReactorList($&)"
            }
        }
    ],

    wrapReactorList(ReactorList: ComponentType<ReactorListProps>) {
        return ErrorBoundary.wrap((props: ReactorListProps) => <SearchableReactors {...props} ReactorList={ReactorList} />, {
            fallback: ({ wrappedProps }) => <ReactorList {...wrappedProps} />
        });
    }
});
