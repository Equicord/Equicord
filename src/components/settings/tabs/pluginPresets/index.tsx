/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import * as DataStore from "@api/DataStore";
import { isPluginEnabled } from "@api/PluginManager";
import { PlainSettings, Settings } from "@api/Settings";
import { Button } from "@components/Button";
import { ConfirmModal } from "@components/ConfirmModal";
import { Heading } from "@components/Heading";
import { TrashIcon, UploadIcon } from "@components/Icons";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
import { SettingsTab, wrapTab } from "@components/settings/tabs/BaseTab";
import { classNameFactory } from "@utils/css";
import { Logger } from "@utils/Logger";
import { chooseFile, saveFile } from "@utils/web";
import { RenderModalProps } from "@vencord/discord-types";
import { ContextMenuApi, Menu, Modal, openModal, showToast, TextInput, useEffect, useState } from "@webpack/common";

import Plugins from "~plugins";

const cl = classNameFactory("vc-plugin-presets-");
const logger = new Logger("PluginPresets");

const PRESETS_KEY = "Vencord_pluginPresets";

interface PluginPreset {
    name: string;
    plugins: Record<string, { enabled: boolean; }>;
}

const builtInPresets: PluginPreset[] = Object.entries({
    Privacy: ["AnonymiseFileNames", "BlurNSFW", "ClearURLs", "SilentTyping", "StreamerModeOn"],
    Voice: ["CallTimer", "DisableCallIdle", "UserVoiceShow", "VoiceChatDoubleClick", "VolumeBooster"],
    Servers: ["ForceOwnerCrown", "MemberCount", "PermissionsViewer", "ServerInfo", "ShowTimeoutDuration", "ViewIcons"]
}).map(([name, plugins]) => ({
    name,
    plugins: Object.fromEntries(plugins.map(p => [p, { enabled: true }]))
}));

const getPresetPlugins = () => Object.keys(Plugins).filter(p => !Plugins[p].required && !Plugins[p].hidden && !p.endsWith("API"));

function openApplyModal({ name, plugins }: PluginPreset, changed: string[]) {
    const enabling = changed.filter(p => plugins[p].enabled);
    const disabling = changed.filter(p => !plugins[p].enabled);

    openModal(props => (
        <ConfirmModal
            {...props}
            variant="primary"
            title={`Apply ${name}`}
            confirmText="Apply and restart"
            onConfirm={async () => {
                for (const p of changed) Settings.plugins[p].enabled = plugins[p].enabled;

                await VencordNative.settings.set(PlainSettings);
                location.reload();
            }}
        >
            <div className={cl("changes")}>
                {enabling.length > 0 && <Paragraph><strong>Enable:</strong> {enabling.join(", ")}</Paragraph>}
                {disabling.length > 0 && <Paragraph><strong>Disable:</strong> {disabling.join(", ")}</Paragraph>}
            </div>
        </ConfirmModal>
    ));
}

function exportPreset({ name, plugins }: PluginPreset) {
    const json = JSON.stringify({ name, settings: { plugins } }, null, 4);

    if (IS_DISCORD_DESKTOP) DiscordNative.fileManager.saveWithDialog(new TextEncoder().encode(json), "plugin-preset.json");
    else saveFile(new File([json], "plugin-preset.json", { type: "application/json" }));
}

function SavePresetModal({ presets, onSave, ...props }: RenderModalProps & { presets: PluginPreset[]; onSave(name: string): void; }) {
    const [nameInput, setNameInput] = useState("");
    const name = nameInput.trim();

    return (
        <Modal
            {...props}
            title="Save preset"
            actions={[
                { text: "Cancel", variant: "secondary", onClick: props.onClose },
                {
                    text: presets.some(p => p.name === name) ? "Overwrite" : "Save",
                    variant: "primary",
                    disabled: !name,
                    onClick: () => {
                        onSave(name);
                        props.onClose();
                    }
                }
            ]}
        >
            <TextInput placeholder="Preset name" value={nameInput} onChange={setNameInput} autoFocus />
        </Modal>
    );
}

