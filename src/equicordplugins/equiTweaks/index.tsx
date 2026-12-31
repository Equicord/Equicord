/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import { ApplicationCommandInputType, sendBotMessage } from "@api/Commands";
import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import { HeaderBarButton } from "@api/HeaderBar";
import { addMessagePreSendListener, removeMessagePreSendListener } from "@api/MessageEvents";
import { isPluginEnabled } from "@api/PluginManager";
import { definePluginSettings, migratePluginSettings, migratePluginToSettings } from "@api/Settings";
import { Heading } from "@components/Heading";
import { ChevronSmallDownIcon, ChevronSmallUpIcon, ShieldIcon, WarningIcon } from "@components/Icons";
import channelTabs from "@equicordplugins/channelTabs";
import customRPC from "@plugins/customRPC";
import { Devs, EquicordDevs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import definePlugin, { OptionType } from "@utils/types";
import { StandingState } from "@vencord/discord-types/enums";
import { findByCodeLazy } from "@webpack";
import { ApplicationCommandIndexStore, Clickable, Constants, ExpressionPickerStore, Menu, React, RestAPI, SafetyHubStore, SettingsRouter, UserGuildSettingsStore, UserStore, useStateFromStores, VoiceStateStore } from "@webpack/common";
import { ComponentType } from "react";

migratePluginSettings("EquiTweaks", "EquicordHelper");
migratePluginToSettings(true, "EquiTweaks", "NoBulletPoints", "noBulletPoints");
migratePluginToSettings(true, "EquiTweaks", "NoModalAnimation", "noModalAnimation");
migratePluginToSettings(true, "EquiTweaks", "GuildTagSettings", "disableAdoptTagPrompt");
migratePluginToSettings(true, "EquiTweaks", "ShowAllBadges", "showAllBadges");
migratePluginToSettings(true, "EquiTweaks", "GifPickerTyping", "gifPickerTyping");

interface FavoriteGif {
    url: string;
    order: number;
}

const cl = classNameFactory("vc-equitweaks-");
const fetchSafetyHub: () => Promise<void> = findByCodeLazy("SAFETY_HUB_FETCH_START");

const StandingConfig: Record<number, { label: string; hoverColor: string; Icon: ComponentType<any>; }> = {
    [StandingState.ALL_GOOD]: { label: "All good!", hoverColor: "var(--status-positive)", Icon: ShieldIcon },
    [StandingState.LIMITED]: { label: "Limited", hoverColor: "var(--status-warning)", Icon: WarningIcon },
    [StandingState.VERY_LIMITED]: { label: "Very limited", hoverColor: "var(--orange-345)", Icon: WarningIcon },
    [StandingState.AT_RISK]: { label: "At risk", hoverColor: "var(--status-danger)", Icon: WarningIcon },
    [StandingState.SUSPENDED]: { label: "Suspended", hoverColor: "var(--interactive-muted)", Icon: WarningIcon },
};

function StandingButton() {
    const standing = useStateFromStores([SafetyHubStore], () => SafetyHubStore.getAccountStanding());
    const isInitialized = useStateFromStores([SafetyHubStore], () => SafetyHubStore.isInitialized());
    const [hovered, setHovered] = React.useState(false);

    React.useEffect(() => {
        if (!isInitialized) fetchSafetyHub().catch(() => { });
    }, [isInitialized]);

    const config = StandingConfig[standing?.state] ?? StandingConfig[StandingState.ALL_GOOD];

    return (
        <div style={{ display: "contents" }} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
            <HeaderBarButton
                tooltip={config.label}
                position="bottom"
                icon={props => <config.Icon {...props} color={hovered ? config.hoverColor : "currentColor"} />}
                onClick={() => SettingsRouter.openUserSettings("account_standing_panel")}
            />
        </div>
    );
}

function SettingsGroup({ id, name }: { id: string; name: string; }) {
    const [isOpen, setIsOpen] = React.useState(true);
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

const addAutoCorrectMenuItem: NavContextMenuPatchCallback = children => {
    const { enableAutoCorrect, autoCorrect } = settings.use(["enableAutoCorrect", "autoCorrect"]);
    if (!enableAutoCorrect) return;

    const group = findGroupChildrenByChildId("spellcheck-enabled", children, true);
    if (!group) return;

    const idx = group.findIndex(c => c?.props?.id?.includes("spellcheck-enabled"));
    group.splice(idx + 1, 0,
        <Menu.MenuCheckboxItem
            id="vc-enable-autocorrect"
            label="Enable Autocorrect"
            checked={autoCorrect}
            action={() => settings.store.autoCorrect = !settings.store.autoCorrect}
        />
    );
};

const listener = async (channelId, msg) => {
    if (!settings.store.noBulletPoints) return;
    msg.content = textProcessing(msg.content);
};

const settings = definePluginSettings({
    chatGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="chat" name="Chat" />,
    },
    forceRoleIcon: {
        type: OptionType.BOOLEAN,
        description: "Forces role icons to display next to messages in compact mode",
        restartNeeded: true,
        default: false
    },
    restoreFileDownloadButton: {
        type: OptionType.BOOLEAN,
        description: "Adds back the Download button at the top right corner of files",
        restartNeeded: true,
        default: false
    },
    noBulletPoints: {
        type: OptionType.BOOLEAN,
        description: "Stops you from typing markdown bullet points (stinky)",
        restartNeeded: true,
        default: false
    },
    gifPickerTyping: {
        type: OptionType.BOOLEAN,
        description: "Shows you as typing while the GIF picker is open",
        restartNeeded: true,
        default: false,
    },
    undoGifUnfavorite: {
        type: OptionType.BOOLEAN,
        description: "Keeps unfavorited GIFs grayed out in the GIF picker until you close it, so you can favorite them again",
        restartNeeded: true,
        default: false,
    },
    refreshSlashCommands: {
        type: OptionType.BOOLEAN,
        description: "Refreshes Slash Commands to show newly added commands without restarting your client.",
        default: false,
    },
    enableAutoCorrect: {
        type: OptionType.BOOLEAN,
        description: "Adds a chat box context menu toggle for native autocorrection and text replacements",
        restartNeeded: true,
        default: false
    },
    autoCorrect: {
        type: OptionType.BOOLEAN,
        description: "Use native autocorrection and text replacements in message editors",
        hidden: true,
        default: false
    },
    serversGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="servers" name="Servers" />,
    },
    removeActivitySection: {
        type: OptionType.BOOLEAN,
        description: "Removes the activity section above member list",
        restartNeeded: true,
        default: false,
    },
    hideVoiceIndicatorForMutedChannels: {
        type: OptionType.BOOLEAN,
        description: "Hide voice indicator in server list when only active channels are muted",
        restartNeeded: true,
        default: false,
    },
    removeChannelSuggestions: {
        type: OptionType.BOOLEAN,
        description: "Removes the Suggested channels category from the server sidebar",
        restartNeeded: true,
        default: false,
    },
    noOnboarding: {
        type: OptionType.BOOLEAN,
        description: "Skips the server onboarding by gaslighting it",
        restartNeeded: true,
        default: false,
    },
    disableAdoptTagPrompt: {
        type: OptionType.BOOLEAN,
        description: "Disable the prompt to adopt tags",
        restartNeeded: true,
        default: false,
    },
    profilesGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="profiles" name="Profiles" />,
    },
    showAllBadges: {
        type: OptionType.BOOLEAN,
        description: "Shows every profile badge instead of collapsing the rest behind +n",
        restartNeeded: true,
        default: false,
    },
    showYourOwnActivityButtons: {
        type: OptionType.BOOLEAN,
        description: "Discord hides your own activity buttons for some reason",
        restartNeeded: true,
        default: false,
    },
    miscGroup: {
        type: OptionType.COMPONENT,
        component: () => <SettingsGroup id="misc" name="Misc" />,
    },
    accountStandingButton: {
        type: OptionType.BOOLEAN,
        description: "Show an account standing button in the header bar",
        restartNeeded: true,
        default: false,
    },
    removeChannelTabs: {
        type: OptionType.BOOLEAN,
        description: "Removes Discord's channel tabs",
        restartNeeded: true,
        default: false,
    },
    maxChannelTabs: {
        type: OptionType.NUMBER,
        description: "Maximum number of Discord channel tabs you can have open",
        default: 9,
        min: 1,
    },
    noMirroredCamera: {
        type: OptionType.BOOLEAN,
        description: "Prevents the camera from being mirrored on your screen",
        restartNeeded: true,
        default: false,
    },
    noModalAnimation: {
        type: OptionType.BOOLEAN,
        description: "Remove the 300ms long animation when opening or closing modals",
        restartNeeded: true,
        default: false
    },
    disableHolidayNotifications: {
        type: OptionType.BOOLEAN,
        description: "Always use Discord's default notification sounds",
        restartNeeded: true,
        default: false,
    },
    jsonGateway: {
        type: OptionType.BOOLEAN,
        description: "Forces JSON on gateway reconnect",
        restartNeeded: true,
        default: false,
    }
});

