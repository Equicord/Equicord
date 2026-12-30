/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import { HeaderBarButton } from "@api/HeaderBar";
import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { Heading } from "@components/Heading";
import { SearchIcon } from "@components/Icons";
import { Paragraph } from "@components/Paragraph";
import { Span } from "@components/Span";
import { Devs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import definePlugin from "@utils/types";
import type { Channel, Message, RenderModalProps } from "@vencord/discord-types";
import { findByCodeLazy, findComponentByCodeLazy, findStoreLazy } from "@webpack";
import { ChannelStore, closeModal, Constants, GuildStore, IconUtils, Modal, NavigationRouter, openModal, RelationshipStore, RestAPI, showToast, SortedGuildStore, TextInput, useEffect, useRef, UserStore, useState } from "@webpack/common";
import type { ComponentType, FormEvent } from "react";

const cl = classNameFactory("vc-search-everywhere-");
const logger = new Logger("SearchEverywhere");

const ChannelMessage = findComponentByCodeLazy("isFirstMessageInForumPost", "trackAnnouncementViews") as ComponentType<any>;
const GuildNSFWAgreeStore = findStoreLazy("GuildNSFWAgreeStore");
const createMessageRecord = findByCodeLazy(".createFromServer(", ".isBlockedForMessage", "messageReference:");
const createChannelRecordFromServer = findByCodeLazy(".GUILD_TEXT]", "fromServer)");
const computeChannelName = findByCodeLazy(".isThread())return`\"");

const MODAL_KEY = "vc-search-everywhere";
const DMS = "@me";
const PAGE_SIZE = 25;

interface Result {
    message: Message;
    channel: Channel;
}

interface Page {
    results: Result[];
    total: number;
    nextOffset: number;
}

interface Section {
    guildId: string;
    query: string;
    firstPage: Page;
}

interface Progress {
    searched: number;
    failed: number;
    total: number;
    running: boolean;
}

async function fetchPage(guildId: string, query: string, offset: number): Promise<Page> {
    const phrases = Array.from(query.matchAll(/"([^"]+)"/g), m => m[1].toLowerCase());
    const search = { content: query.replaceAll('"', " ").trim(), sort_by: "timestamp", sort_order: "desc", offset };
    const includeNsfw = UserStore.getCurrentUser().nsfwAllowed !== false;

    for (let attempt = 0; attempt < 3; attempt++) {
        const res = await (guildId === DMS
            ? RestAPI.post({
                url: Constants.Endpoints.SEARCH_TABS_DMS,
                body: { tabs: { messages: { ...search, limit: PAGE_SIZE } }, track_exact_total_hits: true }
            })
            : RestAPI.get({
                url: Constants.Endpoints.SEARCH_GUILD(guildId),
                query: { ...search, include_nsfw: includeNsfw && GuildNSFWAgreeStore.didAgree(guildId) }
            })
        ).catch(e => {
            if (e.status !== 429) throw e;
            return e;
        });

        if (res.status === 200) {
            const { messages, channels, threads, total_results } = guildId === DMS ? res.body.tabs.messages : res.body;
            const rawChannels = [...channels ?? [], ...threads ?? []];

            return {
                total: total_results,
                nextOffset: offset + PAGE_SIZE,
                results: messages.flatMap(([raw]) => {
                    const text = [raw.content, ...raw.embeds.flatMap(e => [e.title, e.description])].join("\n").toLowerCase();
                    if (!phrases.every(p => text.includes(p))) return [];

                    const rawChannel = rawChannels.find(c => c.id === raw.channel_id);
                    const channel = ChannelStore.getChannel(raw.channel_id) ?? (rawChannel && createChannelRecordFromServer(rawChannel));
                    const message = createMessageRecord(raw);
                    return channel && !message.blocked ? [{ message, channel }] : [];
                })
            };
        }

        await sleep((res.body?.retry_after || 5) * 1000);
    }

    throw new Error("Search was rate limited or still indexing");
}

function ResultSection({ guildId, query, firstPage, onClose }: Section & { onClose(): void; }) {
    const [page, setPage] = useState(firstPage);
    const [loading, setLoading] = useState(false);
    const guild = GuildStore.getGuild(guildId);

    async function loadMore() {
        setLoading(true);
        try {
            const next = await fetchPage(guildId, query, page.nextOffset);
            setPage({ ...next, results: [...page.results, ...next.results] });
        } catch (e) {
            logger.error("Failed to load more results", e);
            showToast({ text: "Could not load more results.", variant: "critical" });
        }
        setLoading(false);
    }

    return (
        <div className={cl("section")}>
            <div className={cl("header")}>
                {guild?.icon ? <img className={cl("icon")} src={IconUtils.getGuildIconURL({ id: guild.id, icon: guild.icon, size: 48 })} alt="" /> : null}
                <Heading>{guild?.name ?? "Direct Messages"}</Heading>
                <Span size="sm" color="text-muted">{page.results.length} of {page.total}</Span>
            </div>
            {page.results.map(({ message, channel }) => (
                <div key={message.id} className={cl("result")}>
                    <div className={cl("channel")}>
                        <Span size="sm" color="text-muted">{computeChannelName(channel, UserStore, RelationshipStore, true)}</Span>
                        <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                                NavigationRouter.transitionTo(`/channels/${guildId}/${channel.id}/${message.id}`);
                                onClose();
                            }}
                        >
                            Jump
                        </Button>
                    </div>
                    <ErrorBoundary noop>
                        <ChannelMessage
                            id={`vc-search-everywhere-${message.id}`}
                            message={message}
                            channel={channel}
                            subscribeToComponentDispatch={false}
                        />
                    </ErrorBoundary>
                </div>
            ))}
            {page.nextOffset < page.total ? <Button size="small" variant="secondary" disabled={loading} onClick={loadMore}>Load more</Button> : null}
        </div>
    );
}

