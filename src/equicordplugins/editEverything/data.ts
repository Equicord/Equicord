/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isPluginEnabled } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import { Logger } from "@utils/Logger";
import { Guild } from "@vencord/discord-types";
import { GuildProfileStore, GuildStore, IconUtils } from "@webpack/common";

export const logger = new Logger("EditEverything");

export const enum OverrideFlags {
    None = 0,
    PreferServerNicks = 1 << 0,
    DisableNicks = 1 << 1,
    KeepServerAvatar = 1 << 2,
    DisableServerAvatars = 1 << 3,
    KeepServerBanner = 1 << 4,
    DisableServerBanners = 1 << 5,
    OverrideRoleColor = 1 << 6,
    UseDefaultAvatar = 1 << 7,
}

export type UserTag = "" | "BOT" | "OFFICIAL" | "SERVER" | "ORIGINAL_POSTER" | "NONE";

export interface CosmeticOverride {
    skuId: string;
    name?: string;
    asset?: string;
    label?: string;
    palette?: string;
}

export interface UserOverride {
    username: string;
    usernameColor: string;
    avatarUrl: string;
    bannerUrl: string;
    bannerColor: string;
    pronouns: string;
    decoration: string | CosmeticOverride;
    profileEffect: string | CosmeticOverride;
    nameplate: string | CosmeticOverride;
    profileFrame: string | CosmeticOverride;
    tag: UserTag;
    flags: OverrideFlags;
}

export const emptyOverride: UserOverride = Object.freeze({
    username: "",
    usernameColor: "",
    avatarUrl: "",
    bannerUrl: "",
    bannerColor: "",
    pronouns: "",
    decoration: "",
    profileEffect: "",
    nameplate: "",
    profileFrame: "",
    tag: "",
    flags: OverrideFlags.None,
});

export interface GuildOverride {
    name: string;
    iconUrl: string;
}

export const emptyGuildOverride: GuildOverride = Object.freeze({ name: "", iconUrl: "" });

export const originalGuild = Symbol("EditEverything.originalGuild");

type GuildIdentity = Pick<Guild, "id" | "name" | "icon">;
export type EditableGuild = GuildIdentity & { [originalGuild]?: GuildIdentity; };

export const settings = definePluginSettings({})
    .withPrivateSettings<{
        users?: Record<string, Partial<UserOverride>>;
        guilds?: Record<string, GuildOverride>;
    }>();

export function getUserOverride(userId?: string) {
    return userId ? settings.plain.users?.[userId] ?? emptyOverride : emptyOverride;
}

export function useUserOverride(userId?: string) {
    try {
        settings.use(["users"]);
        return getUserOverride(userId);
    } catch (error) {
        logger.error("Could not read user override", error);
        return emptyOverride;
    }
}

export function saveUserOverride(userId: string, override: UserOverride) {
    const users = settings.store.users ??= {};
    if (Object.values(override).some(Boolean)) {
        users[userId] = override;
    } else {
        delete users[userId];
    }
}

export function getGuildOverride(guildId: string) {
    return settings.plain.guilds?.[guildId] ?? emptyGuildOverride;
}

export function getOriginalGuild<T extends EditableGuild | null | undefined>(guild: T): T {
    const original = guild?.[originalGuild];
    if (!original) {
        return guild;
    }

    const { [originalGuild]: _, ...rest } = guild;
    return Object.assign(rest, { name: original.name, icon: original.icon }) as T;
}

export function refreshGuild(guildId: string) {
    const guild = GuildStore?.database.get(guildId);
    if (guild) {
        // Setting the record again clears the store's memoized guild lists.
        GuildStore.database.set(guildId, guild);
        GuildStore.emitChange();
        GuildProfileStore?.emitChange();
    }
}

export function saveGuildOverride(guildId: string, override: GuildOverride) {
    const guilds = settings.store.guilds ??= {};
    if (override.name || override.iconUrl) {
        guilds[guildId] = override;
    } else {
        delete guilds[guildId];
    }
    refreshGuild(guildId);
}

export const hasFlag = (field: OverrideFlags | undefined, flag: OverrideFlags) => Boolean((field ?? 0) & flag);

export function getNameColor(userId: string | undefined, roleColor?: string | null) {
    if (!isPluginEnabled("EditEverything")) {
        return;
    }

    const { usernameColor, flags } = getUserOverride(userId);
    if (usernameColor && (!roleColor || hasFlag(flags, OverrideFlags.OverrideRoleColor))) {
        return `#${usernameColor}`;
    }
}

export function getName(userId: string | undefined, nickname?: string | null) {
    const { username, flags } = getUserOverride(userId);
    if (hasFlag(flags, OverrideFlags.DisableNicks)) {
        return username || undefined;
    }

    if (hasFlag(flags, OverrideFlags.PreferServerNicks) && nickname) {
        return nickname;
    }
    return username || nickname || undefined;
}

export function getDecorationUrl(decoration: UserOverride["decoration"] | undefined, size: number, canAnimate: boolean) {
    if (!decoration) {
        return;
    }

    try {
        // Older overrides only contain an asset hash and cannot be looked up by SKU.
        if (typeof decoration === "string") {
            const asset = encodeURIComponent(decoration);
            return `https://${window.GLOBAL_ENV.CDN_HOST}/avatar-decoration-presets/${asset}.png?size=${size}&passthrough=${canAnimate}`;
        }

        return IconUtils.getAvatarDecorationURL({
            avatarDecoration: { asset: decoration.asset ?? "", skuId: decoration.skuId, expires_at: null },
            size,
            canAnimate
        });
    } catch (error) {
        logger.error("Could not get decoration URL", error);
        return;
    }
}
