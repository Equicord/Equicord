/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import ErrorBoundary from "@components/ErrorBoundary";
import { Text } from "@components/Text";
import { Devs } from "@utils/constants";
import { useFixedTimer } from "@utils/react";
import definePlugin from "@utils/types";
import type { OnlineStatus, User } from "@vencord/discord-types";
import { findComponentByCodeLazy, findStoreLazy } from "@webpack";
import { moment, PresenceStore, RelationshipStore, useStateFromStores } from "@webpack/common";

const Section = findComponentByCodeLazy("headingVariant:", '"section"', "headingIcon:");
const GatewayConnectionStore = findStoreLazy("GatewayConnectionStore");

const STORAGE_KEY = "LastOnline_timestamps";
const SAVE_INTERVAL = 60_000;

const onlineFriends = new Set<string>();
let lastOnline: Record<string, number> = {};
let lastTick = 0;
let intervalId: ReturnType<typeof setInterval> | undefined;

function updateFriends(userIds: string[]) {
    let changed = false;

    for (const id of userIds) {
        if (!RelationshipStore.isFriend(id)) continue;

        if (PresenceStore.getStatus(id) !== "offline") onlineFriends.add(id);
        else if (!onlineFriends.delete(id)) continue;

        lastOnline[id] = Date.now();
        changed = true;
    }

    if (changed) DataStore.set(STORAGE_KEY, lastOnline);
}

const LastOnlineText = ErrorBoundary.wrap(({ userId }: { userId: string; }) => {
    useFixedTimer({ interval: SAVE_INTERVAL });

    return <>Last online {moment(lastOnline[userId]).fromNow()}</>;
}, { noop: true });

const LastOnlineSection = ErrorBoundary.wrap(({ userId, isSideBar }: { userId: string; isSideBar: boolean; }) => {
    const isOfflineFriend = useStateFromStores(
        [PresenceStore, RelationshipStore],
        () => RelationshipStore.isFriend(userId) && PresenceStore.getStatus(userId) === "offline",
        [userId]
    );
    useFixedTimer({ interval: SAVE_INTERVAL });

    if (!isOfflineFriend || !lastOnline[userId]) return null;

    return (
        <Section
            heading="Last Online"
            headingVariant={isSideBar ? "text-xs/semibold" : "text-xs/medium"}
            headingColor={isSideBar ? "text-strong" : "text-default"}
        >
            <Text size="sm">{moment(lastOnline[userId]).fromNow()}</Text>
        </Section>
    );
}, { noop: true });

export default definePlugin({
    name: "LastOnline",
    description: "Shows when your friends were last online in the friends list and on their profile.",
    tags: ["Friends", "Utility"],
    searchTerms: ["last seen", "offline"],
    authors: [Devs.thororen],
    dependencies: ["ProfileSectionsAPI"],

    patches: [
        {
            find: "#{intl::FRIENDS_SECTION_ONLINE}),className:",
            replacement: {
                match: /(?<=textSize:"sm"\}\):\(0,\i\.jsx\)\("div",\{className:\i\.\i,children:)(?=\(0,\i\.\i\)\(\i\)\}\))/,
                replace: "$self.renderLastOnline(arguments[0])??"
            }
        }
    ],

    renderProfileSection: {
        render: LastOnlineSection,
        priority: 0
    },

    flux: {
        CONNECTION_OPEN_SUPPLEMENTAL() {
            onlineFriends.clear();
            updateFriends(RelationshipStore.getFriendIDs());
        },
        PRESENCE_UPDATES({ updates }: { updates: { user: { id: string; }; }[]; }) {
            updateFriends(updates.map(u => u.user.id));
        },
        RELATIONSHIP_REMOVE({ relationship }: { relationship: { id: string; }; }) {
            onlineFriends.delete(relationship.id);
            delete lastOnline[relationship.id];
            DataStore.set(STORAGE_KEY, lastOnline);
        }
    },

    async start() {
        lastTick = Date.now();
        intervalId = setInterval(() => {
            const wasAsleep = Date.now() - lastTick > SAVE_INTERVAL * 2;
            lastTick = Date.now();
            if (!wasAsleep && GatewayConnectionStore.isConnected()) updateFriends([...onlineFriends]);
        }, SAVE_INTERVAL);

        lastOnline = { ...await DataStore.get(STORAGE_KEY), ...lastOnline };
        updateFriends(RelationshipStore.getFriendIDs());
    },

    stop() {
        clearInterval(intervalId);
        onlineFriends.clear();
    },

    renderLastOnline({ user, status }: { user: User; status: OnlineStatus; }) {
        if (status !== "offline" || !lastOnline[user.id] || !RelationshipStore.isFriend(user.id)) return null;

        return <LastOnlineText userId={user.id} />;
    }
});
