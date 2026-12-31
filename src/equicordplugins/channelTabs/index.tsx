/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { DataStore } from "@api/index";
import ErrorBoundary from "@components/ErrorBoundary";
import { LinkIcon } from "@components/Icons";
import { comboEquals, comboFromEvent } from "@equicordplugins/commandPalette/ui/keyboard";
import { Devs, EquicordDevs } from "@utils/constants";
import definePlugin from "@utils/types";
import { Channel, Message, User } from "@vencord/discord-types";
import { ChannelStore, Menu } from "@webpack/common";
import { ComponentType } from "react";

import BookmarkButton, { BookmarkBar } from "./components/BookmarkContainer";
import { NotificationDot, TabAvatar, TabNumber } from "./components/ChannelTab";
import { tabContextMenuPatch } from "./components/ContextMenus";
import { cl, getMaxTabs, getServerTab, getStartupTabs, getViewedBookmark, openInTab, settings, setViewedBookmark, shouldUseOwnTab, staysOnViewedBookmark, Tab } from "./util";

const mentionContextMenuPatch: NavContextMenuPatchCallback = (children, { channel, messageId }: { channel: Channel, messageId?: string; }) => {
    const menuItem = (
        <Menu.MenuItem
            label="Open in New Tab"
            id="open-link-in-tab"
            icon={LinkIcon}
            leadingAccessory={{ type: "icon", icon: LinkIcon }}
            action={() => openInTab(
                `/channels/${channel.guild_id || "@me"}/${channel.id}${messageId ? `/${messageId}` : ""}`,
                !!messageId || settings.store.openInNewTabAutoSwitch
            )}
        />
    );

    const group = findGroupChildrenByChildId("channel-copy-link", children);
    if (group) group.push(menuItem);
    else children.splice(-1, 0, <Menu.MenuGroup>{menuItem}</Menu.MenuGroup>);
};

function onKeyDown(e: KeyboardEvent) {
    const combo = comboFromEvent(e);
    if (e.repeat || !combo || !comboEquals(combo, settings.store.bookmarkBarKeybind)) return;

    e.preventDefault();
    e.stopPropagation();
    settings.store.showBookmarkBar = !settings.store.showBookmarkBar;
}

