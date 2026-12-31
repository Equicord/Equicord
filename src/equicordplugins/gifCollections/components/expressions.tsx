/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import ErrorBoundary from "@components/ErrorBoundary";
import { FolderIcon, PencilIcon, PlusIcon, ResetIcon, TrashIcon } from "@components/Icons";
import { settings } from "@equicordplugins/gifCollections/settings";
import { createExpressionCollection, deleteExpressionCollection, EmojiPack, ExpressionType, getServerId, moveCollection, moveCollectionItem, moveFavoriteSticker, moveServer, PickerCategory, renameExpressionCollection, toggleCollectionItem, unpinServer, useExpressionLayout } from "@equicordplugins/gifCollections/utils/expressionCollections";
import { cl } from "@equicordplugins/gifCollections/utils/misc";
import { isNonNullish } from "@utils/guards";
import { classes } from "@utils/misc";
import { Emoji, Sticker } from "@vencord/discord-types";
import { Alerts, ContextMenuApi, EmojiStore, Menu, React, useDrag, useDrop } from "@webpack/common";
import type { HTMLAttributes, Key, ReactNode, RefObject } from "react";

import { openCreateCollectionModal, openRenameCollectionModal } from "./modals";

interface PickerItem {
    category: string;
    emoji?: Emoji;
    sticker?: Sticker;
    vcPack?: EmojiPack;
    vcCategory?: PickerCategory;
}

interface ElementProps extends HTMLAttributes<HTMLElement> {
    key?: Key;
    ref?: RefObject<HTMLElement | null>;
}

interface SortableProps {
    tag: "div" | "li";
    elementProps?: ElementProps;
    list: string;
    id: string;
    onMove(source: string): void;
    children: ReactNode;
}

const Sortable = ErrorBoundary.wrap(({ tag: Tag, elementProps = {}, list, id, onMove, children }: SortableProps) => {
    const { key, ref, ...props } = elementProps;
    const type = `vc-gif-collections-${list}`;

    const [{ isDragging }, drag] = useDrag(() => ({
        type,
        item: { id },
        collect: monitor => ({ isDragging: monitor.isDragging() })
    }), [type, id]);

    const [{ isTarget }, drop] = useDrop(() => ({
        accept: type,
        canDrop: (item: { id: string; }) => item.id !== id,
        drop: (item: { id: string; }) => onMove(item.id),
        collect: monitor => ({ isTarget: monitor.isOver() && monitor.canDrop() })
    }), [type, id, onMove]);

    return (
        <Tag
            {...props}
            ref={(element: HTMLElement | null) => {
                if (ref) ref.current = element;
                drag(drop(element));
            }}
            className={classes(props.className, isDragging && cl("dragging"), isTarget && cl("drop-target"))}
        >
            {children}
        </Tag>
    );
}, { noop: true });

export function isSortable({ category, sticker, vcPack, vcCategory }: PickerItem) {
    return category === "FAVORITE" && sticker != null || category === "PACK" && (vcPack ?? vcCategory)?.isCollection === true;
}

export function renderItem(item: PickerItem, tag: "div" | "li", elementProps: ElementProps, children: ReactNode) {
    const id = item.sticker?.id ?? item.emoji?.id ?? item.emoji?.name;
    if (!id || !isSortable(item)) return React.createElement(tag, elementProps, children);

    const type = item.sticker ? "sticker" : "emoji";
    const collectionId = item.vcPack?.id ?? item.vcCategory?.id;

    return (
        <Sortable
            key={elementProps.key}
            tag={tag}
            elementProps={elementProps}
            list={item.category === "FAVORITE" ? "favorite-stickers" : `${type}-${collectionId}`}
            id={id}
            onMove={source => {
                if (item.category === "FAVORITE") moveFavoriteSticker(source, id);
                else if (collectionId) moveCollectionItem(type, collectionId, source, id);
            }}
        >
            {children}
        </Sortable>
    );
}

