/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { AudioProcessor, PreprocessAudioData } from "@api/AudioPlayer";
import { get as getFromDataStore } from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Devs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import definePlugin, { OptionType, StartAt } from "@utils/types";
import { MessageJSON } from "@vencord/discord-types";
import { findLazy, mapMangledModuleLazy } from "@webpack";
import { ChannelStore, GuildMemberStore, IncomingCallStore, React, RelationshipStore, showToast, SoundpackStore, TabBar, TextInput, UserGuildSettingsStore, UserStore } from "@webpack/common";

import { getAllAudio, getAudioDataURI } from "./audioStore";
import { SoundOverrideComponent } from "./SoundOverrideComponent";
import { makeEmptyOverride, messageSoundTypes, SoundOverride, soundTypes } from "./types";
import { UserRingtones } from "./UserRingtones";

const Soundpacks: Record<string, string> = findLazy(m => m.WINTER_HOLIDAY === "winter_holiday");
const { getSoundpackMap } = mapMangledModuleLazy('message1:"bit_message1"', {
    getSoundpackMap: m => typeof m === "function"
});

const cl = classNameFactory("vc-custom-sounds-");

const allSoundTypes = [...soundTypes, ...messageSoundTypes];

const AUDIO_STORE_KEY = "ScattrdCustomSounds";

const dataUriCache = new Map<string, string>();

function getOverride(id: string): SoundOverride {
    const stored = settings.store[id];
    if (!stored) return makeEmptyOverride();

    if (typeof stored === "object") return stored;

    try {
        return JSON.parse(stored);
    } catch {
        return makeEmptyOverride();
    }
}

function setOverride(id: string, override: SoundOverride) {
    settings.store[id] = JSON.stringify(override);
}

export const getCustomSoundURL: AudioProcessor = (data: PreprocessAudioData) => {
    let userId: string | undefined;
    if (data.audio.startsWith("call_ringing:")) [data.audio, userId] = data.audio.split(":");

    const messageSoundId = messageSoundTypes.find(type => type.id === data.audio)?.id;
    if (messageSoundId) data.audio = getSoundpackMap(SoundpackStore.getSoundpack()).message1 ?? "message1";

    if (settings.store.soundpack) {
        const current: Record<string, string> = getSoundpackMap(SoundpackStore.getSoundpack());
        const name = Object.keys(current).find(key => current[key] === data.audio) ?? data.audio;
        data.audio = getSoundpackMap(settings.store.soundpack)[name] ?? name;
    }

    const soundId = soundTypes.find(sound => sound.seasonal?.includes(data.audio))?.id || data.audio;
    if (soundId === "call_ringing") userId ??= IncomingCallStore.getIncomingCalls()[0]?.senderId;

    const userOverride = userId && RelationshipStore.isFriend(userId) ? settings.store.userRingtones[userId] : undefined;
    const override = userOverride?.enabled ? userOverride : getOverride(messageSoundId ?? soundId);

    if (!override?.enabled) {
        return;
    }

    if (override.selectedSound === "custom" && override.selectedFileId) {
        const dataUri = dataUriCache.get(override.selectedFileId);
        if (dataUri) {
            data.audio = dataUri;
            data.volume = override.volume;
            return;
        } else {
            return;
        }
    }

    if (override.selectedSound !== "default" && override.selectedSound !== "custom") {
        data.audio = override.selectedSound;
    }

    data.volume = override.volume;
    return;
};

export async function ensureDataURICached(fileId: string): Promise<string | null> {
    if (dataUriCache.has(fileId)) {
        return dataUriCache.get(fileId)!;
    }

    try {
        const dataUri = await getAudioDataURI(fileId);
        if (dataUri) {
            dataUriCache.set(fileId, dataUri);
            console.log(`[CustomSounds] Cached data URI for file ${fileId}`);
            return dataUri;
        }
    } catch (error) {
        console.error(`[CustomSounds] Error generating data URI for ${fileId}:`, error);
    }

    return null;
}

export async function refreshDataURI(id: string): Promise<void> {
    const override = getOverride(id);
    if (!override?.selectedFileId) {
        console.log(`[CustomSounds] refreshDataURI called for ${id} but no selectedFileId`);
        return;
    }

    console.log(`[CustomSounds] Refreshing data URI for ${id} with file ID ${override.selectedFileId}`);

    const dataUri = await ensureDataURICached(override.selectedFileId);
    if (dataUri) {
        console.log(`[CustomSounds] Successfully cached data URI for ${id} (length: ${dataUri.length})`);
    } else {
        console.error(`[CustomSounds] Failed to cache data URI for ${id}`);
    }
}

