/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { HeaderBarButton } from "@api/HeaderBar";
import { ChevronSmallDownIcon, ChevronSmallLeftIcon, ChevronSmallRightIcon, ChevronSmallUpIcon, OpenExternalIcon, StarFilled, StarOutlined } from "@components/Icons";
import { Text } from "@components/Text";
import { Bookmark, BookmarkFolder, BookmarkPosition, BookmarkProps, Bookmarks, ChannelTabsStore, cl, findBookmark, getDiscordFolderIcon, getSavedLocation, getSavedPath, getTabPath, getViewedBookmark, isBookmarkFolder, openInTab, openSaved, settings, toSavedTab, UseBookmarkMethods, useBookmarks } from "@equicordplugins/channelTabs/util";
import { CircleQuestionIcon, DiscoveryIcon, EnvelopeIcon, FriendsIcon, NitroIcon, QuestIcon, ShopIcon } from "@equicordplugins/channelTabs/util/icons";
import { getGuildAcronym } from "@utils/discord";
import { classes } from "@utils/misc";
import { Avatar, ChannelStore, Clickable, ContextMenuApi, GuildStore, Popout, React, TextInput, Tooltip, useDrag, useDrop, useRef, UserStore, useState, useStateFromStores } from "@webpack/common";

import { NotificationDot } from "./ChannelTab";
import { BookmarkContextMenu } from "./ContextMenus";

interface DraggedBookmark extends BookmarkPosition {
    isFolder: boolean;
}

function LibraryIcon({ height = 16, width = 16 }: { height?: number; width?: number; }) {
    return (
        <svg
            viewBox="0 0 24 24"
            height={height}
            width={width}
            fill="none"
        >
            <path fill="currentColor" d="M3 3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3zm2 1v16h10V4H5zm13-1h2a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-2V3zm0 2v12h1V5h-1z" />
        </svg>
    );
}

function FolderIcon({ fill }: { fill: string; }) {
    return (
        <path
            fill={fill}
            d="M20 7H12L10.553 5.106C10.214 4.428 9.521 4 8.764 4H3C2.447 4 2 4.447 2 5V19C2 20.104 2.895 21 4 21H20C21.104 21 22 20.104 22 19V9C22 7.896 21.104 7 20 7Z"
        />
    );
}

export function BookmarkIcon({ bookmark }: { bookmark: Bookmark | BookmarkFolder; }) {
    if (isBookmarkFolder(bookmark)) {
        const IconComponent = getDiscordFolderIcon(bookmark.iconName);

        const fill = bookmark.iconName === "CircleShieldIcon" ? "var(--background-base-low)" : bookmark.iconColor;
        const customIconSize = 16;

        return IconComponent
            ? <IconComponent
                height={customIconSize}
                width={customIconSize}
                color={bookmark.iconColor}
                fill={fill}
                style={{ transform: "scale(0.6666667)", transformOrigin: "center" }}
            />
            : <svg
                height={16}
                width={16}
                viewBox="0 0 24 24"
            >
                <FolderIcon fill={bookmark.iconColor} />
            </svg>;
    }

    const pageIcons: Record<string, React.ComponentType<any>> = {
        "/quest-home": QuestIcon,
        "/message-requests": EnvelopeIcon,
        "/channels/@me": FriendsIcon,
        "/shop": ShopIcon,
        "/library": LibraryIcon,
        "/discovery": DiscoveryIcon,
        "/store": NitroIcon
    };
    const PageIcon = pageIcons[getSavedPath(bookmark)];
    if (PageIcon) return <PageIcon height={16} width={16} />;

    const channel = ChannelStore.getChannel(bookmark.channelId);
    const guild = GuildStore.getGuild(bookmark.guildId);
    if (guild) return guild.icon
        ? <img
            src={`https://${window.GLOBAL_ENV.CDN_HOST}/icons/${guild?.id}/${guild?.icon}.png`}
            className={cl("bookmark-icon")}
        />
        : <div className={cl("bookmark-icon")}>
            <Text size="xxs" weight="semibold" tag="span">{getGuildAcronym(guild)}</Text>
        </div>;

    if (channel?.recipients?.length) {
        if (channel.recipients.length === 1) return (
            <Avatar
                size="SIZE_16"
                src={UserStore.getUser(channel.recipients[0]).getAvatarURL(undefined, 128)}
            />
        );
        else return (
            <img
                src={channel.icon
                    ? `https://${window.GLOBAL_ENV.CDN_HOST}/channel-icons/${channel?.id}/${channel?.icon}.png`
                    : "/assets/c6851bd0b03f1cca5a8c1e720ea6ea17.png" // Default Group Icon
                }
                className={cl("bookmark-icon")}
            />
        );
    }

    return (
        <CircleQuestionIcon height={16} width={16} />
    );
}

