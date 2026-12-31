/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { migratePluginSettings } from "@api/Settings";
import { ErrorBoundary, Paragraph, PencilIcon } from "@components/index";
import { Devs } from "@utils/constants";
import definePlugin, { StartAt } from "@utils/types";
import { Channel, ClanData, DisplayProfile, Guild, Message, ReferencedMessage, Role, User } from "@vencord/discord-types";
import { Menu, React, useEffect, useMemo } from "@webpack/common";

import {
    applyRole,
    CosmeticOverride,
    EditableGuild,
    findRole,
    getChannelName,
    getDecorationUrl,
    getEntityOverride,
    getImageKey,
    getName,
    getNameColor,
    getOriginalGuild,
    getOriginalRole,
    getServerTag,
    getUserOverride,
    hasEditedGradient,
    hasFlag,
    logger,
    originalGuild,
    OverrideFlags,
    settings,
    topicHeaders,
    useOriginals,
    UserOverride,
    UserTag,
    useUserOverride,
    withOriginals
} from "./data";
import { openEditsModal, PluginSettings } from "./edits";
import { getLocalImage, loadImages, useLocalImage, useUserAvatarURL } from "./images";
import { openEntityEditModal, openUserEditModal } from "./modal";
import { getShopProduct } from "./shop";

const addEditUser: NavContextMenuPatchCallback = (children, { user }: { user?: User; }) => {
    if (!user) {
        return;
    }

    children.push(
        <Menu.MenuItem
            id="vc-edit-user"
            label="Edit User"
            action={() => openUserEditModal(user)}
            icon={PencilIcon}
            leadingAccessory={{ type: "icon", icon: PencilIcon }}
        />
    );
};

const addEditServer: NavContextMenuPatchCallback = (children, { guild }: { guild?: Guild; }) => {
    if (!guild) {
        return;
    }

    findGroupChildrenByChildId("privacy", children)?.push(
        <Menu.MenuItem
            id="vc-edit-server"
            label="Edit Server Locally"
            action={() => openEntityEditModal("guild", guild.id)}
            icon={PencilIcon}
            leadingAccessory={{ type: "icon", icon: PencilIcon }}
        />
    );
};

const addEditChannel: NavContextMenuPatchCallback = (children, { channel }: { channel?: Channel; }) => {
    if (!channel) {
        return;
    }

    children.push(
        <Menu.MenuItem
            id="vc-edit-channel"
            label={channel.isGroupDM() ? "Edit Group Locally" : "Edit Channel Locally"}
            action={() => openEntityEditModal("channel", channel.id)}
            icon={PencilIcon}
            leadingAccessory={{ type: "icon", icon: PencilIcon }}
        />
    );
};

const addEditRole: NavContextMenuPatchCallback = (children, props: { id?: string; roleId?: string; role?: Role; }) => {
    const roleId = props.role?.id ?? props.roleId ?? props.id;
    const role = roleId && findRole(roleId);
    if (!role || role.id === role.guildId) {
        return;
    }

    children.push(
        <Menu.MenuItem
            id="vc-edit-role-locally"
            label="Edit Role Locally"
            action={() => openEntityEditModal("role", role.id)}
            icon={PencilIcon}
            leadingAccessory={{ type: "icon", icon: PencilIcon }}
        />
    );
};

export const customColorOverride = Symbol("EditEverything.customColor");

interface NameColors {
    colorString?: string | null;
    colorStrings?: { primaryColor?: string | null; } | null;
}

interface MessageNameContext {
    author: NameColors & { guildId?: string; };
    message?: Message;
    userOverride?: User;
    channel?: Channel;
}

function useNameColor(userId: string | undefined, guildId: string | undefined, original: NameColors) {
    settings.use(["users"]);
    const roleColor = guildId && (original.colorString || original.colorStrings?.primaryColor);
    return getNameColor(userId, roleColor);
}

function getCosmeticOverride(value?: CosmeticOverride | string) {
    if (!value) {
        return;
    }
    return typeof value === "string" ? { skuId: value } : value;
}

function useDecorationUrl(userId: string | undefined, size: number, canAnimate = false) {
    try {
        const { decoration } = useUserOverride(userId);
        return useMemo(() => getDecorationUrl(decoration, size, canAnimate), [decoration, size, canAnimate]);
    } catch (error) {
        logger.error("Could not get decoration URL", error);
        return;
    }
}

interface EditableProfile extends DisplayProfile {
    profileFrame?: CosmeticOverride;
    getPreviewPronouns(pending?: string | null): string | undefined;
    getPreviewBio(pending?: string | null): string | undefined;
}