function PresetRow({ preset, onDelete }: { preset: PluginPreset; onDelete?(): void; }) {
    const changed = Object.keys(preset.plugins).filter(p => p in Plugins && isPluginEnabled(p) !== preset.plugins[p].enabled);
    const enabled = Object.keys(preset.plugins).filter(p => preset.plugins[p].enabled);

    return (
        <div className={cl("row")}>
            <div className={cl("info")}>
                <Paragraph size="md" weight="semibold" className={cl("name")}>{preset.name}</Paragraph>
                <Paragraph size="sm" className={cl("plugins")}>
                    {onDelete ? `${enabled.length} plugins` : enabled.join(", ")}
                </Paragraph>
            </div>
            <Button size="small" variant="secondary" disabled={!changed.length} onClick={() => openApplyModal(preset, changed)}>
                {changed.length ? "Apply" : "Applied"}
            </Button>
            <Button
                size="iconOnly"
                variant="none"
                aria-label={`Options for ${preset.name}`}
                className={cl("menu")}
                onClick={e => ContextMenuApi.openContextMenu(e, () => (
                    <Menu.Menu navId="vc-plugin-preset-options" onClose={ContextMenuApi.closeContextMenu}>
                        <Menu.MenuItem
                            id="export"
                            label="Export"
                            icon={UploadIcon}
                            leadingAccessory={{ type: "icon", icon: UploadIcon }}
                            action={() => exportPreset(preset)}
                        />
                        {onDelete && <Menu.MenuItem
                            id="delete"
                            label="Delete"
                            icon={TrashIcon}
                            leadingAccessory={{ type: "icon", icon: TrashIcon }}
                            color="danger"
                            action={onDelete}
                        />}
                    </Menu.Menu>
                ))}
            >
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M4 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10-2a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />
                </svg>
            </Button>
        </div>
    );
}

function PluginPresetsTab() {
    const [presets, setPresets] = useState<PluginPreset[]>();

    useEffect(() => {
        DataStore.get<PluginPreset[]>(PRESETS_KEY).then(saved => setPresets(saved ?? []));
    }, []);

    if (!presets) return null;

    const updatePresets = (newPresets: PluginPreset[]) => {
        setPresets(newPresets);
        DataStore.set(PRESETS_KEY, newPresets);
    };

    const saveCurrent = (name: string) => {
        const plugins = Object.fromEntries(getPresetPlugins().map(p => [p, { enabled: isPluginEnabled(p) }]));

        updatePresets([...presets.filter(p => p.name !== name), { name, plugins }]);
    };

    const importPreset = async () => {
        const file = await chooseFile("application/json");
        if (!file) return;

        try {
            const data = JSON.parse(await file.text());
            const plugins = Object.fromEntries(
                getPresetPlugins()
                    .filter(p => typeof data.settings.plugins[p]?.enabled === "boolean")
                    .map(p => [p, { enabled: data.settings.plugins[p].enabled as boolean }])
            );
            if (!Object.keys(plugins).length) throw new Error("No known plugins in file");

            let importedName = typeof data.name === "string" && data.name.trim() || "Imported preset";
            while (presets.some(p => p.name === importedName)) importedName += " (imported)";

            updatePresets([...presets, { name: importedName, plugins }]);
        } catch (err) {
            logger.error("Failed to import preset:", err);
            showToast({ text: "Could not import preset. Choose a preset or a settings backup.", variant: "critical" });
        }
    };

    return (
        <SettingsTab>
            <div className={cl("header")}>
                <Heading tag="h3" className={cl("info")}>Mine</Heading>
                <Button size="small" variant="secondary" onClick={importPreset}>Import</Button>
                <Button
                    size="small"
                    onClick={() => openModal(modalProps => <SavePresetModal {...modalProps} presets={presets} onSave={saveCurrent} />)}
                >
                    Save current
                </Button>
            </div>
            {presets.length
                ? presets.map(preset => (
                    <PresetRow
                        key={preset.name}
                        preset={preset}
                        onDelete={() => updatePresets(presets.filter(p => p !== preset))}
                    />
                ))
                : <Paragraph className={cl("plugins")}>None</Paragraph>
            }

            <Heading tag="h3" className={Margins.top20}>Recommended</Heading>
            {builtInPresets.map(preset => <PresetRow key={preset.name} preset={preset} />)}
        </SettingsTab>
    );
}

export default wrapTab(PluginPresetsTab, "Plugin Presets");
