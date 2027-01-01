/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { definePluginSettings } from "@api/Settings";
import { Heading } from "@components/Heading";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { Channel, SoundboardSound } from "@vencord/discord-types";
import { findByCodeLazy, findComponentByCodeLazy } from "@webpack";
import { Constants, GuildStore, Menu, PermissionsBits, PermissionStore, SoundboardStore, useEffect, useStateFromStores } from "@webpack/common";

const fetchSounds: () => Promise<unknown> = findByCodeLazy('"SOUNDBOARD_FETCH_DEFAULT_SOUNDS"');
const ManaComboSelect = findComponentByCodeLazy("showChevronButton:!0");

function SoundPicker() {
    const { sounds } = settings.use(["sounds"]);
    const isLoaded = useStateFromStores([SoundboardStore], () => SoundboardStore.hasFetchedAllSounds());
    const options = Array.from(SoundboardStore.getSounds().values()).flat().map(s => ({
        id: s.soundId,
        value: s.soundId,
        label: `${s.name} (${GuildStore.getGuild(s.guildId)?.name ?? "Discord"})`
    }));

    useEffect(() => { fetchSounds(); }, []);

    return (
        <section>
            <Heading>Entrance Sounds</Heading>
            <ManaComboSelect
                options={options}
                value={sounds.map(s => s.soundId)}
                placeholder="Select sounds"
                maxOptionsVisible={6}
                closeOnSelect={false}
                disabled={!isLoaded}
                selectionMode="multiple"
                wrapTags
                onSelectionChange={(ids: string[]) => {
                    settings.store.sounds = ids
                        .map(id => SoundboardStore.getSoundById(id))
                        .filter(Boolean)
                        .map(({ soundId, guildId }) => ({ soundId, guildId }));
                }}
            />
        </section>
    );
}

const settings = definePluginSettings({
    sounds: {
        type: OptionType.COMPONENT,
        component: SoundPicker,
        default: [] as Pick<SoundboardSound, "soundId" | "guildId">[]
    }
});

const SoundButtonContext: NavContextMenuPatchCallback = (children, { sound: { soundId, guildId } }: { sound: SoundboardSound; }) => {
    const { sounds } = settings.use(["sounds"]);
    const isPicked = sounds.some(s => s.soundId === soundId);

    children.splice(2, 0,
        <Menu.MenuGroup>
            <Menu.MenuCheckboxItem
                id="vc-random-entrance-sound"
                label="Random Entrance Sound"
                checked={isPicked}
                action={() => {
                    settings.store.sounds = isPicked
                        ? sounds.filter(s => s.soundId !== soundId)
                        : [...sounds, { soundId, guildId }];
                }}
            />
        </Menu.MenuGroup>
    );
};

export default definePlugin({
    name: "RandomEntranceSounds",
    description: "Plays a random entrance sound from the ones you picked when you join a voice channel. Requires Nitro.",
    tags: ["Fun", "Voice"],
    authors: [Devs.thororen],
    settings,
    contextMenus: {
        "sound-button-context": SoundButtonContext
    },
    patches: [
        {
            find: ".CUSTOM_CALL_SOUNDS(",
            group: true,
            replacement: [
                {
                    match: /(?<=(\i)=\(0,\i\.\i\)\(\),\i=)(?=\(0,\i\.\i\)\(\i\);if\(null==\1\|\|)/,
                    replace: "await $self.pickSound($1)??"
                },
                {
                    match: /(?<=\.CUSTOM_CALL_SOUNDS\(\i\),body:\i,)/,
                    replace: "...$self.getRequest(arguments[0],arguments[1]),"
                }
            ]
        }
    ],

    async pickSound(channel?: Channel) {
        if (!channel || !settings.store.sounds.length || !PermissionStore.can(PermissionsBits.USE_SOUNDBOARD, channel)) return;

        await fetchSounds();
        const canUseExternal = PermissionStore.can(PermissionsBits.USE_EXTERNAL_SOUNDS, channel);
        const usable = settings.store.sounds.filter(({ soundId, guildId }) =>
            (canUseExternal || guildId === "0" || guildId === channel.guild_id)
            && SoundboardStore.getSoundById(soundId)?.available
        );

        return usable[Math.floor(Math.random() * usable.length)];
    },

    getRequest(channelId: string, { soundId, guildId, emojiId, emojiName }: SoundboardSound) {
        if (!settings.store.sounds.some(s => s.soundId === soundId)) return;

        return {
            url: Constants.Endpoints.SEND_SOUNDBOARD_SOUND(channelId),
            body: {
                sound_id: soundId,
                emoji_id: emojiId,
                emoji_name: emojiName,
                source_guild_id: guildId === "0" ? undefined : guildId
            }
        };
    }
});
