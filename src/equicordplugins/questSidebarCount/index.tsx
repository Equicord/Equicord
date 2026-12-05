/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { EquicordDevs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import type { Quest } from "@vencord/discord-types";
import { findByCodeLazy, findComponentByCodeLazy } from "@webpack";
import { QuestStore, useEffect, UserStore, useStateFromStores } from "@webpack/common";
import type { ComponentType, ReactNode } from "react";

const NumberBadge = findComponentByCodeLazy("BADGE_NOTIFICATION_BACKGROUND", "let{count:");
const fetchQuests = findByCodeLazy("QUESTS_FETCH_CURRENT_QUESTS_BEGIN");
const logger = new Logger("QuestSidebarCount");
let timer: ReturnType<typeof setInterval> | undefined;
let fetching = false;

const settings = definePluginSettings({
    countQuestsOnHome: {
        type: OptionType.BOOLEAN,
        displayName: "Include unfinished quests in the Home badge",
        description: "Add quests you can still complete to the Home icon’s existing notification count.",
        default: false
    },
    seenQuestIds: {
        type: OptionType.CUSTOM,
        description: "Quest IDs already seen by each account.",
        hidden: true,
        default: {} as Record<string, string[]>
    }
});

function isAvailable({ config, userStatus }: Quest, now: number) {
    if (userStatus?.claimedAt) return false;
    if (userStatus?.completedAt) {
        const deadline = config.rewardsConfig?.rewardsExpireAt;
        return !deadline || now < Date.parse(deadline);
    }
    return Date.parse(config.startsAt) <= now && now < Date.parse(config.expiresAt);
}

async function refresh() {
    if (fetching || !UserStore.getCurrentUser()) return;
    fetching = true;
    try {
        await fetchQuests();
    } catch (error) {
        logger.warn("Quest refresh failed", error);
    } finally {
        fetching = false;
    }
}

function availableQuests() {
    const now = Date.now();
    return Array.from(QuestStore.quests.values()).filter(quest => isAvailable(quest, now));
}

function rememberQuests(visiting: boolean) {
    const account = UserStore.getCurrentUser()?.id;
    if (!account || !QuestStore.lastFetchedCurrentQuests || QuestStore.isFetchingCurrentQuests) return;
    const seen = settings.store.seenQuestIds[account];
    if (seen && !visiting) return;
    const additions = availableQuests().map(quest => quest.id).filter(id => !seen?.includes(id));
    if (!seen || additions.length)
        settings.store.seenQuestIds = { ...settings.store.seenQuestIds, [account]: [...(seen ?? []), ...additions] };
}

function syncSeenQuests() {
    rememberQuests(/^\/quest-home(?:\/|$)/.test(location.pathname));
}

type NewBadgeType = ComponentType<{ type: "new"; variant: "primary"; }>;

const QuestBadge = ErrorBoundary.wrap(({ selected, nativeNew, NewBadge }: {
    selected: boolean; nativeNew: boolean; NewBadge: NewBadgeType;
}) => {
    const { seenQuestIds } = settings.use(["seenQuestIds"]);
    const account = useStateFromStores([UserStore], () => UserStore.getCurrentUser()?.id);
    const ids = useStateFromStores([QuestStore], () => availableQuests().map(quest => quest.id).join(","));
    useEffect(() => { rememberQuests(selected); }, [account, ids, selected]);
    if (!ids) return null;
    const available = ids.split(",");
    const seen = account && seenQuestIds[account];
    return <>
        {!selected && !nativeNew && seen && available.some(id => !seen.includes(id)) && <NewBadge type="new" variant="primary" />}
        <NumberBadge count={available.length} />
    </>;
}, { noop: true });

export default definePlugin({
    name: "QuestSidebarCount",
    description: "Shows how many quests you can complete or redeem beside Quests in the DM sidebar.",
    authors: [EquicordDevs.Ritanium],
    settings,
    patches: [{
        find: '.QUEST_HOME)},"quests")',
        replacement: {
            match: /(route:\i\.\i\.QUEST_HOME,selected:(\i),text:[^}]{1,180}?children:)(?=\[.{0,1200}?\]\}\),(\i)&&.{0,1200}?\((\i\.\i),\{type:"new")(\[.{1,2200}?\])(?=\}\)\}\);return)/,
            replace: "$1$self.appendBadge($5,$2,$3,$4)"
        }
    }, {
        find: '"data-guilds-bar-home"',
        replacement: {
            match: /(?<=\.getChannelId\(\i\.ME\),)badge:(\i),link:(\i),showProgressBadge:/,
            replace: "badge:$self.useHomeCount($1),link:$2,showProgressBadge:"
        }
    }],
    useHomeCount(nativeCount: number) {
        const { countQuestsOnHome } = settings.use(["countQuestsOnHome"]);
        const unfinished = useStateFromStores([QuestStore], () =>
            countQuestsOnHome ? availableQuests().filter(quest => !quest.userStatus?.completedAt).length : 0,
        [countQuestsOnHome]);
        return nativeCount + unfinished;
    },
    appendBadge(children: ReactNode[], selected: boolean, nativeNew: boolean, NewBadge: NewBadgeType) {
        return [...children, <QuestBadge key="quest-sidebar-count" {...{ selected, nativeNew, NewBadge }} />];
    },
    start() {
        QuestStore.addChangeListener(syncSeenQuests);
        syncSeenQuests();
        void refresh();
        timer = setInterval(refresh, 30 * 60 * 1000);
    },
    stop() {
        QuestStore.removeChangeListener(syncSeenQuests);
        clearInterval(timer);
    }
});