function BookmarkRow({ isExpanded, isInBar, folderArrow: FolderArrow = isExpanded ? ChevronSmallDownIcon : ChevronSmallRightIcon, onOpen, onOpenAll, onToggle, ...props }: BookmarkProps & {
    isExpanded: boolean;
    isInBar?: boolean;
    folderArrow?: typeof ChevronSmallDownIcon;
    onOpen: (bookmark: Bookmark, inBackground: boolean) => void;
    onOpenAll?: (folder: BookmarkFolder) => void;
    onToggle: (folder: BookmarkFolder) => void;
}) {
    const { bookmark, index, folderIndex, methods } = props;
    const isFolder = isBookmarkFolder(bookmark);
    const { bookmarkNotificationDot } = settings.use(["bookmarkNotificationDot"]);
    const isViewed = useStateFromStores([ChannelTabsStore], () => {
        const path = getViewedBookmark();
        return isFolder
            ? !isExpanded && bookmark.bookmarks.some(b => getSavedPath(b) === path)
            : getSavedPath(bookmark) === path;
    });
    const ref = useRef<HTMLDivElement>(null);
    const [dropSpot, setDropSpot] = useState<"before" | "inside" | "after">("before");

    const getDropSpot = (item: DraggedBookmark, monitor: { getClientOffset(): { x: number; y: number; } | null; }) => {
        const rect = ref.current?.getBoundingClientRect();
        const offset = monitor.getClientOffset();
        if (!rect || !offset) return "before";

        const position = isInBar ? (offset.x - rect.left) / rect.width : (offset.y - rect.top) / rect.height;
        if (isFolder && !item.isFolder && position > 0.25 && (isExpanded || position < 0.75)) return "inside";
        return position < 0.5 ? "before" : "after";
    };

    const [{ isDragging }, drag] = useDrag(() => ({
        type: "vc_Bookmark",
        item: { index, folderIndex, isFolder } satisfies DraggedBookmark,
        collect: monitor => ({ isDragging: monitor.isDragging() })
    }), [index, folderIndex, isFolder]);

    const [{ isDropTarget }, drop] = useDrop(() => ({
        accept: "vc_Bookmark",
        canDrop: (item: DraggedBookmark) => !item.isFolder || folderIndex === undefined,
        hover: (item: DraggedBookmark, monitor) => setDropSpot(getDropSpot(item, monitor)),
        drop: (item: DraggedBookmark, monitor) => {
            const spot = getDropSpot(item, monitor);
            methods.moveBookmark(item, spot === "inside"
                ? { index: Infinity, folderIndex: index }
                : { index: spot === "before" ? index : index + 1, folderIndex }
            );
        },
        collect: monitor => ({ isDropTarget: monitor.isOver() && monitor.canDrop() })
    }), [index, folderIndex, isFolder, isExpanded, methods]);

    drag(drop(ref));

    return (
        <div
            ref={ref}
            className={classes(
                cl("row", { "row-nested": folderIndex !== undefined, "row-dragging": isDragging, "row-viewed": isViewed }),
                isDropTarget && cl(`row-drop-${dropSpot}`)
            )}
            onContextMenu={e => ContextMenuApi.openContextMenu(e, () => <BookmarkContextMenu {...props} />)}
        >
            <Clickable
                className={cl("row-main")}
                onClick={e => isFolder ? onToggle(bookmark) : onOpen(bookmark, e.ctrlKey || e.metaKey)}
                onAuxClick={e => e.button === 1 && !isFolder && onOpen(bookmark, true)}
            >
                <BookmarkIcon bookmark={bookmark} />
                <Text size="sm" className={cl("name-text")}>{bookmark.name}</Text>
                {isFolder && <FolderArrow width={12} height={12} />}
                {bookmarkNotificationDot && <NotificationDot channelIds={isFolder
                    ? bookmark.bookmarks.map(b => b.channelId)
                    : [bookmark.channelId]
                } />}
            </Clickable>
            {isFolder && onOpenAll && bookmark.bookmarks.length > 0 && (
                <Tooltip text="Open All in Tabs">
                    {tooltipProps => (
                        <Clickable
                            {...tooltipProps}
                            className={cl("open-all")}
                            aria-label="Open All in Tabs"
                            onClick={() => onOpenAll(bookmark)}
                        >
                            <OpenExternalIcon width={16} height={16} />
                        </Clickable>
                    )}
                </Tooltip>
            )}
        </div>
    );
}

