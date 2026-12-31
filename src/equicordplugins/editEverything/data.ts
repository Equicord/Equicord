/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isPluginEnabled } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import { Logger } from "@utils/Logger";
import { Channel, ClanData, Guild, Role } from "@vencord/discord-types";
import { ChannelType } from "@vencord/discord-types/enums";
import { ChannelStore, GuildMemberStore, GuildProfileStore, GuildRoleStore, GuildStore, IconUtils, RelationshipStore } from "@webpack/common";

import { getLocalImage } from "./images";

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

export const tagOptions = [
    { label: "Default", value: "" },
    { label: "App", value: "BOT" },
    { label: "Official", value: "OFFICIAL" },
    { label: "Server", value: "SERVER" },
    { label: "Original Poster", value: "ORIGINAL_POSTER" },
    { label: "Hide tag", value: "NONE" },
] satisfies { label: string; value: UserTag; }[];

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
    bio: string;
    serverTag: string;
    serverTagBadgeUrl: string;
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
    bio: "",
    serverTag: "",
    serverTagBadgeUrl: "",
    decoration: "",
    profileEffect: "",
    nameplate: "",
    profileFrame: "",
    tag: "",
    flags: OverrideFlags.None,
});

export type EntityKind = "guild" | "channel" | "role";
export type EditKind = EntityKind | "user";

export interface EntityOverride {
    name: string;
    iconUrl: string;
    bannerUrl: string;
    color: string;
    secondaryColor: string;
    topic: string;
    note: string;
}

export interface LogEntry {
    kind: EditKind;
    id: string;
    name: string;
    time: number;
    changes: { label: string; from?: string; to?: string; }[];
}

export const emptyEntityOverride: EntityOverride = Object.freeze({ name: "", iconUrl: "", bannerUrl: "", color: "", secondaryColor: "", topic: "", note: "" });

export const originalGuild = Symbol("EditEverything.originalGuild");

type GuildIdentity = Pick<Guild, "id" | "name" | "icon"> & { banner?: Guild["banner"]; };
export type EditableGuild = GuildIdentity & { [originalGuild]?: GuildIdentity; };