function CategoryContextMenu({ type, id, name }: { type: ExpressionType; id: string; name?: string; }) {
    const { servers } = useExpressionLayout(type);

    return (
        <Menu.Menu
            navId="vc-expression-category"
            onClose={ContextMenuApi.closeContextMenu}
            aria-label="Expression Category Options"
        >
            {name == null
                ? (
                    <Menu.MenuItem
                        id="reset-position"
                        label="Reset Position"
                        icon={ResetIcon}
                        leadingAccessory={{ type: "icon", icon: ResetIcon }}
                        disabled={!servers.includes(id)}
                        action={() => unpinServer(type, id)}
                    />
                )
                : (
                    <>
                        <Menu.MenuItem
                            id="rename-collection"
                            label="Rename"
                            icon={PencilIcon}
                            leadingAccessory={{ type: "icon", icon: PencilIcon }}
                            action={() => openRenameCollectionModal(name, newName => renameExpressionCollection(type, id, newName))}
                        />
                        <Menu.MenuItem
                            id="delete-collection"
                            label="Delete Collection"
                            icon={TrashIcon}
                            leadingAccessory={{ type: "icon", icon: TrashIcon }}
                            action={() => {
                                if (settings.store.stopWarnings) return void deleteExpressionCollection(type, id);

                                Alerts.show({
                                    title: "Are you sure?",
                                    body: "Do you really want to delete this collection?",
                                    confirmText: "Delete",
                                    confirmColor: "danger",
                                    cancelText: "Nevermind",
                                    onConfirm: () => deleteExpressionCollection(type, id),
                                });
                            }}
                        />
                    </>
                )}
        </Menu.Menu>
    );
}

export function renderCategory(element: ReactNode, category: PickerCategory, categories: PickerCategory[]) {
    const type = category.stickers ? "sticker" : "emoji";
    const collection = category.isCollection ? category : category.pack?.isCollection ? category.pack : null;
    const id = collection?.id ?? getServerId(category);
    if (!id) return element;

    return (
        <Sortable
            key={id}
            tag="div"
            elementProps={{
                onContextMenu: e => ContextMenuApi.openContextMenu(e, () => <CategoryContextMenu type={type} id={id} name={collection?.name} />)
            }}
            list={`${type}-${collection ? "collections" : "servers"}`}
            id={id}
            onMove={source => {
                if (collection) moveCollection(type, source, id);
                else moveServer(type, source, id, categories.map(getServerId).filter(isNonNullish));
            }}
        >
            {element}
        </Sortable>
    );
}

export const expressionContextMenuPatch: NavContextMenuPatchCallback = (children, { target }: { target: HTMLElement; }) => {
    const { type, id, name } = target.dataset;
    const item = id ?? name;
    if (type !== "emoji" && type !== "sticker" || !item) return;
    if (type === "emoji" && id && !EmojiStore.getCustomEmojiById(id)) return;

    const { collections } = useExpressionLayout(type);

    children.push(
        <Menu.MenuItem
            id="add-to-collection"
            label="Add To Collection"
            icon={FolderIcon}
            leadingAccessory={{ type: "icon", icon: FolderIcon }}
        >
            {collections.map(c => (
                <Menu.MenuCheckboxItem
                    key={c.id}
                    id={`collection-${c.id}`}
                    label={c.name}
                    checked={c.items.includes(item)}
                    action={() => toggleCollectionItem(type, c.id, item)}
                />
            ))}
            {collections.length > 0 && <Menu.MenuSeparator />}
            <Menu.MenuItem
                id="create-collection"
                label="Create Collection"
                icon={PlusIcon}
                leadingAccessory={{ type: "icon", icon: PlusIcon }}
                action={() => openCreateCollectionModal(newName => createExpressionCollection(type, newName, item))}
            />
        </Menu.MenuItem>
    );
};