function SearchModal(props: RenderModalProps) {
    const [query, setQuery] = useState("");
    const [sections, setSections] = useState<Section[]>([]);
    const [progress, setProgress] = useState<Progress>();
    const currentSearch = useRef(0);

    useEffect(() => () => { currentSearch.current++; }, []);

    async function search() {
        const id = ++currentSearch.current;
        const targets = [DMS, ...SortedGuildStore.getFlattenedGuildIds()];
        let failed = 0;

        setSections([]);
        setProgress({ searched: 0, failed, total: targets.length, running: true });

        for (const [i, guildId] of targets.entries()) {
            try {
                const firstPage = await fetchPage(guildId, query, 0);
                if (currentSearch.current !== id) return;
                if (firstPage.results.length || firstPage.nextOffset < firstPage.total) setSections(prev => [...prev, { guildId, query, firstPage }]);
            } catch (e) {
                logger.error("Failed to search", guildId, e);
                failed++;
            }
            if (currentSearch.current !== id) return;

            setProgress({ searched: i + 1, failed, total: targets.length, running: i + 1 < targets.length });
            await sleep(1000);
            if (currentSearch.current !== id) return;
        }
    }

    function onSubmit(e: FormEvent) {
        e.preventDefault();
        if (progress?.running) {
            currentSearch.current++;
            setProgress({ ...progress, running: false });
        } else if (query.replaceAll('"', "").trim()) {
            search();
        }
    }

    return (
        <Modal {...props} size="lg" title="Search Everywhere">
            <form className={cl("form")} onSubmit={onSubmit}>
                <div className={cl("input")}>
                    <TextInput autoFocus aria-label="Search" placeholder="Search" value={query} onChange={setQuery} />
                </div>
                <Button type="submit" variant={progress?.running ? "secondary" : "primary"}>{progress?.running ? "Stop" : "Search"}</Button>
            </form>
            {progress ? (
                <Paragraph className={cl("status")} role="status">
                    Searched {progress.searched} of {progress.total}
                    {progress.failed ? `, ${progress.failed} failed` : ""}
                    {!progress.running && !sections.length ? ". No results found." : ""}
                </Paragraph>
            ) : null}
            {sections.map(section => <ResultSection key={section.guildId} {...section} onClose={props.onClose} />)}
        </Modal>
    );
}

function openSearch() {
    openModal(props => <ErrorBoundary><SearchModal {...props} /></ErrorBoundary>, { modalKey: MODAL_KEY });
}

export default definePlugin({
    name: "SearchEverywhere",
    description: "Search messages across your DMs and all your servers at once.",
    authors: [Devs.thororen],
    tags: ["Servers", "Utility"],
    searchTerms: ["global search"],

    headerBarButton: {
        icon: SearchIcon,
        render: () => <HeaderBarButton icon={SearchIcon} tooltip="Search Everywhere" onClick={openSearch} />
    },

    toolboxActions: {
        "Search Everywhere": openSearch
    },

    stop() {
        closeModal(MODAL_KEY);
    }
});
