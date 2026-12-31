/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelStore, GuildStore, UserStore } from "@webpack/common";

import { EditKind, emptyEntityOverride, emptyOverride, EntityOverride, findRole, getEntityOverride, getImageKey, getUserOverride, hasFlag, OverrideFlags, saveEntityOverride, saveUserOverride, settings, tagOptions, UserOverride } from "./data";
import { getImageKeys, getLocalImage, getSavedImage, imageKinds, saveImageChanges } from "./images";

export interface Change {
    label: string;
    value: string;
    image?: string;
}

const fieldLabels = {
    name: "Name",
    iconUrl: "Icon",
    color: "Colour",
    secondaryColor: "Second Colour",
    topic: "Topic",
    note: "Note",
    username: "Display Name",
    usernameColor: "Username Colour",
    avatarUrl: "Avatar",
    bannerUrl: "Banner",
    bannerColor: "Banner Colour",
    pronouns: "Pronouns",
    bio: "Bio",
    serverTag: "Server Tag",
    serverTagBadgeUrl: "Server Tag Badge",
    decoration: "Avatar Decoration",
    profileEffect: "Profile Effect",
    nameplate: "Nameplate",
    profileFrame: "Profile Frame",
    tag: "Message Tag",
} as const;

const flagLabels = [
    [OverrideFlags.PreferServerNicks, "Prefer server nicknames"],
    [OverrideFlags.DisableNicks, "Hide server nicknames"],
    [OverrideFlags.KeepServerAvatar, "Prefer server avatars"],
    [OverrideFlags.DisableServerAvatars, "Hide server avatars"],
    [OverrideFlags.KeepServerBanner, "Prefer server banners"],
    [OverrideFlags.DisableServerBanners, "Hide server banners"],
    [OverrideFlags.OverrideRoleColor, "Override role colours"],
    [OverrideFlags.UseDefaultAvatar, "Use default avatar"],
] as const;

export function getOriginalName(kind: EditKind, id: string) {
    let name: string | undefined;
    if (kind === "guild") {
        name = GuildStore.database.get(id)?.name;
    } else if (kind === "user") {
        const user = UserStore.getUser(id);
        name = user?.globalName || user?.username;
    } else if (kind === "role") {
        name = findRole(id)?.name;
    } else {
        const channel = ChannelStore.getChannel(id);
        name = channel?.name || channel?.recipients?.map(userId => {
            const user = UserStore.getUser(userId);
            return user?.globalName || user?.username;
        }).filter(Boolean).join(", ");
    }
    return name || settings.plain.names?.[id] || `Unknown (${id})`;
}

export function getServerName(kind: EditKind, id: string) {
    const guildId = kind === "role" ? findRole(id)?.guildId : kind === "channel" && ChannelStore.getChannel(id)?.guild_id;
    return guildId && GuildStore.database.get(guildId)?.name;
}

export function getChanges(kind: EditKind, id: string) {
    const changes: Change[] = [];
    const override: Partial<UserOverride & EntityOverride> = kind === "user" ? getUserOverride(id) : getEntityOverride(kind, id);

    for (const key of Object.keys(fieldLabels) as (keyof typeof fieldLabels)[]) {
        const field = override[key];
        if (!field) {
            continue;
        }

        const value = typeof field === "string" ? field : field.name ?? field.label ?? field.skuId;
        changes.push({
            label: fieldLabels[key],
            value: key === "tag"
                ? tagOptions.find(option => option.value === value)?.label ?? value
                : /color$/i.test(key) ? `#${value.toUpperCase()}` : value,
            image: key.endsWith("Url") ? value : undefined
        });
    }

    for (const [flag, label] of flagLabels) {
        if (hasFlag(override.flags, flag)) {
            changes.push({ label, value: "On" });
        }
    }

    const imageKey = getImageKey(kind, id);
    for (const image of imageKinds) {
        const blob = getSavedImage(imageKey, image);
        if (blob) {
            changes.push({
                label: image === "banner" ? "Banner" : kind === "user" ? "Avatar" : "Icon",
                value: `Uploaded ${blob.type.replace("image/", "").toUpperCase()} (${Math.ceil(blob.size / 1024)} KB)`,
                image: getLocalImage(imageKey, image)
            });
        }
    }

    return changes;
}

export function getEditedIds(kind: EditKind) {
    const { users = {}, guilds = {}, channels = {}, roles = {} } = settings.plain;
    const ids = new Set(Object.keys({ user: users, guild: guilds, channel: channels, role: roles }[kind]));
    for (const key of getImageKeys()) {
        const [imageId, prefix] = key.split(":").reverse();
        const imageKind = prefix ?? (imageId in guilds || GuildStore.database.get(imageId) ? "guild" : "user");
        if (imageKind === kind) {
            ids.add(imageId);
        }
    }
    return [...ids];
}

export function logEdit(kind: EditKind, id: string, before: Change[]) {
    const after = getChanges(kind, id);
    const changes = [...new Set([...before, ...after].map(change => change.label))]
        .map(label => ({
            label,
            from: before.find(change => change.label === label)?.value,
            to: after.find(change => change.label === label)?.value
        }))
        .filter(change => change.from !== change.to);
    if (!changes.length) {
        return;
    }

    const name = getOriginalName(kind, id);
    const names = settings.store.names ??= {};
    if (after.length) {
        names[id] = name;
    } else {
        delete names[id];
    }
    settings.store.log = [{ kind, id, name, time: Date.now(), changes }, ...settings.plain.log ?? []].slice(0, 100);
}

export async function resetEdits(kind: EditKind, id: string) {
    const before = getChanges(kind, id);
    await saveImageChanges(new Map([[getImageKey(kind, id), { avatar: null, banner: null }]]));
    if (kind === "user") {
        saveUserOverride(id, { ...emptyOverride });
    } else {
        saveEntityOverride(kind, id, emptyEntityOverride);
    }
    logEdit(kind, id, before);
}
