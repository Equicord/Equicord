/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelTabsStore, cl, ensureUnreadFallbackCountsLoaded, getNotificationDotState, getUnreadFallbackCounts, settings, updateUnreadFallbackCounts } from "@equicordplugins/channelTabs/util";
import { classes } from "@utils/misc";
import { User } from "@vencord/discord-types";
import { findCssClassesLazy } from "@webpack";
import { ActiveJoinedThreadsStore, Avatar, ChannelStore, PresenceStore, ReadStateStore, useEffect, UserStore, useState, useStateFromStores } from "@webpack/common";

const dotStyles = findCssClassesLazy("numberBadge", "baseShapeRound");

export function getChannelUnreadState(channelId: string) {
    const channel = ChannelStore.getChannel(channelId);
    const newForumPostCount = channel?.guild_id && channel.isForumLikeChannel?.()
        ? ActiveJoinedThreadsStore.getNewThreadCount(channel.guild_id, channel.id)
        : 0;
    const unreadCount = ReadStateStore.getUnreadCount(channelId) || newForumPostCount;

    return {
        channelId,
        hasUnread: ReadStateStore.hasUnread(channelId) || newForumPostCount > 0,
        mentionCount: ReadStateStore.getMentionCount(channelId),
        unreadCount
    };
}

export const NotificationDot = ({ channelIds }: { channelIds: string[]; }) => {
    const userId = UserStore.getCurrentUser()?.id;
    const { persistUnreadCountFallback } = settings.use(["persistUnreadCountFallback"]);
    const [, forceUpdate] = useState(0);
    const channelStateKey = channelIds.join(",");
    const channelStates = useStateFromStores(
        [ActiveJoinedThreadsStore, ReadStateStore],
        () => channelIds.map(getChannelUnreadState)
    );
    const stateSignature = channelStates.map(state => `${state.channelId}:${Number(state.hasUnread)}:${state.mentionCount}:${state.unreadCount}`).join("|");
    const { badgeText, hasMention, shouldShow } = getNotificationDotState(
        channelStates,
        userId ? getUnreadFallbackCounts(userId) : {},
        persistUnreadCountFallback
    );

    useEffect(() => {
        if (!userId || !persistUnreadCountFallback) return;

        let didCancel = false;
        ensureUnreadFallbackCountsLoaded(userId).then(() => {
            if (didCancel) return;
            forceUpdate(prev => prev + 1);
        });

        return () => {
            didCancel = true;
        };
    }, [persistUnreadCountFallback, userId]);

    useEffect(() => {
        if (!userId || !persistUnreadCountFallback) return;
        updateUnreadFallbackCounts(userId, channelStates);
    }, [channelStateKey, persistUnreadCountFallback, stateSignature, userId]);

    return shouldShow ?
        <div
            data-has-mention={hasMention}
            className={classes(cl("notification-badge"), dotStyles.numberBadge, dotStyles.baseShapeRound)}
            style={{
                width: "16px"
            }}
            ref={node => node?.style.setProperty("background-color",
                hasMention ? "var(--danger-color, var(--red-400))" : "var(--main-color, var(--brand-experiment, var(--brand-500)))", "important"
            )}
        >
            {badgeText}
        </div> : null;
};

export function TabNumber({ tabId }: { tabId: string; }) {
    const { showTabNumbers, tabNumberPosition } = settings.use(["showTabNumbers", "tabNumberPosition"]);
    const number = useStateFromStores([ChannelTabsStore], () => {
        const tabs = ChannelTabsStore.getTabs();
        const index = tabs.findIndex(tab => tab.id === tabId);
        if (index < 8) return index + 1;
        return index === tabs.length - 1 ? 9 : null;
    }, [tabId]);

    if (!showTabNumbers || !number) return null;

    return <div className={cl("tab-number", `tab-number-${tabNumberPosition}`)}>{number}</div>;
}

export function TabAvatar({ user, src }: { user: User; src: string; }) {
    const { showStatusIndicators } = settings.use(["showStatusIndicators"]);
    const [status, isMobile] = useStateFromStores(
        [PresenceStore],
        () => [PresenceStore.getStatus(user.id), PresenceStore.isMobileOnline(user.id)] as const,
        [user.id]
    );

    return (
        <Avatar
            size="SIZE_16"
            src={src}
            status={showStatusIndicators ? status : undefined}
            isMobile={isMobile}
        />
    );
}