async function preloadDataURIs() {
    console.log("[CustomSounds] Preloading data URIs into memory cache...");

    for (const soundType of allSoundTypes) {
        const override = getOverride(soundType.id);
        if (override?.enabled && override.selectedSound === "custom" && override.selectedFileId) {
            try {
                await ensureDataURICached(override.selectedFileId);
                console.log(`[CustomSounds] Preloaded data URI for ${soundType.id}`);
            } catch (error) {
                console.error(`[CustomSounds] Failed to preload data URI for ${soundType.id}:`, error);
            }
        }
    }

    for (const { enabled, selectedSound, selectedFileId } of Object.values(settings.store.userRingtones)) {
        if (enabled && selectedSound === "custom" && selectedFileId) await ensureDataURICached(selectedFileId);
    }

    console.log(`[CustomSounds] Memory cache contains ${dataUriCache.size} data URIs`);
}

export async function debugCustomSounds() {
    console.log("[CustomSounds] === DEBUG INFO ===");

    const rawDataStore = await getFromDataStore(AUDIO_STORE_KEY);
    console.log("[CustomSounds] Raw DataStore content:", rawDataStore);

    const allFiles = await getAllAudio();
    console.log(`[CustomSounds] Stored files: ${Object.keys(allFiles).length}`);

    let totalBufferSize = 0;
    let totalDataUriSize = 0;

    for (const [id, file] of Object.entries(allFiles)) {
        const bufferSize = file.buffer?.byteLength || 0;
        const dataUriSize = file.dataUri?.length || 0;
        totalBufferSize += bufferSize;
        totalDataUriSize += dataUriSize;

        console.log(`[CustomSounds] File ${id}:`, {
            name: file.name,
            type: file.type,
            bufferSize: `${(bufferSize / 1024).toFixed(1)}KB`,
            hasValidBuffer: file.buffer instanceof ArrayBuffer,
            hasDataUri: !!file.dataUri,
            dataUriSize: `${(dataUriSize / 1024).toFixed(1)}KB`
        });
    }

    console.log(`[CustomSounds] Total storage - Buffers: ${(totalBufferSize / 1024).toFixed(1)}KB, DataURIs: ${(totalDataUriSize / 1024).toFixed(1)}KB`);

    console.log(`[CustomSounds] Memory cache contains ${dataUriCache.size} data URIs`);

    console.log("[CustomSounds] Settings store structure:", Object.keys(settings.store));

    console.log("[CustomSounds] Sound override status:");
    let enabledCount = 0;
    let totalSettingsSize = 0;

    for (const soundId of Object.keys(settings.store)) {
        if (soundId === "overrides" || soundId === "soundpack" || soundId === "userRingtones") continue;

        const override = getOverride(soundId);
        const settingsSize = JSON.stringify(override).length;
        totalSettingsSize += settingsSize;

        console.log(`[CustomSounds] ${soundId}:`, {
            enabled: override.enabled,
            selectedSound: override.selectedSound,
            selectedFileId: override.selectedFileId,
            volume: override.volume,
            settingsSize: `${settingsSize}B`
        });

        if (override.enabled) enabledCount++;
    }

    console.log(`[CustomSounds] Total enabled overrides: ${enabledCount}`);
    console.log(`[CustomSounds] Estimated settings size: ${(totalSettingsSize / 1024).toFixed(1)}KB`);
    console.log("[CustomSounds] === END DEBUG ===");
}

const soundSettings = Object.fromEntries(
    allSoundTypes.map(type => [
        type.id,
        {
            type: OptionType.STRING,
            description: `Override for ${type.name}`,
            default: JSON.stringify(makeEmptyOverride()),
            hidden: true
        }
    ])
);

