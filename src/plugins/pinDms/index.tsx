/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { ChevronSmallDownIcon, ChevronSmallUpIcon, PencilIcon, PinIcon, TrashIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { makeLazy } from "@utils/lazy";
import { classes } from "@utils/misc";
import definePlugin, { OptionType, StartAt } from "@utils/types";
import { Channel } from "@vencord/discord-types";
import { findComponentByCodeLazy, findCssClassesLazy } from "@webpack";
import { ChannelStore, Clickable, ContextMenuApi, FluxDispatcher, FriendRowStore, Menu, PrivateChannelSortStore, React, RelationshipStore, SelectedChannelStore, useStateFromStores } from "@webpack/common";

import { contextMenus } from "./components/contextMenu";
import { openCategoryModal } from "./components/CreateCategoryModal";
import { canMoveCategory, canMoveCategoryInDirection, Category, categoryLen, collapseCategory, currentUserCategories, getCategoryByIndex, getCategoryChannels, getChannelList, getNavigationChannels, init, isPinned, moveCategory, removeCategory, usePinnedDms } from "./data";

interface ChannelComponentProps {
    channel: Channel;
    selected: boolean;
}

interface PinnedChannelProps extends ChannelComponentProps {
    ChannelComponent: React.ComponentType<ChannelComponentProps>;
}

const PinnedChannel = ErrorBoundary.wrap(({ ChannelComponent, channel, selected }: PinnedChannelProps) => (
    <ChannelComponent channel={channel} selected={selected} />
), { noop: true });

const getMemoizedPinnedChannel = makeLazy(() => React.memo(PinnedChannel));

interface FriendSection {
    key: string;
    pinDms?: boolean;
    collapsed?: boolean;
    rows: { userId?: string; pinDmsChannelId?: string; }[];
}

const headerClasses = findCssClassesLazy("privateChannelsHeaderContainer", "headerText");
const PrivateChannelRow = findComponentByCodeLazy<{ channel: Channel; selected: boolean; }>(".getAnyStreamForUser(", "recipients.some(");

let lastFriendSections: { sections: FriendSection[]; order: string[] | false; result: FriendSection[]; } | null = null;

const FriendSidebarChannel = ErrorBoundary.wrap(({ channelId }: { channelId: string; }) => {
    const channel = useStateFromStores([ChannelStore], () => ChannelStore.getChannel(channelId));
    const selected = useStateFromStores([SelectedChannelStore], () => SelectedChannelStore.getChannelId() === channelId);

    return channel ? <div className="vc-pindms-sidebar-channel"><PrivateChannelRow channel={channel} selected={selected} /></div> : null;
}, { noop: true });

function openCategoryMenu(e: React.MouseEvent, category: Category) {
    ContextMenuApi.openContextMenu(e, () => (
        <Menu.Menu
            navId="vc-pindms-header-menu"
            onClose={() => FluxDispatcher.dispatch({ type: "CONTEXT_MENU_CLOSE" })}
            color="danger"
            aria-label="Pin DMs Category Menu"
        >
            <Menu.MenuItem
                id="vc-pindms-edit-category"
                label="Edit Category"
                icon={PencilIcon}
                leadingAccessory={{ type: "icon", icon: PencilIcon }}
                action={() => openCategoryModal(category.id, null)}
            />

            {
                canMoveCategory(category.id) && (
                    <>
                        {
                            canMoveCategoryInDirection(category.id, -1) && <Menu.MenuItem
                                id="vc-pindms-move-category-up"
                                label="Move Up"
                                icon={ChevronSmallUpIcon}
                                leadingAccessory={{ type: "icon", icon: ChevronSmallUpIcon }}
                                action={() => moveCategory(category.id, -1)}
                            />
                        }
                        {
                            canMoveCategoryInDirection(category.id, 1) && <Menu.MenuItem
                                id="vc-pindms-move-category-down"
                                label="Move Down"
                                icon={ChevronSmallDownIcon}
                                leadingAccessory={{ type: "icon", icon: ChevronSmallDownIcon }}
                                action={() => moveCategory(category.id, 1)}
                            />
                        }
                    </>

                )
            }

            <Menu.MenuSeparator />
            <Menu.MenuItem
                id="vc-pindms-delete-category"
                color="danger"
                label="Delete Category"
                icon={TrashIcon}
                leadingAccessory={{ type: "icon", icon: TrashIcon }}
                action={() => removeCategory(category.id)}
            />

        </Menu.Menu>
    ));
}

export let instance: any;

export const enum PinOrder {
    LastMessage,
    Custom
}

export const settings = definePluginSettings({
    pinOrder: {
        type: OptionType.SELECT,
        description: "Which order should pinned DMs be displayed in?",
        options: [
            { label: "Most recent message", value: PinOrder.LastMessage, default: true },
            { label: "Custom (right click channels to reorder)", value: PinOrder.Custom }
        ],
        onChange: () => FluxDispatcher.dispatch({ type: "FRIENDS_LIST_TEAR_DOWN" })
    },
    canCollapseDmSection: {
        type: OptionType.BOOLEAN,
        displayName: "Can Collapse DM Section",
        description: "Allow uncategorised DMs section to be collapsable",
        default: false
    },
    dmSectionCollapsed: {
        type: OptionType.BOOLEAN,
        displayName: "DM Section Collapsed",
        description: "Collapse DM section",
        default: false,
        hidden: true
    },
    friendsSidebarGroupDms: {
        type: OptionType.BOOLEAN,
        description: "Show pinned group DMs in the friends sidebar.",
        default: true,
        onChange: () => FluxDispatcher.dispatch({ type: "FRIENDS_LIST_TEAR_DOWN" })
    },
    userBasedCategoryList: {
        type: OptionType.CUSTOM,
        default: {} as Record<string, Category[]>,
        description: "",
        onChange: () => FluxDispatcher.dispatch({ type: "FRIENDS_LIST_TEAR_DOWN" })
    },
});

export default definePlugin({
    name: "PinDMs",
    description: "Allows you to pin private channels to the top of your DM list. To pin/unpin or re-order pins, right click DMs",
    tags: ["Friends", "Organisation"],
    authors: [Devs.Ven, Devs.Aria],
    isModified: true,
    settings,
    contextMenus,

    patches: [
        {
            // Filtering DMs without rendering their new sections would make them disappear.
            find: '"dm-quick-launcher"===',
            group: true,
            replacement: [
                {
                    // Filter out pinned channels from the private channel list
                    match: /(?<=channels:\i,)privateChannelIds:(\i)(?=,listRef:)/,
                    replace: "...$self.getChannelList($1)"
                },
                {
                    // Insert the pinned channels to sections
                    match: /(?<=renderRow:this\.renderRow,)sections:\[.+?1\)]/,
                    replace: "...$self.makeProps(this,{$&})"
                },

                // Rendering
                {
                    match: /renderRow(?:",|=)(\i)=>{(?<=renderDM(?:",|=).+?(\i\.\i),\{channel:.+?)/,
                    replace: "$&if($self.isChannelHidden($1.section,$1.row))return null;if($self.isCategoryIndex($1.section))return $self.renderChannel($1.section,$1.row,$2);"
                },
                {
                    match: /renderSection(?:",|=)(\i)=>{/,
                    replace: "$&if($self.isCategoryIndex($1.section))return $self.renderCategory($1);"
                },

                // Fix Row Height
                {
                    match: /(\.startsWith\("section-divider"\).+?return 1===)(\i)/,
                    replace: "$1($2-$self.categoryLen())"
                },
                {
                    match: /getRowHeight(?:",|=)\((\i),(\i)\)=>{/,
                    replace: "$&if($self.isChannelHidden($1,$2))return 0;"
                }
            ]
        },
        {
            find: '"dm-quick-launcher"===',
            replacement: [
                {
                    match: /let{density:\i}.{0,80}?listScrollerRef:/,
                    replace: "$self.usePinnedDms();$&"
                },
                {
                    match: /renderSection(?:",|=).{0,300}?"span",{/,
                    replace: "$&...$self.makeSpanProps(),"
                },

                // Let the list measure section headers and rows at the current density.
                {
                    match: /scrollToChannel\((\i)\){/,
                    replace: "$&if($self.scrollToChannel(this,$1))return;"
                }
            ]
        },

        // Fix Alt Up/Down navigation
        {
            find: ".APPLICATION_STORE&&",
            replacement: {
                // channelIds = __OVERLAY__ ? stuff : [...getStaticPaths(),...channelIds)]
                match: /(?<=\i=__OVERLAY__\?\i:\[\.\.\.\i\(\),\.\.\.)\i/,
                replace: "$self.getNavigationChannels($&)"
            }
        },

        // fix alt+shift+up/down
        {
            find: "=()=>!1,ensureChatIsVisible:",
            replacement: {
                match: /(?<=\i===\i\.ME\?)\i\.\i\.getPrivateChannelIds\(\)/,
                replace: "$self.getNavigationChannels($&)"
            }
        },

        // Friends sidebar
        {
            find: 'displayName="FriendRowStore"',
            replacement: [
                {
                    match: /(?<=getSections\(\)\{.{0,80}?,)\i(?=\})/,
                    replace: "$self.getFriendSections($&)"
                },
                {
                    // Track pinned DM recipients even if they aren't friends
                    match: /\i\.\i\.isFriend(?=\()/g,
                    replace: "$self.isFriendRow"
                },
                {
                    match: /\i\.\i\.getFriendIDs\(\)/g,
                    replace: "$self.getFriendRowIds($&)"
                }
            ]
        },
        {
            find: 'location:"FriendsSidebar"',
            replacement: [
                {
                    match: /(?<=\[)\i\.\i(?=\],\(\)=>\i\.\i\.getSections\(\))/g,
                    replace: "$&,$self.PrivateChannelSortStore"
                },
                {
                    match: /let (\i)=(\i\[\i\])\?\.key;return null!=\1&&(\i)\.has\(\1\)/,
                    replace: "return $self.isFriendSectionCollapsed($2,$3)"
                },
                {
                    match: /(?<=useCallback\((\i)=>\{)(?=\i\(\i=>\{let \i=new Set\(\i\);return \i\.delete\(\1\))/,
                    replace: "if($self.toggleFriendSection($1))return;"
                },
                {
                    match: /(?<=null==(\i)\|\|null==\i\?null:)(?=\i\.type===\i\.\i\.VOICE_GROUP\?)/,
                    replace: "null!=$1.pinDmsChannelId?$self.renderFriendSidebarChannel($1):"
                },
                {
                    match: /(?<=\i=(\i)\.key,\i=\i\.useCallback\(\(\)=>\i\(\i\).{0,800}?"aria-label":\i,onClick:\i,)/,
                    replace: "onContextMenu:e=>$self.openFriendSectionMenu(e,$1),"
                },
                {
                    match: /(?<=\{let\{section:(\i)\}=\i;)(?=switch\(\i\.type\))/,
                    replace: "if($1.pinDms)return $self.renderFriendSectionIcon($1);"
                },
                {
                    match: /(?<=\{let\{section:(\i)\}=\i;)(?=return \i\.type===\i\.\i\.GAME\?)/,
                    replace: "if($1.pinDms)return $self.renderFriendSectionLabel($1);"
                }
            ]
        },
    ],

    channelSections: [] as string[][],

    set _instance(i: any) {
        this.instance = i;
        instance = i;
    },

    startAt: StartAt.WebpackReady,
    start: init,
    flux: {
        CONNECTION_OPEN: init,
    },

    usePinnedDms,
    categoryLen,
    getChannelList,
    getNavigationChannels,

    makeProps(instance, { sections }: { sections: number[]; }) {
        this._instance = instance;
        if (!instance?.props?.privateChannelIds) {
            this.channelSections = [];
            return { sections };
        }

        const { pinnedChannelIds = [], privateChannelIds, selectedChannelId } = instance.props;
        const pins = pinnedChannelIds.map((ids: string[], i: number) =>
            getCategoryByIndex(i)?.collapsed ? ids.filter(id => id === selectedChannelId) : ids
        );

        // Section 0 contains the links above the DMs.
        const collapsed = settings.store.canCollapseDmSection && settings.store.dmSectionCollapsed;
        this.channelSections = [[], ...pins, collapsed ? [] : privateChannelIds];

        // Empty categories need a zero-height row to show their header.
        const pinCounts = pins.map(ids => Math.max(ids.length, 1));
        const dmCount = collapsed ? Math.min(privateChannelIds.length, 1) : privateChannelIds.length;

        return {
            sections: [sections[0], ...pinCounts, dmCount],
        };
    },

    makeSpanProps() {
        return settings.store.canCollapseDmSection ? {
            onClick: () => this.collapseDMList(),
            role: "button",
            style: { cursor: "pointer" }
        } : undefined;
    },

    isCategoryIndex(sectionIndex: number) {
        return sectionIndex > 0 && sectionIndex < this.channelSections.length - 1;
    },

    collapseDMList() {
        settings.store.dmSectionCollapsed = !settings.store.dmSectionCollapsed;
    },

    isChannelHidden(section: number, row: number) {
        const ids = this.channelSections[section];
        if (section === 0 || !ids) return false;

        const channels = this.instance?.props?.channels;
        return channels ? !channels[ids[row]] : this.isCategoryIndex(section);
    },

    scrollToChannel(instance, channelId: string | null) {
        if (!channelId || !instance?._list || !instance.props) return false;

        try {
            for (let section = 1; section < this.channelSections.length; section++) {
                const row = this.channelSections[section].indexOf(channelId);
                if (row === -1) continue;

                instance._list.scrollToIndex({ section, row, padding: instance.props.padding });
                return true;
            }
        } catch {
            // Fall back to Discord's scroll handling.
        }

        return false;
    },

    get PrivateChannelSortStore() {
        return PrivateChannelSortStore;
    },

    isFriendRow(userId: string) {
        const channelId = ChannelStore.getDMFromUserId(userId);
        return RelationshipStore.isFriend(userId) || channelId != null && isPinned(channelId);
    },

    getFriendRowIds(friendIds: string[]) {
        return [...friendIds, ...currentUserCategories.flatMap(c => c.channels).flatMap(id => {
            const channel = ChannelStore.getChannel(id);
            return channel?.isDM() ? channel.getRecipientId() ?? [] : [];
        })];
    },

    getFriendSections(sections: FriendSection[]) {
        const order = settings.store.pinOrder === PinOrder.LastMessage && PrivateChannelSortStore.getPrivateChannelIds();
        if (lastFriendSections?.sections === sections && lastFriendSections.order === order) return lastFriendSections.result;

        const pinned = currentUserCategories.map(category => ({
            key: `vc-pindms-${category.id}`,
            label: category.name,
            color: category.color,
            collapsed: category.collapsed,
            pinDms: true,
            rows: getCategoryChannels(category).flatMap<FriendSection["rows"][number]>(id => {
                const channel = ChannelStore.getChannel(id);
                if (channel?.isGroupDM()) return settings.store.friendsSidebarGroupDms ? [{ pinDmsChannelId: id }] : [];

                const recipientId = channel?.isDM() && channel.getRecipientId();
                const row = recipientId && FriendRowStore.getRow(recipientId);
                return row ? [row] : [];
            })
        })).filter(s => s.rows.length);

        const pinnedIds = new Set(pinned.flatMap(s => s.rows.map(r => r.userId)));
        const result = [
            ...pinned,
            ...sections
                .map(s => ({ ...s, rows: s.rows.filter(r => !pinnedIds.has(r.userId)) }))
                .filter(s => s.rows.length)
        ];

        lastFriendSections = { sections, order, result };
        return result;
    },

    isFriendSectionCollapsed(section: FriendSection | undefined, collapsed: Set<string>) {
        if (section?.pinDms) return !!section.collapsed;
        return section != null && collapsed.has(section.key);
    },

    toggleFriendSection(key: string) {
        const category = currentUserCategories.find(c => `vc-pindms-${c.id}` === key);
        if (!category) return false;

        collapseCategory(category.id, !category.collapsed);
        return true;
    },

    openFriendSectionMenu(e: React.MouseEvent, section: FriendSection) {
        const category = currentUserCategories.find(c => `vc-pindms-${c.id}` === section.key);
        if (category) openCategoryMenu(e, category);
    },

    renderFriendSidebarChannel({ pinDmsChannelId }: { pinDmsChannelId: string; }) {
        return <FriendSidebarChannel key={pinDmsChannelId} channelId={pinDmsChannelId} />;
    },

    renderFriendSectionIcon({ color }: { color: number; }) {
        return <PinIcon width={16} height={16} fill={`#${color.toString(16).padStart(6, "0")}`} />;
    },

    renderFriendSectionLabel({ label, color }: { label: string; color: number; }) {
        return <span style={{ color: `#${color.toString(16).padStart(6, "0")}` }}>{label}</span>;
    },

    renderCategory: ErrorBoundary.wrap(({ section }: { section: number; }) => {
        const category = getCategoryByIndex(section - 1);
        if (!category) return null;

        return (
            <Clickable
                onClick={() => collapseCategory(category.id, !category.collapsed)}
                onContextMenu={e => openCategoryMenu(e, category)}
            >
                <h2
                    className={classes(headerClasses.privateChannelsHeaderContainer, "vc-pindms-section-container", category.collapsed ? "vc-pindms-collapsed" : "")}
                    style={{ color: `#${category.color.toString(16).padStart(6, "0")}` }}
                >
                    <span className={headerClasses.headerText}>
                        {category?.name ?? "uh oh"}
                    </span>
                    <svg className="vc-pindms-collapse-icon" aria-hidden="true" role="img" xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" viewBox="0 0 24 24">
                        <path fill="currentColor" d="M9.3 5.3a1 1 0 0 0 0 1.4l5.29 5.3-5.3 5.3a1 1 0 1 0 1.42 1.4l6-6a1 1 0 0 0 0-1.4l-6-6a1 1 0 0 0-1.42 0Z"></path>
                    </svg>
                </h2>
            </Clickable>
        );
    }, { noop: true }),

    renderChannel(sectionIndex: number, index: number, ChannelComponent: React.ComponentType<ChannelComponentProps>) {
        const props = this.instance?.props;
        const channel = props?.channels?.[this.channelSections[sectionIndex]?.[index]];
        if (!channel) return null;

        const MemoizedPinnedChannel = getMemoizedPinnedChannel();

        return (
            <MemoizedPinnedChannel
                key={channel.id}
                ChannelComponent={ChannelComponent}
                channel={channel}
                selected={props.selectedChannelId === channel.id}
            />
        );
    }
});