const profileCache = new WeakMap<DisplayProfile, {
    override: Partial<UserOverride>;
    profile: DisplayProfile;
}>();

const editedGuilds = new WeakMap<EditableGuild, EditableGuild>();

migratePluginSettings("EditEverything", "EditUsers");

export default definePlugin({
    name: "EditEverything",
    description: "Customize how users, servers, roles, channels and group DMs appear in your Discord client.",
    authors: [Devs.Ven, Devs.thororen],
    tags: ["Appearance", "Customisation"],
    searchTerms: ["EditUsers", "EditServers", "EditServersLocally", "EditChannels", "EditRoles"],

    settings,
    settingsAboutComponent: ErrorBoundary.wrap(PluginSettings, { noop: false }),
    toolboxActions: { "View Edits": openEditsModal },
    startAt: StartAt.Init,
    async start() {
        await loadImages();
    },

    contextMenus: {
        "user-context": addEditUser,
        "user-profile-overflow-menu": addEditUser,
        "guild-context": addEditServer,
        "guild-header-popout": addEditServer,
        "channel-context": addEditChannel,
        "thread-context": addEditChannel,
        "gdm-context": addEditChannel,
        "dev-context": addEditRole,
        "role-mention-context": addEditRole,
        "guild-settings-role-context": addEditRole
    },

    patches: [
        {
            find: "getUserTag:",
            replacement: [
                {
                    match: /(?<=function \i\((\i)\)\{)(?=return \i\(\1\.global_name\))/,
                    replace: "const vcName=$self.getUsername($1?.id);if(vcName)return vcName;"
                },
                {
                    match: /(?<=function \i\((\i)\)\{)(?=if\(null!=\1\)if\(\i\(\1\.globalName\)\))/,
                    replace: "const vcName=$self.getUsername($1?.id);if(vcName)return vcName;"
                },
                {
                    match: /(?<=hidePersonalInformation\);)if\(null==(\i)\)return;let (\i)=(\i\(\1\))/,
                    replace: "const vcName=$self.useUsername($1?.id);if(null==$1)return;let $2=vcName??$3"
                }
            ]
        },
        {
            find: '"GuildMemberStore"',
            replacement: [
                {
                    match: /(?<=getNick\(\i,(\i)\)\{.{0,150})return null!=\i\?(\i)\.nick:null/,
                    replace: "return $self.getName($1,$2?.nick)??null"
                },
                {
                    match: /(?<=let \i=)\i\[\i\](?=;null!=\i&&\(\(null==\i\|\|)/,
                    replace: "$self.applyRole($&)"
                }
            ]
        },
        {
            find: '"Result cannot be null because the message is not null"',
            replacement: {
                match: /(?<=\bnick:)(\i\.nick)\b/,
                replace: "$self.getName(arguments[0]?.user?.id,$1)"
            }
        },
        {
            find: '"data-username-has-gradient"',
            replacement: {
                match: /(?<=function \i\((\i)\)\{)(?=let\{author:\i,message:\i,channel:\i,userOverride:)/,
                replace: "$1=$self.useMessageNameProps($1);"
            }
        },
        {
            find: ".MEMBER_LIST_ITEM_AVATAR_DECORATION_PADDING)",
            replacement: [
                {
                    match: /name:(\i)\?\?(\i)(?=,(?:quest|colorStrings):)/g,
                    replace: "name:$self.getName(arguments[0]?.user?.id,$1)??$2"
                },
                {
                    match: /(?<=children:\[)(\i\?.{0,80}?userName:.{0,200}?\}\)):(.{0,50}?roleName:[^}]*?animateRoleGradient:\i\}\))/,
                    replace: "$self.MemberName({member:arguments[0],styledName:$1:null,roleName:$2})"
                }
            ]
        },
        {
            find: "this.guildMemberAvatars[",
            replacement: {
                match: /this\.guildMemberAvatars\[\i\](?=.{0,150}?\.getGuildMemberAvatarURLSimple)/g,
                replace: "($self.shouldUseGuildAvatar(this.id)?$&:null)"
            }
        },
        {
            find: "#{intl::REPLY_QUOTE_MESSAGE_NOT_LOADED}",
            replacement: {
                match: /(?<=isReplyAuthorBlocked:\i,repliedAuthor:\i,.{0,150}?onPopoutRequestClose:\i\}=)\i/,
                replace: "$self.useReplyAvatarProps($&)"
            }
        },
        {
            find: "if(!this.props.showDefaultAvatarsForNullUsers)",
            replacement: {
                match: /"img",\{src:(\i)\.getAvatarURL\((\i),(\i)\)(?=,alt:\1\.username)/,
                replace: "$self.SummaryAvatar,{user:$1,guildId:$2,size:$3"
            }
        },
        {
            find: "getUserAvatarURL:",
            replacement: [
                {
                    match: /\i\((\i)(?:,\i)+\)(?=\?\?\i\(\1\.id,\1\.discriminator)/,
                    replace: "$self.getAvatarUrl($1,$&)"
                },
                {
                    match: /return \i\(\{endpoint:\i\.\i\.GUILD_ICON,path:"icons",id:\i,hash:(\i)/,
                    replace: "if(/^(?:https?|blob):/.test($1))return $1;$&"
                },
                {
                    match: /(?<=function \i\(\i\)\{let\{id:(\i),icon:\i,applicationId:\i,size:\i\}=\i;)(?=return null!=)/,
                    replace: "const vcIcon=$self.getChannelIcon($1);if(vcIcon)return vcIcon;"
                },
                {
                    match: /(?<=let \i,\{id:\i,banner:(\i)\}=\i,.{0,80}?)(?=if\(null==\1\)return null;)/,
                    replace: "if(/^(?:https?|blob):/.test($1))return $1;"
                }
            ]
        },
        {
            find: /avatarOverride:\i\}=.{0,50}?shouldAnimate:/,
            replacement: {
                match: /(?<=avatarSrc:)(?=.{0,80}?\((\i),(\i),(\i),\{).{1,200}?(?=,isAvatarAnimating:)/,
                replace: "$self.useAvatar($3,$2,$1,$&)"
            }
        },
        {
            find: 'type:"account_popout"',
            replacement: {
                // The account panel renders its avatar inside a popout callback.
                match: /(\i),\{(size:\i\.\i\.SIZE_32),src:(\i)\.getAvatarURL(?=\(.{0,40}?\),avatarDecoration:)/,
                replace: "$self.AccountAvatar,{Component:$1,$2,user:$3,getSrc:()=>$3.getAvatarURL"
            }
        },
        {
            find: "isAvatarDecorationAnimating:",
            replacement: {
                match: /(?<=avatarDecorationSrc:)(\i)(?=,isAvatarDecorationAnimating:(\i))/,
                replace: "$self.useDecorationUrl(arguments[0]?.user?.id,arguments[0]?.size,$2)??$1"
            }
        },
        {
            find: "this.isUsingGuildMemberBanner()",
            replacement: [
                {
                    // Recompute the Flux selector when this user's profile overrides change.
                    match: /(?<=\(\)=>.{0,50}?\(\i,\i,\[\i\.\i,\i\.\i\]\))(?=\))/,
                    replace: ",[$self.useProfileOverride(arguments[0])]"
                },
                {
                    match: /(?<=\.getGuildMemberProfile\(\i,\i\);return .{0,60}?null:)\i\(\i,\i\)/,
                    replace: "$self.applyProfile($&)"
                }
            ]
        },
        {
            find: ".collectibles?.nameplate)??",
            replacement: {
                match: /(?<=return )\i\.useMemo\(.{0,160}?\.collectibles\?\.nameplate.{0,100}?\]\)/,
                replace: "$self.useNameplate(arguments[0]?.user?.id,$&)"
            }
        },
        {
            find: '"SHOULD_LOAD"',
            replacement: {
                match: /(\i)\?\.getPreviewBanner\((\i),\i,\i\)(?=,\[)/,
                replace: "$self.useBanner($1,$2,()=>$&)"
            }
        },
        {
            find: ".Types.ORIGINAL_POSTER",
            replacement: {
                match: /(?<=(\i\.\i\.Types)\.ORIGINAL_POSTER\),)\i/,
                replace: "$self.getTag(arguments[0]?.user?.id,$1,$&)"
            }
        },
        {
            find: '"GuildStore"',
            group: true,
            replacement: [
                {
                    match: /(?<=getGuild=.{0,150}?)this\.database\.get\(\i\)/,
                    replace: "$self.applyGuild($&)"
                },
                {
                    match: /(?<=getGuilds=this\.database\.memoized\(\i=>\(\{\.\.\.)\i/,
                    replace: "$self.applyGuilds($&)"
                },
                {
                    match: /(?<=getGuildsArray=this\.database\.memoized\(\i=>Object\.values\()\i/,
                    replace: "$self.applyGuilds($&)"
                }
            ]
        },
        {
            find: '"GuildRoleStore"',
            group: true,
            replacement: [
                {
                    match: /(?<=getSortedRoles=.{0,80}?)Object\.values\(\i\)/,
                    replace: "$&.map($self.applyRole)"
                },
                {
                    match: /(?<=getRolesSnapshot=.{0,80}?\(\{\.\.\.)\i/,
                    replace: "$self.applyRoles($&)"
                },
                {
                    match: /(?<=getManyRoles\(\i,\i\)\{return )this\.database\.getManyRecords\(\i,\i\)/,
                    replace: "$&.map($self.applyRole)"
                },
                {
                    match: /(?<=getRole\(\i,\i\)\{return )this\.database\.getRecord\(\i,\i\)/,
                    replace: "$self.applyRole($&)"
                }
            ]
        },
        {
            // Role settings submit these records, so local edits must not reach them.
            find: '"GuildSettingsRolesStore"',
            replacement: {
                match: /\i\.\i\.getSortedRoles\(\i\.id\)/g,
                replace: "$&.map($self.getOriginalRole)"
            }
        },
        {
            find: "GuildTooltip - ",
            replacement: {
                match: /(?<=children:(\i)\.name\}\)\]\}\),)(?=\i\?)/,
                replace: "$self.renderServerDetails($1),"
            }
        },
        {
            // Server Settings submits this record, so local edits must not reach it.
            find: '"GuildSettingsStore"',
            replacement: {
                match: /\i\.\i\.get(?:Guild|Profile)\([^)]+\)/g,
                replace: "$self.getOriginalGuild($&)"
            }
        },
        {
            find: '"If guild.properties is null, existingGuild must be passed in"',
            replacement: [
                {
                    // Discord's disk cache would keep local edits after they are removed.
                    match: /(?<=function \i\((\i),\i,\i\)\{)(?=return\{\.\.\.\1,joinedAt:)/,
                    replace: "$1=$self.getOriginalGuild($1);"
                },
                {
                    match: /(?<=function \i\(\i\)\{return )\i\(\{\.\.\.\i\.\i,\.\.\.\i\}\)(?=\})/,
                    replace: "$self.applyGuild($&)"
                }
            ]
        },
        {
            find: '"GuildProfileStore"',
            replacement: {
                match: /(?<=getProfile\(\i\)\{return null==\i\?null:)\i\.get\(\i\)\?\.profile\?\?null/,
                replace: "$self.applyGuild($&)"
            }
        },
        {
            find: '"BasicGuildStore"',
            replacement: {
                match: /(?<=getGuild\(\i\)\{let \i=.{0,50}?return )\i(?=\})/,
                replace: "$self.applyGuild($&)"
            }
        },
        {
            find: "static createFromDiscoverableGuild",
            replacement: {
                match: /(?<=emojis;constructor\((\i)\)\{super\(\),)/,
                replace: "$1=$self.applyGuild($1),"
            }
        },
        {
            find: "custom_banner_hash,onlineCount",
            replacement: {
                match: /(null!=(\i)\?\i\(\2\):null);(?=return null!=\i\?\i:null==(\i)\?null:\{id:\3\.id)/,
                replace: "$self.applyGuild($1);$3=$self.applyGuild($3);"
            }
        },
        {
            // Quest ads report server and channel names and icons to Discord.
            find: "brand_safety_context",
            replacement: [
                {
                    match: /\i\[\i\](?=;if\(void 0===\i\)return null;let \i=\{id:\i\.id,name:\i\.name\};)/,
                    replace: "$self.getOriginalGuild($&)"
                },
                {
                    match: /(?<=\{id:\i\.id,name:)\(0,\i\.\i\)\(\i,\i\.default,\i\.\i\)/,
                    replace: "$self.withOriginals(()=>$&)"
                },
                {
                    match: /\i\.\i\.getGuild\(\i\)(?=:null,\i=\{guilds:)/,
                    replace: "$self.getOriginalGuild($&)"
                }
            ]
        },
        {
            // Programs connected over RPC get the real server and role details.
            find: "Request to get guild timed out.",
            replacement: [
                {
                    match: /\i\.\i\.getGuildsArray\(\)(?=\.map\(\i=>\(\{id:\i\.id,name:\i\.name,icon_url:)/,
                    replace: "$&.map($self.getOriginalGuild)"
                },
                {
                    match: /return(?=\{id:(\i)\.id,name:\1\.name,icon_url:.{0,40}?,members:)/,
                    replace: "$1=$self.getOriginalGuild($1);return"
                },
                {
                    match: /\i\.\i\.getGuild\(\i\)(?=;if\(null!=(\i)\)return null!=(\i)&&\2\.name===\1\.name)/,
                    replace: "$self.getOriginalGuild($&)"
                },
                {
                    match: /(?<=\{roles:)\i\.\i\.getSortedRoles\(\i\)/,
                    replace: "$&.map($self.getOriginalRole)"
                },
                {
                    match: /(?<=handleGuildCreate=.{0,50}?)\i\.\i\.getGuild\(\i\)(?=;0!==this\.rpcServer)/,
                    replace: "$self.getOriginalGuild($&)"
                }
            ]
        },
        {
            // The profile editor would otherwise start from, and could save, the local bio and pronouns.
            find: "?._guildMemberProfile?.bio:",
            replacement: {
                match: /(?<=\?\._guildMemberProfile\?\.(bio|pronouns):\i\?\.)(?=(?:bio|pronouns)\b)/g,
                replace: "_userProfile?."
            }
        },
        {
            find: "/role-icons`",
            replacement: [
                {
                    match: /(\i)\.startsWith\("data:"\)/,
                    replace: "/^(?:data|https?|blob):/.test($1)"
                },
                {
                    match: /(?<=return )(?=(\i)\?\.tags\?\.subscription_listing_id!=null\|\|)/,
                    replace: "/^(?:https?|blob):/.test($1?.icon)||"
                }
            ]
        },
        {
            find: /null!=\i\.primaryColor&&null!=\i\.secondaryColor;return \i&&\i\?\i:null/,
            replacement: {
                match: /(?<=return )(\i)&&(\i)\?(\i):null/g,
                replace: "($1||$self.hasEditedGradient($3))&&$2?$3:null"
            }
        },
        {
            find: /\.ENHANCED_ROLE_COLORS\)\}\)\},\i:function/,
            replacement: {
                match: /(?<=\},\i:function\(\i,(\i)\)\{return)(\(0,\i\.\i\)\(\[\i\.\i\],\(\)=>\{.{0,120}?ENHANCED_ROLE_COLORS\)\}\))/,
                replace: " $2||$self.hasEditedGradient($1?.colorStrings)"
            }
        },
        {
            find: "/clan-badges/",
            replacement: {
                match: /(?<=if\(null==(\i)\)return;)(?=let\{CDN_HOST:)/,
                replace: "if(/^https?:/.test($1))return $1;"
            }
        },
        {
            find: /void 0!==\i\?\i:\i\?\.primaryGuild,\{tag:\i,badge:/,
            replacement: [
                {
                    match: /void 0!==\i\?\i:\i\?\.primaryGuild(?=,\{tag:\i,badge:)/,
                    replace: "$self.useServerTag(arguments[0]?.userId,$&)"
                },
                {
                    match: /(?<=\)&&null!=\i\?)\i(?=\?\(0,\i\.jsx\)\(\i,\{guildId:)/,
                    replace: "($&||$self.hasServerTag(arguments[0]?.userId))"
                }
            ]
        },
        {
            find: "handleOpenTopicFromControl",
            replacement: [
                {
                    match: /(?=handleOpenTopicFromControl=)/,
                    replace: "componentDidMount(){$self.topicHeaders.add(this)}componentWillUnmount(){$self.topicHeaders.delete(this)}"
                },
                {
                    match: /(?<![.\w$])(\i)\.topic\b/g,
                    replace: "$self.getChannelTopic($1)"
                }
            ]
        },
        {
            find: /selectable:!0,.{0,60}?children:\i\.\i\.parseTopic\(\i\.topic/,
            replacement: {
                match: /(?<=parseTopic\()(\i)\.topic/,
                replace: "$self.getChannelTopic($1)"
            }
        },
        {
            find: /parseForumPostGuidelines\(\i\.topic/,
            replacement: {
                match: /(?<![.\w$])(\i)\.topic\b/g,
                replace: "$self.getChannelTopic($1)"
            }
        },
        {
            find: ".isObfuscated()||!",
            replacement: {
                match: /(?<=arguments\[4\],\i=)(\i)\.name(?=;if\(\1\.isObfuscated)/,
                replace: "$self.getChannelName($1)"
            }
        },
        {
            // Mentions are matched back to channels and roles by name when a message is sent.
            find: "parsePreprocessor:",
            replacement: [
                {
                    match: /\(0,\i\.\i\)\(\i(?:\.channel)?,\i\.default,\i\.\i(?:,!0,!0)?\)/g,
                    replace: "$self.withOriginals(()=>$&)"
                },
                {
                    match: /\i\.\i\.getRole\(\i\.id,\i\[1\]\)/,
                    replace: "$self.getOriginalRole($&)"
                },
                {
                    match: /\i\.\i\.getSortedRoles\(\i\.id\)/,
                    replace: "$&.map($self.getOriginalRole)"
                }
            ]
        },
        {
            find: 'case"channelMention":{let',
            replacement: [
                {
                    match: /(?<=case"channelMention":.{0,150}?return)\(0,\i\.\i\)\(\i,\i\.default,\i\.\i,!0,!0\)/,
                    replace: "$self.withOriginals(()=>$&)"
                },
                {
                    match: /\i\.\i\.getRole\(\i,\i\.roleId\)/,
                    replace: "$self.getOriginalRole($&)"
                }
            ]
        },
        {
            find: /getTextChannelNameDisambiguations\(\i\.guild_id\)\[\i\.id\];return`#/,
            replacement: [
                {
                    match: /\(0,\i\.\i\)\(\i,\i\.default,\i\.\i\)(?=\)\}"`;default:|\}`\}\}\(\i\),)/g,
                    replace: "$self.withOriginals(()=>$&)"
                },
                {
                    match: /\i(?=\.name\}`\),\(\i=\i,`<@&)/,
                    replace: "$self.getOriginalRole($&)"
                }
            ]
        },
        {
            find: '["aria-hidden"],"aria-label":',
            replacement: [
                {
                    match: /(?<=function\(\i\)\{let\{channel:(\i),.{0,150}?\}=\i;)(?=return \i\.recipients)/,
                    replace: "$self.useChannelIcon($1.id);"
                },
                {
                    match: /(?<=(\i)\.recipients\.length>=2&&)(?=null==\i\.icon\?)/,
                    replace: "!$self.getChannelIcon($1.id)&&"
                }
            ]
        },
        {
            find: /\?\.recipients\.length>=2&&null==\i\.icon\?/,
            replacement: {
                match: /(?<=(\i)\?\.recipients\.length>=2&&)(?=null==\i\.icon\?)/,
                replace: "!$self.getChannelIcon($1.id)&&"
            }
        },
        {
            find: "PrivateChannel.renderAvatar: Invalid prop configuration",
            replacement: [
                {
                    match: /(?=let\{channel:\i,selected:\i=!1,user:\i,activities:)/,
                    replace: "$self.useChannelIcon(arguments[0].channel.id);"
                },
                {
                    match: /(?<=(\i)\.recipients\.length>=2&&)(?=null==\i\.icon\))/,
                    replace: "!$self.getChannelIcon($1.id)&&"
                },
                {
                    match: /(?<=\.DM,\i=\i&&)(\i)\?\.primaryGuild!=null/,
                    replace: "($&||$self.hasServerTag($1?.id))"
                }
            ]
        },
        {
            find: '"GlobalDiscoveryServersSearchResultsStore"',
            replacement: {
                match: /(?<=getGuild\(\i\)\{return )\i\.get\(\i\)/,
                replace: "$self.applyGuild($&)"
            }
        },
        {
            find: '"DiscoverableGuildsStore"',
            replacement: [
                {
                    match: /(?<=getGuild\(\i\)\{return )\i\[\i\]\?\.guild\?\?null/,
                    replace: "$self.applyGuild($&)"
                },
                {
                    match: /(?<=getGuilds\(\i\)\{return \i\.map\(\i=>)\i\[\i\]\?\.guild/,
                    replace: "$self.applyGuild($&)"
                }
            ]
        }
    ],

    getOriginalGuild,
    applyRole,
    getOriginalRole,
    applyRoles: (roles: Record<string, Role>) =>
        Object.fromEntries(Object.entries(roles).map(([id, role]) => [id, applyRole(role)])),
    renderServerDetails(guild: Guild) {
        const { name } = getOriginalGuild(guild);
        const { note } = getEntityOverride("guild", guild.id);
        return (
            <>
                {name !== guild.name && <Paragraph size="xs">{name}</Paragraph>}
                {note && <Paragraph size="xs" className="vc-editEverything-note">{note}</Paragraph>}
            </>
        );
    },
    getChannelName,
    getChannelTopic: (channel: Channel) => getEntityOverride("channel", channel.id).topic || channel.topic,
    topicHeaders,
    hasEditedGradient,
    hasServerTag: (userId?: string) => Boolean(getUserOverride(userId).serverTag),
    useServerTag(userId?: string, original?: ClanData | null) {
        settings.use(["users"]);
        return getServerTag(userId, original);
    },
    withOriginals,
    getChannelIcon(channelId: string) {
        if (!useOriginals) {
            return getLocalImage(getImageKey("channel", channelId), "avatar") ?? getEntityOverride("channel", channelId).iconUrl;
        }
    },
    useChannelIcon(channelId: string) {
        settings.use(["channels"]);
        useLocalImage(getImageKey("channel", channelId), "avatar");
    },

    applyGuild<T extends EditableGuild | null | undefined>(guild: T): T {
        if (!guild) {
            return guild;
        }

        const override = getEntityOverride("guild", guild.id);
        const name = override.name || guild.name;
        const icon = getLocalImage(guild.id, "avatar") ?? (override.iconUrl || guild.icon);
        const banner = "banner" in guild ? getLocalImage(guild.id, "banner") ?? (override.bannerUrl || guild.banner) : undefined;
        if (name === guild.name && icon === guild.icon && banner === guild.banner) {
            return guild;
        }

        const cached = editedGuilds.get(guild);
        if (cached?.name === name && cached.icon === icon && cached.banner === banner) {
            return cached as T;
        }

        const edited = Object.assign({}, guild, { name, icon, [originalGuild]: guild }, "banner" in guild && { banner });
        editedGuilds.set(guild, edited);
        return edited;
    },
    applyGuilds(guilds: Record<string, Guild>) {
        return Object.fromEntries(Object.entries(guilds).map(([id, guild]) => [id, this.applyGuild(guild)]));
    },

    getName,
    useProfileOverride(userId?: string) {
        try {
            const override = useUserOverride(userId);
            const skuId = getCosmeticOverride(override.profileFrame)?.skuId;
            useEffect(() => {
                if (skuId) {
                    void getShopProduct(skuId).catch(error => logger.error("Could not load profile frame", error));
                }
            }, [skuId]);
            return override;
        } catch (error) {
            logger.error("Could not read profile override", error);
            return;
        }
    },

    applyProfile(original: EditableProfile) {
        try {
            const override = getUserOverride(original.userId);
            const { pronouns, bio, profileEffect, profileFrame, bannerColor, bannerUrl, flags } = override;
            const disableGuildBanner = hasFlag(flags, OverrideFlags.DisableServerBanners);
            if (!(pronouns || bio || profileEffect || profileFrame || bannerColor || bannerUrl || disableGuildBanner)) {
                return original;
            }

            const cached = profileCache.get(original);
            if (cached?.override === override) {
                return cached.profile;
            }

            const profile: EditableProfile = Object.assign(
                Object.create(Object.getPrototypeOf(original)),
                original
            );
            if (pronouns) {
                profile.pronouns = pronouns;
                profile.getPreviewPronouns = pending => {
                    try {
                        return pending === undefined ? pronouns : original.getPreviewPronouns(pending);
                    } catch (error) {
                        logger.error("Could not get preview pronouns", error);
                        return pending ?? undefined;
                    }
                };
            }
            if (bio) {
                profile.bio = bio;
                profile.getPreviewBio = pending => pending === undefined ? bio : original.getPreviewBio(pending);
            }
            if (profileEffect) {
                profile.profileEffect = getCosmeticOverride(profileEffect);
            }
            if (profileFrame) {
                profile.profileFrame = getCosmeticOverride(profileFrame);
            }
            if (bannerColor) {
                Object.defineProperty(profile, "primaryColor", { value: Number.parseInt(bannerColor, 16) });
            }
            if (disableGuildBanner && original._guildMemberProfile) {
                profile._guildMemberProfile = { ...original._guildMemberProfile, banner: null };
                profile.banner = original._userProfile.banner;
            }
            const keepGuildBanner = profile._guildMemberProfile?.banner && hasFlag(flags, OverrideFlags.KeepServerBanner);
            if (bannerUrl && !keepGuildBanner) {
                profile.getBannerURL = () => bannerUrl;
            }

            profileCache.set(original, { override, profile });
            return profile;
        } catch (error) {
            logger.error("Could not apply profile override", error);
            return original;
        }
    },

    useNameplate(userId: string | undefined, fallback: unknown) {
        const { nameplate } = useUserOverride(userId);
        return typeof nameplate === "object" && nameplate?.asset ? nameplate : fallback;
    },

    getUsername: (userId?: string) => getUserOverride(userId).username || undefined,
    useUsername: (userId?: string) => useUserOverride(userId).username || undefined,
    getTag(userId: string | undefined, types: Record<Exclude<UserTag, "" | "NONE">, number>, fallback?: number) {
        const { tag } = getUserOverride(userId);
        if (tag === "NONE") {
            return;
        }
        return tag ? types?.[tag] ?? fallback : fallback;
    },

    shouldUseGuildAvatar(userId: string) {
        const { flags, avatarUrl } = getUserOverride(userId);
        return !hasFlag(flags, OverrideFlags.DisableServerAvatars)
            && !hasFlag(flags, OverrideFlags.UseDefaultAvatar)
            && (hasFlag(flags, OverrideFlags.KeepServerAvatar) || !(avatarUrl || getLocalImage(userId, "avatar")));
    },

    useReplyAvatarProps(props: {
        referencedMessage: ReferencedMessage;
        repliedAuthor: { guildMemberAvatar?: string | null; } | null;
    }) {
        try {
            const userId = props.referencedMessage.message?.author.id;
            settings.use(["users"]);
            useLocalImage(userId, "avatar");
            if (userId && props.repliedAuthor?.guildMemberAvatar && !this.shouldUseGuildAvatar(userId)) {
                return {
                    ...props,
                    repliedAuthor: { ...props.repliedAuthor, guildMemberAvatar: null }
                };
            }
        } catch (error) {
            logger.error("Could not apply reply avatar", error);
        }
        return props;
    },

    getAvatarUrl(user: User, fallback?: string) {
        const { avatarUrl, flags } = getUserOverride(user?.id);
        if (!hasFlag(flags, OverrideFlags.UseDefaultAvatar)) {
            return getLocalImage(user?.id, "avatar") ?? (avatarUrl || fallback);
        }
    },

    useMessageNameProps(context: MessageNameContext) {
        try {
            const { author, channel, message, userOverride } = context;
            const userId = userOverride?.id ?? message?.author?.id;
            const guildId = channel?.guild_id ?? author.guildId;
            const color = useNameColor(userId, guildId, author);
            if (color) {
                return {
                    ...context,
                    author: {
                        ...author,
                        colorString: color,
                        colorStrings: null,
                        [customColorOverride]: true,
                        ...channel?.isPrivate() && { displayNameStyles: null }
                    }
                };
            }
        } catch (error) {
            logger.error("Could not apply message author colour", error);
        }
        return context;
    },

    MemberName: ErrorBoundary.wrap(function MemberName({ member, styledName, roleName }: {
        member: NameColors & { user?: User; guildId?: string; };
        styledName: React.ReactElement | null;
        roleName: React.ReactElement<NameColors>;
    }) {
        const color = useNameColor(member.user?.id, member.guildId, member);
        if (color) {
            return React.cloneElement(roleName, { colorString: color, colorStrings: null });
        }
        return styledName ?? roleName;
    }, { fallback: ({ wrappedProps }) => wrappedProps.styledName ?? wrappedProps.roleName }),

    useAvatar(
        user: User | undefined,
        member: { avatar?: string | null; } | null,
        preview: unknown,
        fallback: string | undefined
    ) {
        try {
            const userId = user?.id;
            const { flags } = useUserOverride(userId);
            const keepGuildAvatar = member?.avatar
                && !hasFlag(flags, OverrideFlags.DisableServerAvatars)
                && hasFlag(flags, OverrideFlags.KeepServerAvatar);
            const useLocal = preview === undefined && !keepGuildAvatar && !hasFlag(flags, OverrideFlags.UseDefaultAvatar);
            return useLocalImage(useLocal ? userId : undefined, "avatar") ?? fallback;
        } catch (error) {
            logger.error("Could not get avatar", error);
            return fallback;
        }
    },

    SummaryAvatar: ErrorBoundary.wrap(function SummaryAvatar({ user, guildId, size, ...props }: {
        user: User;
        guildId?: string;
        size: number;
        alt: string;
        className: string;
    }) {
        const src = useUserAvatarURL(user, guildId, size);
        return <img {...props} src={src} />;
    }, { noop: true }),

    AccountAvatar: ErrorBoundary.wrap(function AccountAvatar({ Component, user, getSrc, ...props }: {
        Component: React.ComponentType<{ src?: string; avatarDecoration?: string; }>;
        user: User;
        getSrc(): string;
        avatarDecoration?: string;
    }) {
        const { flags } = useUserOverride(user.id);
        const useDefault = hasFlag(flags, OverrideFlags.UseDefaultAvatar);
        const local = useLocalImage(useDefault ? undefined : user.id, "avatar");
        const decoration = useDecorationUrl(user.id, 40);
        return (
            <Component
                {...props}
                src={local ?? getSrc()}
                avatarDecoration={decoration ?? props.avatarDecoration}
            />
        );
    }, { noop: true }),

    useBanner(profile: DisplayProfile | undefined, preview: unknown, getSrc: () => string | undefined) {
        try {
            const userId = profile?.userId;
            const { flags } = useUserOverride(userId);
            const keepGuildBanner = profile?._guildMemberProfile?.banner != null
                && !hasFlag(flags, OverrideFlags.DisableServerBanners)
                && hasFlag(flags, OverrideFlags.KeepServerBanner);
            const useLocal = preview === undefined && !keepGuildBanner;
            return useLocalImage(useLocal ? userId : undefined, "banner") ?? getSrc();
        } catch (error) {
            logger.error("Could not get banner", error);
            return;
        }
    },

    useDecorationUrl
});