export const settings = definePluginSettings({
    ...soundSettings,
    userRingtones: {
        type: OptionType.CUSTOM,
        description: "Ringtones for specific users",
        default: {} as Record<string, SoundOverride>,
        hidden: true
    },
    soundpack: {
        type: OptionType.SELECT,
        description: "Soundpack to use instead of the one set in Discord.",
        get options() {
            return [
                { label: "Discord Default", value: "", default: true },
                ...Object.entries(Soundpacks).map(([key, value]) => ({
                    label: key.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
                    value
                }))
            ];
        }
    },
    overrides: {
        type: OptionType.COMPONENT,
        description: "",
        component: () => {
            const [resetTrigger, setResetTrigger] = React.useState(0);
            const [searchQuery, setSearchQuery] = React.useState("");
            const [tab, setTab] = React.useState("global");
            const fileInputRef = React.useRef<HTMLInputElement>(null);

            React.useEffect(() => {
                allSoundTypes.forEach(type => {
                    if (!settings.store[type.id]) {
                        setOverride(type.id, makeEmptyOverride());
                    }
                });
            }, []);

            const resetOverrides = () => {
                allSoundTypes.forEach(type => {
                    setOverride(type.id, makeEmptyOverride());
                });
                settings.store.userRingtones = {};
                dataUriCache.clear();
                setResetTrigger(prev => prev + 1);
                showToast({ text: "All overrides reset successfully!" });
            };

            const triggerFileUpload = () => {
                fileInputRef.current?.click();
            };

            const handleSettingsUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
                const file = event.target.files?.[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = async (e: ProgressEvent<FileReader>) => {
                        try {
                            resetOverrides();
                            const imported = JSON.parse(e.target?.result as string);

                            if (imported.overrides && Array.isArray(imported.overrides)) {
                                imported.overrides.forEach((setting: any) => {
                                    if (setting.id) {
                                        const override: SoundOverride = {
                                            enabled: setting.enabled ?? false,
                                            selectedSound: setting.selectedSound ?? "default",
                                            selectedFileId: setting.selectedFileId ?? undefined,
                                            volume: setting.volume ?? 100,
                                            useFile: false
                                        };
                                        setOverride(setting.id, override);
                                    }
                                });
                            }

                            settings.store.userRingtones = imported.userRingtones ?? {};
                            await preloadDataURIs();

                            setResetTrigger(prev => prev + 1);
                            showToast({ text: "Settings imported successfully!" });
                        } catch (error) {
                            console.error("Error importing settings:", error);
                            showToast({ text: "Error importing settings. Check console for details." });
                        }
                    };

                    reader.readAsText(file);
                    event.target.value = "";
                }
            };

            const downloadSettings = async () => {
                const overrides = allSoundTypes.map(type => {
                    const override = getOverride(type.id);
                    return {
                        id: type.id,
                        enabled: override.enabled,
                        selectedSound: override.selectedSound,
                        selectedFileId: override.selectedFileId ?? undefined,
                        volume: override.volume
                    };
                }).filter(o => o.enabled || o.selectedSound !== "default");

                const exportPayload = {
                    overrides,
                    userRingtones: settings.plain.userRingtones,
                    __note: "Audio files are not included in exports and will need to be re-uploaded after import"
                };

                const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "customSounds-settings.json";
                a.click();
                URL.revokeObjectURL(url);

                showToast({ text: `Exported ${overrides.length} settings (audio files not included)` });
            };

            const filteredSoundTypes = (tab === "messages" ? messageSoundTypes : soundTypes).filter(type =>
                type.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                type.id.toLowerCase().includes(searchQuery.toLowerCase())
            );

            return (
                <div>
                    <div className="vc-custom-sounds-buttons">
                        <Button variant="primary" onClick={triggerFileUpload}>Import</Button>
                        <Button variant="secondary" onClick={downloadSettings}>Export</Button>
                        <Button variant="dangerPrimary" onClick={resetOverrides}>Reset All</Button>
                        <Button variant="overlayPrimary" onClick={debugCustomSounds}>Debug</Button>
                        <input
                            className={cl("file-input")}
                            ref={fileInputRef}
                            type="file"
                            accept=".json"
                            onChange={handleSettingsUpload}
                        />
                    </div>

                    <TabBar
                        type="top"
                        look="brand"
                        className={cl("tabs")}
                        selectedItem={tab}
                        onItemSelect={(id: string) => {
                            setTab(id);
                            setSearchQuery("");
                        }}
                    >
                        <TabBar.Item id="global" className={cl("tab")}>Global</TabBar.Item>
                        <TabBar.Item id="messages" className={cl("tab")}>Messages</TabBar.Item>
                        <TabBar.Item id="friends" className={cl("tab")}>Friends</TabBar.Item>
                    </TabBar>

                    <div className={cl("search")}>
                        <TextInput
                            value={searchQuery}
                            onChange={e => setSearchQuery(e)}
                            placeholder={tab === "friends" ? "Search friends" : "Search by name or ID"}
                        />
                    </div>

                    {tab === "friends" && <UserRingtones key={resetTrigger} query={searchQuery} />}

                    <div className={cl("sounds-list")}>
                        {tab !== "friends" && filteredSoundTypes.map(type => {
                            const currentOverride = getOverride(type.id);

                            return (
                                <SoundOverrideComponent
                                    key={`${type.id}-${resetTrigger}`}
                                    type={type}
                                    override={currentOverride}
                                    onChange={async () => {

                                        setOverride(type.id, currentOverride);

                                        if (currentOverride.enabled && currentOverride.selectedSound === "custom" && currentOverride.selectedFileId) {
                                            try {
                                                await ensureDataURICached(currentOverride.selectedFileId);
                                            } catch (error) {
                                                console.error(`[CustomSounds] Failed to cache data URI for ${type.id}:`, error);
                                                showToast({ text: "Error loading custom sound file" });
                                            }
                                        }

                                        console.log(`[CustomSounds] Settings saved for ${type.id}:`, currentOverride);
                                    }}
                                />
                            );
                        })}
                    </div>
                </div>
            );
        }
    }
});