function BookmarkPopout({ bookmarks, methods, expandedFolders, onToggleFolder, closePopout }: {
    bookmarks: Bookmarks;
    methods: UseBookmarkMethods;
    expandedFolders: BookmarkFolder[];
    onToggleFolder: (folder: BookmarkFolder) => void;
    closePopout: () => void;
}) {
    const [query, setQuery] = useState("");
    const activeTab = useStateFromStores([ChannelTabsStore], () => ChannelTabsStore.getActiveTab());
    const saved = activeTab && findBookmark(bookmarks, getViewedBookmark() ?? getTabPath(activeTab));

    const search = query.trim().toLowerCase();
    const matches = (bookmark: Bookmark | BookmarkFolder) => bookmark.name.toLowerCase().includes(search);
    const rows = bookmarks.flatMap((bookmark, index): (BookmarkPosition & { bookmark: Bookmark | BookmarkFolder; })[] => {
        if (!isBookmarkFolder(bookmark)) return matches(bookmark) ? [{ bookmark, index }] : [];

        const children = bookmark.bookmarks.map((child, i) => ({ bookmark: child, index: i, folderIndex: index }));
        if (!search) return [{ bookmark, index }, ...expandedFolders.includes(bookmark) ? children : []];
        if (matches(bookmark)) return [{ bookmark, index }, ...children];

        const results = children.filter(child => matches(child.bookmark));
        return results.length ? [{ bookmark, index }, ...results] : [];
    });

    const open = (bookmark: Bookmark, inBackground: boolean) => {
        if (!inBackground) closePopout();
        openSaved(bookmark, inBackground);
    };

    return (
        <div className={cl("popout")}>
            <TextInput
                autoFocus
                size="sm"
                value={query}
                onChange={setQuery}
                placeholder="Search bookmarks"
                onKeyDown={e => {
                    if (e.key !== "Enter" || !search) return;
                    const result = rows.map(row => row.bookmark).find(bookmark => !isBookmarkFolder(bookmark));
                    if (result && !isBookmarkFolder(result)) open(result, e.ctrlKey || e.metaKey);
                }}
            />
            {activeTab && (
                <Clickable
                    className={cl("row", "row-main", "toggle-current")}
                    onClick={() => saved
                        ? methods.deleteBookmark(saved.index, saved.folderIndex)
                        : methods.addBookmark(toSavedTab(activeTab))
                    }
                >
                    {saved ? <StarFilled width={16} height={16} /> : <StarOutlined width={16} height={16} />}
                    <Text size="sm" className={cl("name-text")}>{saved ? "Remove from Bookmarks" : "Add to Bookmarks"}</Text>
                </Clickable>
            )}
            <div className={cl("rows")}>
                {rows.map(row => (
                    <BookmarkRow
                        key={`${row.folderIndex}-${row.index}`}
                        {...row}
                        bookmarks={bookmarks}
                        methods={methods}
                        isExpanded={isBookmarkFolder(row.bookmark) && (!!search || expandedFolders.includes(row.bookmark))}
                        onOpen={open}
                        onOpenAll={folder => {
                            closePopout();
                            folder.bookmarks.forEach(b => openInTab(getSavedPath(b), false));
                        }}
                        onToggle={onToggleFolder}
                    />
                ))}
                {!rows.length && <Text size="sm" className={cl("empty")}>{search ? "No bookmarks found" : "No bookmarks yet"}</Text>}
            </div>
        </div>
    );
}

