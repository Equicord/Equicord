/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Heading } from "@components/Heading";
import { cl, settings } from "@equicordplugins/profileSets/index";
import { exportPresets, ImportDecision, importPresets, savePreset } from "@equicordplugins/profileSets/utils/actions";
import { loadPresetAsPending } from "@equicordplugins/profileSets/utils/profile";
import { loadPresets, presets, PresetSection, type ProfilePresetEx, setCurrentPresetIndex } from "@equicordplugins/profileSets/utils/storage";
import { classes } from "@utils/misc";
import { openModal, React, SelectedGuildStore, TextInput, useStateFromStores } from "@webpack/common";

import { ImportProfilesModal } from "./confirmModal";
import { PresetList } from "./presetList";

const PRESETS_PER_PAGE = 5;

type PresetManagerProps = {
    section?: PresetSection;
    guildId?: string;
};

export function PresetManager({ section, guildId }: PresetManagerProps) {
    const [presetName, setPresetName] = React.useState("");
    const [, forceUpdate] = React.useReducer(x => x + 1, 0);
    const [isSaving, setIsSaving] = React.useState(false);
    const [currentPage, setCurrentPage] = React.useState(1);
    const [pageInput, setPageInput] = React.useState("1");
    const [selectedPreset, setSelectedPreset] = React.useState<ProfilePresetEx | null>(null);
    const [searchMode, setSearchMode] = React.useState(false);
    const lastRandomIndexRef = React.useRef<number>(-1);
    const resolvedSection: PresetSection = section ?? "main";
    const isServerSection = resolvedSection === "server";
    const lastSelectedGuildId = useStateFromStores(
        [SelectedGuildStore],
        () => SelectedGuildStore.getLastSelectedGuildId() ?? SelectedGuildStore.getGuildId()
    );
    const resolvedGuildId = isServerSection ? (guildId ?? lastSelectedGuildId ?? undefined) : undefined;
    const canUseGuild = !isServerSection || Boolean(resolvedGuildId);

    React.useEffect(() => {
        let isActive = true;
        (async () => {
            await loadPresets(resolvedSection);
            if (!isActive) return;
            setSelectedPreset(null);
            setCurrentPage(1);
            setPageInput("1");
            setSearchMode(false);
            setPresetName("");
            forceUpdate();
        })();
        return () => {
            isActive = false;
        };
    }, [resolvedGuildId, resolvedSection]);

    const filteredPresets = !searchMode
        ? presets
        : presets.filter(preset => preset.name.toLowerCase().includes(presetName.toLowerCase()));

    const totalPages = Math.max(1, Math.ceil(filteredPresets.length / PRESETS_PER_PAGE));
    const effectivePage = Math.min(currentPage, totalPages);
    const startIndex = (effectivePage - 1) * PRESETS_PER_PAGE;
    const currentPresets = filteredPresets.slice(startIndex, startIndex + PRESETS_PER_PAGE);

    React.useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
            setPageInput(String(totalPages));
        }
    }, [currentPage, totalPages]);

    const handlePageChange = (newPage: number) => {
        if (newPage >= 1 && newPage <= totalPages) {
            setCurrentPage(newPage);
            setPageInput(String(newPage));
        }
    };

    const handleSavePreset = async () => {
        if (!canUseGuild) return;
        const trimmedName = presetName.trim();
        if (!trimmedName) return;
        setIsSaving(true);
        await savePreset(trimmedName, resolvedSection, resolvedGuildId);
        setPresetName("");
        setIsSaving(false);
        const newTotalPages = Math.ceil(presets.length / PRESETS_PER_PAGE);
        setCurrentPage(newTotalPages);
        setPageInput(String(newTotalPages));
        forceUpdate();
    };

    const applyPreset = (index: number) => {
        const preset = presets[index];
        if (!preset) return;
        setSelectedPreset(preset);
        setCurrentPresetIndex(index);
        loadPresetAsPending(preset, resolvedGuildId, {
            isGuildProfile: resolvedSection === "server"
        });
        forceUpdate();
    };

    const handleLoadPreset = (index: number) => {
        if (!canUseGuild) return;
        applyPreset(index);
    };

    const selectRandomPreset = (sectionType: PresetSection) => {
        const availablePresets = presets;
        if (!availablePresets.length) return null;
        const randomIndex = Math.floor(Math.random() * availablePresets.length);
        return { preset: availablePresets[randomIndex], index: randomIndex, section: sectionType };
    };

    const handleRandomPreset = () => {
        if (!canUseGuild) return;
        const selection = selectRandomPreset(resolvedSection);
        if (!selection) return;
        let nextIndex = selection.index;
        if (presets.length > 1 && nextIndex === lastRandomIndexRef.current) {
            let attempts = 0;
            while (attempts < 5 && nextIndex === lastRandomIndexRef.current) {
                nextIndex = Math.floor(Math.random() * presets.length);
                attempts++;
            }
        }
        lastRandomIndexRef.current = nextIndex;
        applyPreset(nextIndex);
    };

    const showImportPrompt = (existingCount: number): Promise<ImportDecision> => {
        return new Promise(resolve => {
            openModal(props => (
                <ImportProfilesModal
                    {...props}
                    title="Import Profiles"
                    message={`You have ${existingCount} existing profiles in this section. Do you want to override them or merge with imported profiles?`}
                    onOverride={() => resolve("override")}
                    onMerge={() => resolve("merge")}
                    onCancel={() => resolve("cancel")}
                />
            ));
        });
    };

    const { avatarSize } = settings.store;
    const hasPresets = presets.length > 0;
    const shouldShowPagination = filteredPresets.length > PRESETS_PER_PAGE;

    return (
        <div className={classes(cl("section"), isServerSection ? cl("section-server") : "")} >
            <Heading tag="h3" className={cl("heading")}>
                Saved Profiles
            </Heading>

            <div className={cl("text")}>
                <TextInput
                    placeholder={searchMode ? "Search profiles..." : "Profile Name"}
                    value={presetName}
                    onChange={setPresetName}
                    className={cl("text-input")}
                />
            </div>

            <div className={cl("search")}>
                {(!searchMode || !hasPresets) && (
                    <Button
                        size="small"
                        disabled={isSaving || !presetName.trim() || !canUseGuild}
                        onClick={handleSavePreset}
                        className={cl("search-button")}
                    >
                        {isSaving ? "Saving..." : "Save Profile"}
                    </Button>
                )}
                {hasPresets && (
                    <Button
                        size="small"
                        variant={searchMode ? "primary" : "secondary"}
                        onClick={() => {
                            setSearchMode(!searchMode);
                            handlePageChange(1);
                        }}
                    >
                        {searchMode ? "Cancel Search" : "Search"}
                    </Button>
                )}
                <Button
                    size="small"
                    variant="secondary"
                    onClick={handleRandomPreset}
                    disabled={!presets.length || !canUseGuild}
                >
                    Random
                </Button>
                <Button
                    size="small"
                    variant="secondary"
                    onClick={() => importPresets(forceUpdate, showImportPrompt, resolvedSection, resolvedGuildId)}
                    disabled={!canUseGuild}
                >
                    Import
                </Button>
                <Button
                    size="small"
                    variant="secondary"
                    onClick={() => exportPresets(resolvedSection)}
                >
                    Export All
                </Button>
            </div>

            {hasPresets && (
                <>
                    <PresetList
                        presets={currentPresets}
                        allPresets={presets}
                        avatarSize={avatarSize}
                        selectedPreset={selectedPreset}
                        onLoad={handleLoadPreset}
                        onUpdate={() => {
                            const newTotal = Math.max(1, Math.ceil(presets.length / PRESETS_PER_PAGE));
                            if (currentPage > newTotal) {
                                setCurrentPage(newTotal);
                                setPageInput(String(newTotal));
                            }
                            forceUpdate();
                        }}
                        guildId={resolvedGuildId}
                        section={resolvedSection}
                        currentPage={currentPage}
                        onPageChange={handlePageChange}
                    />

                    {shouldShowPagination && (
                        <div className={cl("pagination")}>
                            <Button
                                size="small"
                                variant="secondary"
                                disabled={effectivePage === 1}
                                onClick={() => handlePageChange(effectivePage - 1)}
                            >
                                ←
                            </Button>
                            <div className={cl("page")}>
                                <input
                                    type="text"
                                    value={pageInput}
                                    onChange={e => {
                                        const { value } = e.target;
                                        setPageInput(value);
                                        const num = parseInt(value);
                                        if (!isNaN(num) && num >= 1 && num <= totalPages) {
                                            setCurrentPage(num);
                                        }
                                    }}
                                    className={cl("page-input")}
                                />
                                <span className={cl("page-of")}>
                                    / {totalPages}
                                </span>
                            </div>
                            <Button
                                size="small"
                                variant="secondary"
                                disabled={effectivePage === totalPages}
                                onClick={() => handlePageChange(effectivePage + 1)}
                            >
                                →
                            </Button>
                        </div>
                    )}

                    <hr className={cl("block")} />
                </>
            )}
            <hr className={cl("block")} />
            {resolvedSection === "server" && (
                <hr className={cl("block")} />
            )}
        </div>
    );
}