export function isOverriden(id: string): boolean {
    return !!getOverride(id)?.enabled;
}

export function findOverride(id: string): SoundOverride | null {
    const override = getOverride(id);
    return override?.enabled ? override : null;
}

export default definePlugin({
    name: "CustomSounds",
    description: "Customize Discord's sounds.",
    dependencies: ["AudioPlayerAPI"],
    tags: ["Customisation", "Notifications", "Voice"],
    authors: [Devs.ScattrdBlade, Devs.TheKodeToad],
    settings,
    patches: [
        {
            find: 'isSoundDisabled("call_ringing")',
            replacement: {
                match: /(?<=!\i\.current\?\()(\i)\.loop\(\)/,
                replace: "$1.processAudio?.(),$&"
            }
        },
        {
            find: 'notif_type:"MESSAGE_CREATE"',
            replacement: [
                {
                    match: /(?<=playNotificationSound\()\i(?=,)/g,
                    replace: "$self.getMessageSound(arguments[0].message)"
                },
                {
                    match: /(?<=\?)\i(?=(?::\i\?\i)?:void 0,volume:)/g,
                    replace: "$self.getMessageSound(arguments[0].message)"
                }
            ]
        }
    ],
    startAt: StartAt.Init,
    audioProcessor: getCustomSoundURL,

    getMessageSound(message: MessageJSON) {
        const channel = ChannelStore.getChannel(message.channel_id);
        const { id } = UserStore.getCurrentUser();
        const pinged = message.mentions.some(user => user.id === id);
        const roles = GuildMemberStore.getMember(channel.guild_id, id)?.roles;

        const matches = {
            "message1:dm": channel.isDM(),
            "message1:reply": pinged && message.referenced_message?.author.id === id,
            "message1:mention": pinged,
            "message1:role": !UserGuildSettingsStore.isSuppressRolesEnabled(channel.guild_id) && message.mention_roles.some(role => roles?.includes(role)),
            "message1:everyone": !UserGuildSettingsStore.isSuppressEveryoneEnabled(channel.guild_id) && message.mention_everyone,
            "message1:group_dm": channel.isGroupDM(),
            "message1:server": !channel.isPrivate()
        };

        return Object.keys(matches).find(key => matches[key] && getOverride(key).enabled) ?? "message1";
    },

    flux: {
        RELATIONSHIP_REMOVE({ relationship }) {
            delete settings.store.userRingtones[relationship.id];
        }
    },

    async start() {
        console.log("[CustomSounds] Plugin starting...");

        try {
            await preloadDataURIs();
            console.log("[CustomSounds] Startup complete");
        } catch (error) {
            console.error("[CustomSounds] Startup failed:", error);
        }
    },

    stop() {
        console.log("[CustomSounds] Plugin stopped");
    }
});
