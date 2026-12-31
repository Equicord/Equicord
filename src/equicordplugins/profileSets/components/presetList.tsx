/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChevronSmallDownIcon, ChevronSmallLeftIcon, ChevronSmallUpIcon, PencilIcon, RestartIcon, TrashIcon } from "@components/Icons";
import { deletePreset, movePreset, renamePreset, updatePresetFromCurrent } from "@equicordplugins/profileSets/utils/actions";
import { PresetSection, type ProfilePresetEx } from "@equicordplugins/profileSets/utils/storage";
import { classes } from "@utils/misc";
import { ContextMenuApi, IconUtils, Menu, React, TextInput, UserStore } from "@webpack/common";

import { cl } from "..";

interface PresetListProps {
    presets: ProfilePresetEx[];
    allPresets: ProfilePresetEx[];
    avatarSize: number;
    selectedPreset: ProfilePresetEx | null;
    onLoad: (index: number) => void;
    onUpdate: () => void;
    guildId?: string;
    section: PresetSection;
    currentPage: number;
    onPageChange: (page: number) => void;
}

export function PresetList({
    presets,
    allPresets,
    avatarSize,
    selectedPreset,
    onLoad,
    onUpdate,
    guildId,
    section,
    currentPage,
    onPageChange
}: PresetListProps) {
    const [renaming, setRenaming] = React.useState<number>(-1);
    const [renameText, setRenameText] = React.useState("");

    return (
        <div className={cl("list-container")}>
            {presets.map(preset => {
                const actualIndex = allPresets.indexOf(preset);
                const isRenaming = renaming === actualIndex;
                const isSelected = !isRenaming && selectedPreset === preset;
                const date = new Date(preset.timestamp);
                const formattedDate = date.toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric"
                });
                const formattedTime = date.toLocaleTimeString(undefined, {
                    hour: "2-digit",
                    minute: "2-digit"
                });

                const commitRename = () => {
                    const nextName = renameText.trim();
                    if (!nextName) return;
                    renamePreset(actualIndex, nextName, section, guildId);
                    onUpdate();
                };

                const showMoveOptions = actualIndex > 0 || actualIndex < allPresets.length - 1 || currentPage > 1;

                return (
                    <div
                        key={actualIndex}
                        tabIndex={isRenaming ? -1 : 0}
                        role="button"
                        onClick={() => {
                            if (!isRenaming) {
                                onLoad(actualIndex);
                            }
                        }}
                        onKeyDown={e => {
                            if (!isRenaming && (e.key === "Enter" || e.key === " ")) {
                                e.preventDefault();
                                onLoad(actualIndex);
                            }
                        }}
                        className={classes(cl("row"), isSelected ? "selected" : "")}
                    >
                        <div className={cl("avatar-url")}>
                            <img
                                src={preset.avatarDataUrl || IconUtils.getDefaultAvatarURL(UserStore.getCurrentUser()?.id ?? "0")}
                                alt=""
                                className={cl("avatar")}
                                style={{ width: `${avatarSize}px`, height: `${avatarSize}px` }}
                            />
                            <div className={cl("rename")}>
                                {isRenaming ? (
                                    <TextInput
                                        value={renameText}
                                        onChange={setRenameText}
                                        onBlur={() => {
                                            commitRename();
                                            setRenaming(-1);
                                        }}
                                        onKeyDown={e => {
                                            if (e.key === "Enter") {
                                                commitRename();
                                                setRenaming(-1);
                                            } else if (e.key === "Escape") {
                                                setRenaming(-1);
                                            }
                                            e.stopPropagation();
                                        }}
                                        onClick={e => e.stopPropagation()}
                                        autoFocus
                                    />
                                ) : (
                                    <>
                                        <div className={cl("name")}>
                                            {preset.name}
                                        </div>
                                        <div className={cl("timestamp")}>
                                            {formattedDate} at {formattedTime}
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                        <div className={cl("updated")}>
                            <svg
                                width="20"
                                height="20"
                                viewBox="0 0 20 20"
                                className={cl("menu-icon")}
                                onClick={e => {
                                    e.stopPropagation();
                                    ContextMenuApi.openContextMenu(e, () => (
                                        <Menu.Menu navId="preset-options" onClose={ContextMenuApi.closeContextMenu}>
                                            <Menu.MenuItem
                                                id="rename"
                                                label="Rename"
                                                icon={PencilIcon}
                                                leadingAccessory={{ type: "icon", icon: PencilIcon }}
                                                action={() => {
                                                    setRenaming(actualIndex);
                                                    setRenameText(preset.name);
                                                }}
                                            />
                                            <Menu.MenuItem
                                                id="update"
                                                label="Update"
                                                icon={RestartIcon}
                                                leadingAccessory={{ type: "icon", icon: RestartIcon }}
                                                action={async () => {
                                                    await updatePresetFromCurrent(actualIndex, section, guildId);
                                                    onUpdate();
                                                }}
                                            />
                                            <Menu.MenuSeparator />
                                            {actualIndex > 0 && (
                                                <Menu.MenuItem
                                                    id="move-up"
                                                    label="Move Up"
                                                    icon={ChevronSmallUpIcon}
                                                    leadingAccessory={{ type: "icon", icon: ChevronSmallUpIcon }}
                                                    action={() => {
                                                        movePreset(actualIndex, actualIndex - 1, section, guildId);
                                                        onUpdate();
                                                    }}
                                                />
                                            )}
                                            {actualIndex < allPresets.length - 1 && (
                                                <Menu.MenuItem
                                                    id="move-down"
                                                    label="Move Down"
                                                    icon={ChevronSmallDownIcon}
                                                    leadingAccessory={{ type: "icon", icon: ChevronSmallDownIcon }}
                                                    action={() => {
                                                        movePreset(actualIndex, actualIndex + 1, section, guildId);
                                                        onUpdate();
                                                    }}
                                                />
                                            )}
                                            {currentPage > 1 && (
                                                <Menu.MenuItem
                                                    id="move-to-page-1"
                                                    label="Move to Page 1"
                                                    icon={ChevronSmallLeftIcon}
                                                    leadingAccessory={{ type: "icon", icon: ChevronSmallLeftIcon }}
                                                    action={() => {
                                                        movePreset(actualIndex, 0, section, guildId);
                                                        onPageChange(1);
                                                        onUpdate();
                                                    }}
                                                />
                                            )}
                                            {showMoveOptions && <Menu.MenuSeparator />}
                                            <Menu.MenuItem
                                                id="delete"
                                                label="Delete"
                                                icon={TrashIcon}
                                                leadingAccessory={{ type: "icon", icon: TrashIcon }}
                                                color="danger"
                                                action={async () => {
                                                    await deletePreset(actualIndex, section, guildId);
                                                    onUpdate();
                                                }}
                                            />
                                        </Menu.Menu>
                                    ));
                                }}
                            >
                                <path
                                    fill="currentColor"
                                    d="M10 3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm0 5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm0 5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"
                                />
                            </svg>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