function BookmarkBarItem({ isExpanded, onToggle, ...props }: BookmarkProps & {
    isExpanded: boolean;
    onToggle: (folder: BookmarkFolder) => void;
}) {
    const { bookmark, index } = props;
    const { bookmarkFolderDropdown, bookmarkBarPosition } = settings.use(["bookmarkFolderDropdown", "bookmarkBarPosition"]);
    const [isOpen, setIsOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const showInline = isExpanded && !bookmarkFolderDropdown;

    const children = isBookmarkFolder(bookmark) && bookmark.bookmarks.map((child, i) => (
        <BookmarkRow
            key={i}
            {...props}
            bookmark={child}
            index={i}
            folderIndex={index}
            isInBar={!bookmarkFolderDropdown}
            isExpanded={false}
            onOpen={(target, inBackground) => {
                if (!inBackground) setIsOpen(false);
                openSaved(target, inBackground);
            }}
            onToggle={onToggle}
        />
    ));

    return (
        <Popout
            position={bookmarkBarPosition === "bottom" ? "top" : "bottom"}
            align="left"
            animation={Popout.Animation.NONE}
            shouldShow={isOpen}
            onRequestClose={() => setIsOpen(false)}
            targetElementRef={ref}
            renderPopout={() => (
                <div className={cl("popout", "folder-popout")}>
                    {children && children.length ? children : <Text size="sm" className={cl("empty")}>No bookmarks yet</Text>}
                </div>
            )}
        >
            {() => (
                <div ref={ref} className={cl("bar-item", { "bar-item-expanded": showInline || isOpen })}>
                    <BookmarkRow
                        {...props}
                        isInBar
                        isExpanded={showInline}
                        folderArrow={bookmarkFolderDropdown
                            ? isOpen ? ChevronSmallUpIcon : ChevronSmallDownIcon
                            : showInline ? ChevronSmallLeftIcon : ChevronSmallRightIcon
                        }
                        onOpen={openSaved}
                        onToggle={bookmarkFolderDropdown ? () => setIsOpen(open => !open) : onToggle}
                    />
                    {showInline && children}
                </div>
            )}
        </Popout>
    );
}

export function BookmarkBar() {
    const { showBookmarkBar, bookmarkBarPosition } = settings.use(["showBookmarkBar", "bookmarkBarPosition"]);
    const userId = useStateFromStores([UserStore], () => UserStore.getCurrentUser()?.id);
    const [bookmarks = [], methods] = useBookmarks(userId);
    const [expandedFolders, setExpandedFolders] = useState<BookmarkFolder[]>([]);

    if (!showBookmarkBar || !bookmarks.length) return null;

    return (
        <div
            className={cl("bar", `bar-${bookmarkBarPosition}`)}
            onWheel={e => { e.currentTarget.scrollLeft += e.deltaY; }}
            onMouseDown={e => e.button === 1 && e.preventDefault()}
        >
            {bookmarks.map((bookmark, index) => (
                <BookmarkBarItem
                    key={index}
                    bookmark={bookmark}
                    index={index}
                    bookmarks={bookmarks}
                    methods={methods}
                    isExpanded={isBookmarkFolder(bookmark) && expandedFolders.includes(bookmark)}
                    onToggle={folder => setExpandedFolders(folders => folders.includes(folder)
                        ? folders.filter(f => f !== folder)
                        : [...folders, folder]
                    )}
                />
            ))}
        </div>
    );
}

export default function BookmarkButton() {
    const { showBookmarkBar, showBookmarks, bookmarkNotificationDot } = settings.use(["showBookmarkBar", "showBookmarks", "bookmarkNotificationDot"]);
    const userId = useStateFromStores([UserStore], () => UserStore.getCurrentUser()?.id);
    const [bookmarks = [], methods] = useBookmarks(userId);
    const [expandedFolders, setExpandedFolders] = useState<BookmarkFolder[]>([]);
    const [isOpen, setIsOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    const isSaved = useStateFromStores([ChannelTabsStore], () => {
        const activeTab = ChannelTabsStore.getActiveTab();
        return !!activeTab && !!findBookmark(bookmarks, getViewedBookmark() ?? getTabPath(activeTab));
    });

    if (!showBookmarks) return null;

    if (showBookmarkBar) return (
        <HeaderBarButton
            icon={isSaved ? StarFilled : StarOutlined}
            tooltip={isSaved ? "Remove from Bookmarks" : "Add to Bookmarks"}
            onClick={() => {
                const viewed = getViewedBookmark();
                const location = viewed ? getSavedLocation({ guildId: "@me", channelId: viewed }) : ChannelTabsStore.getActiveTab();
                if (!location) return;

                const saved = findBookmark(bookmarks, viewed ?? getTabPath(location));
                if (saved) methods.deleteBookmark(saved.index, saved.folderIndex);
                else methods.addBookmark(toSavedTab(location));
            }}
        />
    );

    return (
        <div className={cl("bookmark-button")}>
            <Popout
                position="bottom"
                align="right"
                animation={Popout.Animation.NONE}
                shouldShow={isOpen}
                onRequestClose={() => setIsOpen(false)}
                targetElementRef={ref}
                renderPopout={() => (
                    <BookmarkPopout
                        bookmarks={bookmarks}
                        methods={methods}
                        expandedFolders={expandedFolders}
                        onToggleFolder={folder => setExpandedFolders(folders => folders.includes(folder)
                            ? folders.filter(f => f !== folder)
                            : [...folders, folder]
                        )}
                        closePopout={() => setIsOpen(false)}
                    />
                )}
            >
                {(_, { isShown }) => (
                    <HeaderBarButton
                        ref={ref}
                        icon={isSaved ? StarFilled : StarOutlined}
                        tooltip={isShown ? null : "Bookmarks"}
                        aria-label="Bookmarks"
                        selected={isShown}
                        onClick={() => setIsOpen(open => !open)}
                    />
                )}
            </Popout>
            {bookmarkNotificationDot && <NotificationDot channelIds={bookmarks.flatMap(b => isBookmarkFolder(b) ? b.bookmarks : [b]).map(b => b.channelId)} />}
        </div>
    );
}