export default definePlugin({
    name: "ChannelTabs",
    description: "Adds bookmarks, compact tabs and more options to Discord's channel tabs",
    tags: ["Appearance", "Customisation", "Organisation", "Servers"],
    authors: [Devs.TheSun, Devs.TheKodeToad, EquicordDevs.keifufu, Devs.Nickyux, EquicordDevs.DiabeloDEV, EquicordDevs.justjxke, EquicordDevs.keircn],
    dependencies: ["ContextMenuAPI", "ConcatenatedModules"],
    contextMenus: {
        "channel-mention-context": mentionContextMenuPatch,
        "channel-tab-context": tabContextMenuPatch
    },
    patches: [
        {
            find: "desktop-channel-tabs",
            replacement: [
                {
                    match: /return \i\.useConfig\(\{location:\i\},.{0,80}?\)\.enabled&&\(0,\i\.\i\)\(\)/,
                    replace: "return!0"
                },
                {
                    match: /return\(0,\i\.\i\)\(\)&&\i\.getConfig\(\{location:\i\}\)\.enabled/,
                    replace: "return!0"
                }
            ]
        },
        {
            find: '"ChannelTabsStore.initialize"',
            replacement: [
                {
                    match: /return \i\.default\.getCurrentUser\(\)\?\.isStaff\(\)===!0\?25:9/,
                    replace: "return $self.getMaxTabs()"
                },
                // keep the compact state when a tab navigates
                {
                    match: /(?<=return\{id:(\i)\.id,)pinned:/,
                    replace: "compact:$1.compact,$&"
                },
                {
                    match: /(?<=return\{id:String\(\i\+\+\),\.\.\.\i,)pinned:!1/,
                    replace: "compact:$self.settings.store.openNewTabsInCompactMode,$&"
                },
                {
                    match: /(?=CHANNEL_TABS_OPEN:function\(\i\)\{if\(!\i\|\|(\i)\.length>=)/,
                    replace: "VC_CHANNEL_TABS_TOGGLE_COMPACT(e){$1=$1.map(t=>t.id===e.tabId?{...t,compact:!t.compact}:t)},"
                },
                // one tab per server
                {
                    match: /(?=let (\i)=(\i)\.find\(\i=>\i\.id===(\i)\);if\(null==\1\|\|\(0,\i\.\i\)\(\1,(\i)\)\)return!1;)/,
                    replace: "let vcTab=$self.getServerTab($4,$2,$3);if(vcTab&&($3=vcTab.id,vcTab.channelId===$4.channelId))return;"
                },
                // pinned tabs already switch to an existing tab or open a new one when navigating
                {
                    match: /(?<=if\(\i\(\),)\i\.pinned(?=\)\{let \i=(\i)\.find\(\i=>\(0,\i\.\i\)\(\i,(\i)\)\))/,
                    replace: "($&||$self.shouldUseOwnTab($2,$1))"
                },
                // bookmarks viewed without a tab
                {
                    match: /if\(!\i\|\|\(\i=null,\i=null,null==(\i)\)\)return!1;/,
                    replace: "$&if($self.staysOnViewedBookmark($1))return!1;"
                },
                {
                    match: /(?<=replace:(\i)\}=\i;.{0,60}?let (\i)=\{kind:"route",routePath:\i,routeLabel:\i\}),/,
                    replace: ";if($self.staysOnViewedBookmark($2,$1))return!1;let "
                },
                {
                    match: /getActiveTabId\(\)\{(?=return \i\})/,
                    replace: "$&if($self.getViewedBookmark())return null;"
                },
                // startup tabs
                {
                    match: /if\(!(\i)\)\{\1=!0;(?=let \i=\i\(\);return function\(\)\{.{0,100}?&&(\i)\.some\(\i=>\i\.id===(\i)\))/,
                    replace: "$&[$2,$3]=$self.getStartupTabs($2,$3);"
                },
                // discord only restores the last page when there are multiple tabs
                {
                    match: /\.length>1(?=&&\i\.some\(|\?this\.getActiveTab)/g,
                    replace: ".length>0"
                }
            ]
        },
        {
            find: '"keyboard_cycle"',
            replacement: [
                {
                    match: /(?<=findIndex\(\i=>\i\.id===\i\.\i)\.getActiveTabId\(\)(?=\);if\(-1)/,
                    replace: ".getActiveTab()?.id"
                },
                {
                    match: /(?<=if\()(?=!\(0,\i\.\i\)\("navigateActiveTabHistory"\))/,
                    replace: "$self.getViewedBookmark()||"
                }
            ]
        },
        {
            find: '"data-channel-tab-id":',
            replacement: [
                {
                    match: /(?<="data-channel-tab-id":\i\.id,)className:\i\(\)\(\i\.\i,/,
                    replace: "style:$self.useTabStyle(),$&$self.getTabClass(arguments[0]),"
                },
                {
                    match: /(?<=className:\i\.\i,children:\[)(?=\i\.pinned&&\(0,\i\.jsx\)\(\i\.PinIcon)/,
                    replace: "$self.renderTabNumber(arguments[0].tab),"
                },
                {
                    match: /null!=(\i)\?\i\.getAvatarURL\(void 0,18\):\(0,\i\.\i\)\(\i,18\);null!=(\i)&&\(\i=/,
                    replace: "$&$1?$self.renderTabAvatar($1,$2):"
                },
                {
                    match: /(?<="aria-hidden":!0,children:)\(0,\i\.jsx\)\(\i\.\i,\{variant:"neutral",size:"sm"\}\)/,
                    replace: "$self.renderUnreadCount(arguments[0].tab)"
                }
            ]
        },
        {
            find: '?"BACK_FORWARD_NAVIGATION":',
            replacement: [
                {
                    match: /(?<=trailing:\(0,\i\.jsxs\)\(\i\.Fragment,\{children:\[)/,
                    replace: "$self.renderBookmarkButton(),"
                },
                {
                    match: /\((\i\.\i),\{(?=className:\i,growLeading:)/,
                    replace: "($self.TitleBar,{titleBar:$1,"
                }
            ]
        },
        {
            find: '"useOpenInNewTabItem"',
            replacement: {
                match: /\(0,\i\.\i\)\((\i\.id,\(0,\i\.\i\)\(\i\)),"context_menu"\)/,
                replace: "$self.openChannel($1)"
            }
        },
        // ctrl click to open in new tab in inbox mentions
        {
            find: ".deleteRecentMention(",
            replacement: {
                match: /(?<=className:\i.\i,onJump:)(\i)=>(\i\(\i,\i\.id\))(?=.{0,40}message:(\i))/,
                replace: "$1 => { if ($1?.ctrlKey) $self.openMessage($3); else $2 }"
            }
        },
        // ctrl click to open in new tab in search results
        {
            find: "__invalid_searchResultFocusRing",
            replacement: {
                match: /(\i)\.stopPropagation.{0,50}(?=null!=(\i))/,
                replace: "$&if ($1.ctrlKey) return $self.openMessage($2);"
            }
        }
    ],

    settings,
    getMaxTabs,
    getServerTab,
    getStartupTabs,
    shouldUseOwnTab,
    getViewedBookmark,
    staysOnViewedBookmark,

    flux: {
        CHANNEL_TABS_SET_ACTIVE: () => setViewedBookmark(null),
        CHANNEL_TABS_OPEN({ background }: { background?: boolean; }) {
            if (!background) setViewedBookmark(null);
        }
    },

    start() {
        document.addEventListener("keydown", onKeyDown, true);
        DataStore.get("ChannelTabs_bookmarks").then(bookmarks => {
            if (bookmarks && !Object.keys(settings.store.bookmarks).length)
                settings.store.bookmarks = bookmarks;
        });
    },

    stop() {
        document.removeEventListener("keydown", onKeyDown, true);
    },

    renderBookmarkButton: () => <ErrorBoundary noop><BookmarkButton /></ErrorBoundary>,
    TitleBar: ({ titleBar: DiscordTitleBar, ...props }: { titleBar: ComponentType<{ className: string; }>; className: string; }) => (
        <>
            <DiscordTitleBar {...props} />
            <ErrorBoundary noop><BookmarkBar /></ErrorBoundary>
        </>
    ),
    renderTabNumber: (tab: Tab) => <ErrorBoundary noop><TabNumber tabId={tab.id} /></ErrorBoundary>,
    renderTabAvatar: (user: User, src: string) => <ErrorBoundary noop><TabAvatar user={user} src={src} /></ErrorBoundary>,
    renderUnreadCount: (tab: Tab) => tab.kind === "channel"
        ? <ErrorBoundary noop><NotificationDot channelIds={[tab.channelId]} /></ErrorBoundary>
        : null,

    useTabStyle() {
        const { tabWidthScale } = settings.use(["tabWidthScale", "compactAutoExpandSelected", "compactAutoExpandOnHover"]);
        return { "--vc-channeltabs-width-scale": tabWidthScale / 100 };
    },

    getTabClass({ tab, isActive }: { tab: Tab, isActive: boolean; }) {
        const { compactAutoExpandSelected, compactAutoExpandOnHover } = settings.store;
        return cl("tab", {
            "tab-compact": tab.compact && !(isActive && compactAutoExpandSelected),
            "tab-expand-on-hover": compactAutoExpandOnHover
        });
    },

    openChannel(channelId: string, guildId: string | null) {
        openInTab(`/channels/${guildId ?? "@me"}/${channelId}`, settings.store.openInNewTabAutoSwitch);
    },

    openMessage(message: Message) {
        const guildId = ChannelStore.getChannel(message.channel_id)?.guild_id;
        openInTab(`/channels/${guildId || "@me"}/${message.channel_id}/${message.id}`, true);
    }
});
