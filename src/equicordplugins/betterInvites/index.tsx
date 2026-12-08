/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import ErrorBoundary from "@components/ErrorBoundary";
import { InfoIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { openUserProfile } from "@utils/discord";
import { classes } from "@utils/misc";
import definePlugin, { StartAt } from "@utils/types";
import { Guild } from "@vencord/discord-types";
import { findByPropsLazy, findCssClassesLazy } from "@webpack";
import { Parser, Tooltip, UserStore } from "@webpack/common";

const AvatarStyles = findCssClassesLazy("avatar", "zalgo", "clickable");
const GuildManager = findByPropsLazy("joinGuild");

interface User {
    id: string;
    avatar: string;
    global_name: string;
    username: string;
}

function lurk(id: string) {
    GuildManager.joinGuild(id, { lurker: true })
        .then(() => { GuildManager.transitionToGuildSync(id); })
        .catch(() => { throw new Error("Guild is not lurkable"); });
}

export default definePlugin({
    name: "BetterInvites",
    description: "See invites expiration date, view inviter profile and preview servers before joining by clicking the name",
    tags: ["Appearance", "Customisation", "Chat", "Servers"],
    authors: [Devs.iamme, Devs.thororen],
    patches: [
        {
            find: "#{intl::xdCLeM::raw}",
            replacement: [
                {
                    match: /profile:\i,disableGuildNameClick:!\i/,
                    replace: "$&,invite:arguments[0].invite"
                }
            ]
        },
        {
            find: "isBannerVisible:!1})},",
            replacement: [
                {
                    match: /children:(\i)\.name\}\)\}\)\}\)/,
                    replace: "onClick:$self.Lurkable($1),$&"
                },
                {
                    match: /(profile:\i\}\))/,
                    replace: "$1,$self.renderTip({expires_at:arguments[0]?.invite?.expires_at})"
                },
                {
                    match: /(?<=\]\}\),)(?=.{0,15}onlineCount:\i\.onlineCount)/,
                    replace: "$self.renderHeader({inviter:arguments[0]?.invite?.inviter,guildName:arguments[0]?.profile?.name}),"
                },
            ]
        },
    ],
    renderTip: ErrorBoundary.wrap(({ expires_at }: { expires_at: string; }) => {
        if (!expires_at) return null;
        const timestamp = <>{Parser.parse(`<t:${Math.round(new Date(expires_at).getTime() / 1000)}:R>`)}</>;
        const tooltipText = (
            <>
                This invite will {expires_at ? <>expire {timestamp}</> : <>not expire</>}
            </>
        );

        return (
            <Tooltip text={tooltipText}>
                {({ onMouseEnter, onMouseLeave }) => (
                    <div
                        className="vc-bi-tooltip"
                        onMouseEnter={onMouseEnter}
                        onMouseLeave={onMouseLeave}
                    >
                        <InfoIcon className="vc-bi-tooltip-icon" />
                    </div>
                )}
            </Tooltip>
        );
    }, { noop: true }),
    renderHeader: ErrorBoundary.wrap(({ inviter, guildName }: { inviter: User | undefined; guildName: string; }) => {
        if (!inviter) return null;

        const userId = UserStore.getCurrentUser().id;
        const isSelf = userId === inviter.id;

        return (
            <div className="vc-bi-header-inner">
                <img
                    alt=""
                    className={classes(AvatarStyles.avatar, AvatarStyles.clickable) + " vc-bi-inviter-avatar"}
                    onClick={() => openUserProfile(inviter.id)}
                    src={inviter.avatar
                        ? `https://cdn.discordapp.com/avatars/${inviter.id}/${inviter.avatar}.webp?size=80`
                        : "/assets/1f0bfc0865d324c2587920a7d80c609b.png?size=128"}
                />
                <div className="vc-bi-header-text">
                    {isSelf
                        ? `You sent an invite to join ${guildName}`
                        : `${inviter.global_name || inviter.username} invited you to ${guildName}`}
                </div>
            </div>
        );
    }, { noop: true }),
    Lurkable: (guild?: Guild) => {
        if (!guild) return null;
        return new Set(guild.features).has("DISCOVERABLE") ? () => lurk(guild.id) : null;
    },
    startAt: StartAt.WebpackReady
});