export default definePlugin({
    name: "EquiTweaks",
    description: "A collection of small tweaks and fixes for Discord.",
    tags: ["Appearance", "Commands", "Utility"],
    dependencies: ["CommandsAPI", "HeaderBarAPI"],
    authors: [
        Devs.thororen,
        Devs.nyx,
        EquicordDevs.Naibuu,
        EquicordDevs.keircn,
        Devs.SerStars,
        EquicordDevs.mart,
        EquicordDevs.omaw,
        Devs.Samwich,
        Devs.AutumnVN,
        EquicordDevs.auggeeo,
        EquicordDevs.secp192k1,
        EquicordDevs.tie,
        EquicordDevs.itzmeshadow999,
        EquicordDevs.luqenov,
        EquicordDevs.lethied
    ],
    settings,
    contextMenus: {
        "textarea-context": addAutoCorrectMenuItem
    },
    headerBarButton: {
        icon: ShieldIcon,
        render: () => (settings.store.accountStandingButton ? <StandingButton /> : null),
    },
    patches: [
        // When focused on voice channel or group chat voice call
        {
            find: ".STATUS_WARNING_BACKGROUND})})",
            predicate: () => settings.store.noMirroredCamera,
            replacement: {
                match: /mirror:\i/,
                replace: "mirror:!1"
            },
        },
        // Popout camera when not focused on voice channel
        {
            find: "this.handleReady})",
            all: true,
            predicate: () => settings.store.noMirroredCamera,
            replacement: {
                match: /(\[\i\.\i\]:)\i/,
                replace: "$1!1"
            },
        },
        // Overriding css on Preview Camera/Change Video Background popup
        {
            find: ".PREVIEW_CAMERA_MODAL,",
            replacement: {
                match: /className:\i.\i,(?=children:\()/,
                replace: "$&style:{transform: \"scalex(1)\"},"
            },
            predicate: () => settings.store.noMirroredCamera
        },
        // Remove Activity Section above Member List
        {
            find: ".getDebugImpressionCappingDisabled();",
            predicate: () => settings.store.removeActivitySection,
            replacement: {
                match: /null==\i\|\|0.{0,100}VIEW_CHANNEL\)&&/,
                replace: "true||$&"
            },
        },
        // Show your own activity buttons because discord removes them for who knows why
        {
            find: ".USER_PROFILE_ACTIVITY_BUTTONS),",
            predicate: () => settings.store.showYourOwnActivityButtons && !isPluginEnabled(customRPC.name),
            replacement: {
                match: /.getId\(\)===\i.id/,
                replace: "$& && false"
            }
        },
        // Force Role Icon
        {
            find: "#{intl::GUILD_COMMUNICATION_DISABLED_ICON_TOOLTIP_BODY}",
            predicate: () => settings.store.forceRoleIcon,
            replacement: {
                match: /(?<=\}\):null\].{0,150}\?2:)0(?=\})/,
                replace: "1"
            }
        },
        // Restore File Download Button
        {
            find: '"VISUAL_PLACEHOLDER":',
            predicate: () => settings.store.restoreFileDownloadButton,
            replacement: {
                match: /(\.downloadUrl,showDownload:)\i/,
                replace: "$1!0"
            }
        },
        // Removes Modal Animation
        {
            find: "DURATION_IN:",
            predicate: () => settings.store.noModalAnimation,
            replacement: {
                match: /300,/,
                replace: "0,",
            }
        },
        // Removes Modal Animation
        {
            find: '="ABOVE"',
            predicate: () => settings.store.noModalAnimation,
            replacement: {
                match: /\?\?300/,
                replace: "??0",
            }
        },
        // Removes Modal Animation
        {
            find: ".SWITCH_THUMB_BACKGROUND_SELECTED_DEFAULT)",
            predicate: () => settings.store.noModalAnimation,
            replacement: {
                match: /200:300/g,
                replace: "0:0",
            },
        },
        {
            find: "GuildTagAvailableCoachmark",
            replacement: {
                match: /return.{0,200}GUILD_TAG_COACHMARK_ASSET/g,
                replace: "return null;$&"
            },
            predicate: () => settings.store.disableAdoptTagPrompt
        },
        {
            find: 'persistKey="SoundpackStore"',
            predicate: () => settings.store.disableHolidayNotifications,
            replacement: {
                match: /(?<=getSoundpack\(\)\{return )\i\.soundpack/,
                replace: '"classic"'
            }
        },
        {
            find: "JSONEncoding",
            replacement: {
                match: /void 0!==\i\?\i:/,
                replace: ""
            },
            predicate: () => settings.store.jsonGateway
        },
        {
            find: "getRecipientId()):null;",
            replacement: [
                {
                    match: /("data-drop-hovering".{0,100}selected:(?:\i|!0),upperBadge:)(\i)(?=,lowerBadge:\i)/g,
                    replace: "$1$self.hasUnmutedVoiceChannel(arguments[0]?.guild?.id)?$2:null"
                },
                {
                    match: /return (\i)\.type===\i\.\i\.GUILD_VOICE/,
                    replace: "$&&&!$self.isChannelMuted($1?.guildId,$1?.id)"
                },
                {
                    match: /\.afkChannelId\).{0,80}.filter\((\i)=>\i\.type===\i\.\i\.VOICE/,
                    replace: "$&&&!$self.isChannelMuted($1?.guildId,$1?.channelId)"
                },
                {
                    match: /\.getAllApplicationStreams\(\).filter\((\i)=>\i\.guildId===\i/,
                    replace: "$&&&!$self.isChannelMuted($1?.guildId,$1?.channelId)"
                },
                {
                    match: /\.getEmbeddedActivitiesForGuild\((\i)\)(?=.{0,100}\.flatMap\(\i=>)/,
                    replace: "$&.filter(e=>!$self.isChannelMuted($1?.guildId,e?.channelId))"
                }
            ],
            predicate: () => settings.store.hideVoiceIndicatorForMutedChannels,
        },
        {
            find: 'type:"GUILD_ONBOARDING_PROMPTS_FETCH_START"',
            replacement: {
                match: /(?<="GUILD_ONBOARDING_PROMPTS_FETCH_SUCCESS",guildId:\i,\.\.\.\i)(?=\})/,
                replace: ",enabled:!1"
            },
            predicate: () => settings.store.noOnboarding
        },
        {
            find: '"placeholder-channel-id"',
            replacement: {
                match: /let\{selectedChannel:\i,activeJoinedRelevantThreads:\i\}.{0,30}\.GUILD_DIRECTORY\|\|/,
                replace: "return false;$&"
            },
            predicate: () => settings.store.removeChannelSuggestions
        },
        {
            find: "desktop-channel-tabs",
            replacement: {
                match: /enabled:!0(?=,newTabExperience:)/g,
                replace: "enabled:!1"
            },
            predicate: () => settings.store.removeChannelTabs
        },
        {
            find: '"data-channel-tab-id":',
            replacement: {
                match: /(?<=function \i\(\)\{)(?=let\{tabs:\i,activeTabId:)/,
                replace: "return null;"
            },
            predicate: () => settings.store.removeChannelTabs && !isPluginEnabled(channelTabs.name)
        },
        {
            find: 'displayName="ChannelTabsStore"',
            replacement: {
                match: /(?<=function \i\(\)\{)(?=return.{0,80}\}let \i=\[\],\i=null,)/,
                replace: "return 1;"
            },
            predicate: () => settings.store.removeChannelTabs && !isPluginEnabled(channelTabs.name)
        },
        {
            find: 'displayName="ChannelTabsStore"',
            replacement: {
                match: /(?<=\.isStaff\(\)===!0\?25:)9/,
                replace: "$self.settings.store.maxChannelTabs"
            },
            predicate: () => !isPluginEnabled(channelTabs.name)
        },
        {
            find: '"middle_click":0===',
            replacement: {
                match: /(?<=return )(?=null!=\i&&)/,
                replace: "!1&&"
            },
            predicate: () => settings.store.removeChannelTabs && !isPluginEnabled(channelTabs.name)
        },
        {
            find: '"UserProfileBadgeList"',
            replacement: {
                match: /(?<=let \i=)(\i)(\?0:Math\.max\(.{0,40}?return \i=)\1/,
                replace: "!0$2!0"
            },
            predicate: () => settings.store.showAllBadges
        },
        // Add opening profile functionality to some connections
        {
            find: "getPlatformUserUrl:",
            replacement: [
                {
                    match: /name:("(?:Xbox|Epic Games)").{0,180}enabled:!0/g,
                    replace: "$&,getPlatformUserUrl:e=>$self.getPlatformUrl($1, e)"
                }
            ]
        },
        {
            find: "getSlateEditor:()=>",
            replacement: {
                match: /spellCheck:\i(?=,autoFocus:)/,
                replace: "$&,autoCorrect:$self.useAutoCorrect()"
            },
            predicate: () => settings.store.enableAutoCorrect
        },
        {
            find: "onPasteCapture:this.handlePasteCapture",
            replacement: {
                match: /autoCorrect:"off"(?=,"data-can-focus":)/,
                replace: 'autoCorrect:this.props.autoCorrect??"off"'
            },
            predicate: () => settings.store.enableAutoCorrect
        },
        {
            find: "renderHeaderContent()",
            replacement: {
                match: /(?<=function \i\(\i\)\{let\{ref:\i,\.\.\.\i\}=\i;)(?=\i\.useEffect\(\(\)=>\(\i\.persistSearch)/,
                replace: "$self.useGifPickerTyping();"
            },
            predicate: () => settings.store.gifPickerTyping
        },
        {
            find: '"gif-trending"',
            replacement: {
                match: /(?<=function \i\(\i\)\{)(?=let\{ref:\i,\.\.\.\i\}=\i,\{location:\i\}=.{0,150}?\.getResultQuery\(\))/,
                replace: "$self.useGifPickerTyping();"
            },
            predicate: () => settings.store.gifPickerTyping
        },
        {
            find: '.sortBy("order").reverse().value()',
            replacement: {
                match: /\i\.useMemo\(\(\)=>\i\(\)\(\i\)\.map\(.{0,100}?\.sortBy\("order"\)\.reverse\(\).{0,100}?\.value\(\),\[\i,\i\]\)/,
                replace: "$self.useUnfavoritedGifs($&)"
            },
            predicate: () => settings.store.undoGifUnfavorite
        },
        {
            find: ".GIF_UNFAVORITED,",
            replacement: [
                {
                    match: /(?<=\.max\()Object\.values\(\i\.gifs\)/,
                    replace: "[...$&,...$self.unfavoritedGifs.values()]"
                },
                {
                    match: /\.gifs\[(\i)\]=\{.{0,100}?\.categoryIds\?\?\[\]/,
                    replace: "$&,...$self.unfavoritedGifs.get($1)"
                }
            ],
            predicate: () => settings.store.undoGifUnfavorite
        },
        {
            find: "renderEmptyFavorites()",
            replacement: {
                match: /"data-selected":\i,/,
                replace: '$&"data-vc-unfavorited":this.props.item.vcUnfavorited,'
            },
            predicate: () => settings.store.undoGifUnfavorite
        },
        {
            find: "renderHeaderContent()",
            replacement: {
                match: /\i\[(\i)\.url\](?=\?\.categoryIds\.includes\()/,
                replace: "($&??$1)"
            },
            predicate: () => settings.store.undoGifUnfavorite
        },
        {
            find: ".categories.length>=100",
            replacement: {
                match: /\i\[(\i)\.url\](?=\?\.categoryIds\))/,
                replace: "($&??$1)"
            },
            predicate: () => settings.store.undoGifUnfavorite
        }
    ],
    commands: [
        {
            name: "refresh-commands",
            description: "Refresh Slash Commands",
            inputType: ApplicationCommandInputType.BUILT_IN,
            predicate: () => settings.store.refreshSlashCommands,
            execute: async (opts, ctx) => {
                try {
                    ApplicationCommandIndexStore.indices = {};
                    sendBotMessage(ctx.channel.id, { content: "Slash Commands refreshed successfully." });
                }
                catch (e) {
                    console.error("[refreshSlashCommands] Failed to refresh commands:", e);
                    sendBotMessage(ctx.channel.id, { content: "Failed to refresh commands. Check console for details." });
                }
            }
        }
    ],
    start() {
        if (settings.store.noBulletPoints) {
            addMessagePreSendListener(listener);
        }
    },
    stop() {
        if (settings.store.noBulletPoints) {
            removeMessagePreSendListener(listener);
        }
    },
    isChannelMuted(guildId: string, channelId: string) {
        const currentUserVoiceState = VoiceStateStore.getVoiceStateForUser(UserStore.getCurrentUser()?.id);
        if (currentUserVoiceState?.channelId === channelId) return false;
        return UserGuildSettingsStore.isChannelMuted(guildId, channelId);
    },
    hasUnmutedVoiceChannel(guildId: string) {
        const voiceStates = VoiceStateStore.getVoiceStates(guildId);
        const currentUserVoiceState = VoiceStateStore.getVoiceStateForUser(UserStore.getCurrentUser()?.id);

        return Object.values(voiceStates ?? {}).some(voiceState =>
            voiceState?.channelId === currentUserVoiceState?.channelId ||
            !UserGuildSettingsStore.isChannelMuted(guildId, voiceState?.channelId!)
        );
    },
    useAutoCorrect() {
        const { autoCorrect } = settings.use(["autoCorrect"]);
        return autoCorrect ? "on" : "off";
    },
    useGifPickerTyping() {
        const channelId = ExpressionPickerStore.useExpressionPickerStore(state => state.activeChannelId);

        React.useEffect(() => {
            if (!channelId) return;

            const type = () => RestAPI.post({ url: Constants.Endpoints.TYPING(channelId) });
            type();

            const interval = setInterval(type, 8000);
            return () => clearInterval(interval);
        }, [channelId]);
    },
    unfavoritedGifs: new Map<string, FavoriteGif>(),
    useUnfavoritedGifs(favorites: FavoriteGif[]) {
        const previous = React.useRef(favorites);

        React.useEffect(() => () => this.unfavoritedGifs.clear(), []);

        return React.useMemo(() => {
            previous.current.forEach(gif => this.unfavoritedGifs.set(gif.url, gif));
            favorites.forEach(gif => this.unfavoritedGifs.delete(gif.url));
            previous.current = favorites;

            const unfavorited = Array.from(this.unfavoritedGifs.values(), gif => ({ ...gif, vcUnfavorited: true }));
            return [...favorites, ...unfavorited].sort((a, b) => b.order - a.order);
        }, [favorites]);
    },
    getPlatformUrl(platform, args) {
        switch (platform) {
            case "Xbox":
                return `https://www.xbox.com/play/user/${encodeURIComponent(args.name)}`;
            case "Epic Games":
                return `https://store.epicgames.com/u/${encodeURIComponent(args.id)}`;
            default:
                return null;
        }
    }
});

function textProcessing(text: string): string {
    return text.replace(/(^|\n)(\s*)([*+-])\s+/g, "$1$2\\$3 ");
}