export const settings = definePluginSettings({})
    .withPrivateSettings<{
        users?: Record<string, Partial<UserOverride>>;
        guilds?: Record<string, Partial<EntityOverride>>;
        channels?: Record<string, Partial<EntityOverride>>;
        roles?: Record<string, Partial<EntityOverride>>;
        names?: Record<string, string>;
        log?: LogEntry[];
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

export function getEntityOverride(kind: EntityKind, id: string): Partial<EntityOverride> {
    return settings.plain[`${kind}s`]?.[id] ?? emptyEntityOverride;
}

export const getImageKey = (kind: EditKind, id: string) => kind === "channel" || kind === "role" ? `${kind}:${id}` : id;

export let useOriginals = false;

export function withOriginals<T>(callback: () => T) {
    useOriginals = true;
    try {
        return callback();
    } finally {
        useOriginals = false;
    }
}

const dashedChannelTypes = [ChannelType.GUILD_TEXT, ChannelType.GUILD_ANNOUNCEMENT, ChannelType.GUILD_FORUM, ChannelType.GUILD_MEDIA];

export const formatChannelName = (channel: Channel, name: string) =>
    dashedChannelTypes.includes(channel.type) ? name.toLowerCase().replace(/\s+/g, "-") : name;

export function getChannelName(channel: Channel) {
    const { name } = getEntityOverride("channel", channel.id);
    return name && !useOriginals ? formatChannelName(channel, name) : channel.name;
}

export const topicHeaders = new Set<React.Component>();

export function getServerTag(userId: string | undefined, original?: ClanData | null) {
    const { serverTag, serverTagBadgeUrl } = getUserOverride(userId);
    if (!serverTag && !(serverTagBadgeUrl && original?.tag)) {
        return original;
    }
    return {
        identityEnabled: true,
        identityGuildId: original?.identityGuildId ?? "0",
        tag: serverTag || original?.tag,
        badge: serverTagBadgeUrl || original?.badge
    };
}

export function getOriginalGuild<T extends EditableGuild | null | undefined>(guild: T): T {
    const original = guild?.[originalGuild];
    if (!original) {
        return guild;
    }

    const { [originalGuild]: _, ...rest } = guild;
    return Object.assign(rest, { name: original.name, icon: original.icon }, "banner" in original && { banner: original.banner }) as T;
}

const originalRole = Symbol("EditEverything.originalRole");

export type EditableRole = Role & { [originalRole]?: Role; };

const editedRoles = new WeakMap<Role, { override: Partial<EntityOverride>; icon?: string; role: EditableRole; }>();
const editedGradients = new WeakSet<object>();

export const hasEditedGradient = (colorStrings?: object | null) => colorStrings != null && editedGradients.has(colorStrings);

export function applyRole(role: Role) {
    if (!role) {
        return role;
    }

    const override = getEntityOverride("role", role.id);
    const icon = getLocalImage(getImageKey("role", role.id), "avatar") ?? override.iconUrl;
    if (override === emptyEntityOverride && !icon) {
        return role;
    }

    const cached = editedRoles.get(role);
    if (cached?.override === override && cached.icon === icon) {
        return cached.role;
    }

    const edited: EditableRole = { ...role, name: override.name || role.name, [originalRole]: role };
    if (icon) {
        edited.icon = icon;
        edited.unicodeEmoji = undefined;
    }

    const primaryColor = override.color ? `#${override.color}` : role.colorString;
    if (primaryColor && (override.color || override.secondaryColor)) {
        const secondaryColor = override.secondaryColor ? `#${override.secondaryColor}` : null;
        edited.color = Number.parseInt(primaryColor.slice(1), 16);
        edited.colorString = primaryColor;
        edited.colors = Object.assign({}, role.colors, {
            primary_color: edited.color,
            secondary_color: secondaryColor && Number.parseInt(secondaryColor.slice(1), 16),
            tertiary_color: null
        });
        edited.colorStrings = Object.assign({}, role.colorStrings, { primaryColor, secondaryColor, tertiaryColor: null });
        if (secondaryColor) {
            editedGradients.add(edited.colorStrings);
        }
    }
    editedRoles.set(role, { override, icon, role: edited });
    return edited;
}

export const getOriginalRole = (role: EditableRole) => role?.[originalRole] ?? role;

export function findRole(roleId: string) {
    for (const guildId of GuildStore?.getGuildIds() ?? []) {
        const role = GuildRoleStore.getUnsafeMutableRoles(guildId)?.[roleId];
        if (role) {
            return role;
        }
    }
}

function refreshRole(roleId: string) {
    const role = findRole(roleId);
    if (!role) {
        return;
    }

    const { guildId } = role;
    // Setting the record again clears the store's memoized role lists.
    GuildRoleStore.database.setRecord(guildId, roleId, role);
    GuildRoleStore.emitChange();

    // Members keep a copy of their role colour and icon role.
    const roles = GuildRoleStore.getSortedRoles(guildId);
    const members = GuildMemberStore.getMutableAllGuildsAndMembers()[guildId] ?? {};
    for (const [userId, member] of Object.entries(members)) {
        if (member.roles.includes(roleId)) {
            const colorRole = roles.find(({ id, color }) => color && member.roles.includes(id));
            members[userId] = Object.assign({}, member, {
                colorString: colorRole?.colorString ?? null,
                colorStrings: colorRole?.colorStrings ?? null,
                colorRoleId: colorRole?.id,
                iconRoleId: roles.find(({ id, icon, unicodeEmoji }) => (icon || unicodeEmoji) && member.roles.includes(id))?.id
            });
        }
    }
    GuildMemberStore.emitChange();
}

export function refresh(imageKey: string) {
    if (imageKey.startsWith("channel:")) {
        ChannelStore?.emitChange();
        // Discord's channel name hook listens to this store, not ChannelStore.
        RelationshipStore?.emitChange();
        topicHeaders.forEach(header => header.forceUpdate());
        return;
    }
    if (imageKey.startsWith("role:")) {
        refreshRole(imageKey.replace("role:", ""));
        return;
    }

    const guild = GuildStore?.database.get(imageKey);
    if (guild) {
        // Setting the record again clears the store's memoized guild lists.
        GuildStore.database.set(imageKey, guild);
        GuildStore.emitChange();
        GuildProfileStore?.emitChange();
    }
}

export function saveEntityOverride(kind: EntityKind, id: string, override: EntityOverride) {
    const overrides = settings.store[`${kind}s`] ??= {};
    if (Object.values(override).some(Boolean)) {
        overrides[id] = { ...override };
    } else {
        delete overrides[id];
    }

    refresh(getImageKey(kind, id));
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
