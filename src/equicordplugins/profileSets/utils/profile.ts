/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { getUserSettingLazy } from "@api/UserSettings";
import { AvatarDecorationData, CustomStatus, DisplayNameStyles, Nameplate, ProfileEffect, ProfilePreset } from "@vencord/discord-types";
import { FluxDispatcher, GuildMemberStore, UserProfileSettingsStore, UserProfileStore, UserStore } from "@webpack/common";

const CustomStatusSettings = getUserSettingLazy("status", "customStatus")!;

type PendingChanges = Record<string, unknown> & {
    pendingAvatar?: ImageInput;
    pendingBanner?: ImageInput;
    pendingAvatarDecoration?: AvatarDecorationLike | null;
    pendingProfileEffect?: ProfileEffect | null;
    pendingNameplate?: Nameplate | null;
    pendingDisplayNameStyles?: DisplayNameStyles | null;
    pendingAccentColor?: number | null;
    pendingThemeColors?: number[] | null;
    pendingBio?: string | null;
    pendingPronouns?: string | null;
    pendingNickname?: string | null;
    pendingGlobalName?: string | null;
    pendingPrimaryGuildId?: string | null;
};

type ImageInput = string | { imageUri: string;[key: string]: unknown; } | null | undefined;
type AvatarDecorationLike = AvatarDecorationData & {
    label?: string;
    type?: number;
};
type DisplayNameStylesLike = DisplayNameStyles & {
    fontId?: number;
    effectId?: number;
};

type CurrentProfileOptions = {
    isGuildProfile?: boolean;
};

type LoadPresetOptions = {
    skipGlobalName?: boolean;
    skipBio?: boolean;
    skipPronouns?: boolean;
    isGuildProfile?: boolean;
};

function dispatch(type: string, payload: Record<string, unknown>) {
    FluxDispatcher.dispatch({ type, ...payload });
}

function setPendingChanges(payload: Record<string, unknown>, guildId?: string) {
    dispatch("USER_PROFILE_SETTINGS_SET_PENDING_CHANGES", guildId ? { guildId, ...payload } : payload);
}

function openProfileImagePreview(
    uploadType: "AVATAR" | "BANNER",
    image: Extract<ImageInput, { imageUri: string; }>,
    guildId?: string
) {
    const mimeType = /^data:([^;,]+)/.exec(image.imageUri)?.[1] ?? "";
    dispatch("PROFILE_CUSTOMIZATION_OPEN_PREVIEW_MODAL", {
        pendingImage: {
            assetOrigin: "NEW_ASSET",
            imageUri: image.imageUri,
            staticImageUri: undefined,
            description: image.description,
            originalAsset: undefined,
            originalMd5: null
        },
        file: { type: mimeType },
        uploadType,
        guildId,
        analyticsSource: guildId ? "user settings guild profile" : "user settings user profile",
        isTryItOut: false
    });
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

function hasImageInput(value: ImageInput): boolean {
    if (!value) return false;
    if (typeof value === "string") return value.length > 0;
    return typeof value === "object" && isNonEmptyString(value?.imageUri);
}

function hasAvatarDecoration(value: unknown): value is AvatarDecorationLike {
    return typeof value === "object"
        && value != null
        && "asset" in value
        && "skuId" in value
        && isNonEmptyString((value as { asset?: unknown; }).asset)
        && isNonEmptyString((value as { skuId?: unknown; }).skuId);
}

function normalizeDisplayNameStyles(value: DisplayNameStylesLike | null | undefined): DisplayNameStylesLike | null {
    if (!value) return null;
    const fontId = value.fontId ?? value.font_id;
    const effectId = value.effectId ?? value.effect_id;
    if (typeof fontId !== "number" || typeof effectId !== "number") return null;
    const colors = Array.isArray(value.colors) ? [...value.colors] : [];

    return {
        fontId,
        effectId,
        font_id: fontId,
        effect_id: effectId,
        colors
    };
}

export async function imageUrlToBase64(url: string): Promise<string | null> {
    try {
        const response = await fetch(url);
        if (!response.ok) return null;
        const blob = await response.blob();
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch {
        return null;
    }
}

const UPLOAD_LIMIT = 10 * 1024 * 1024;

async function fetchUnderLimit(baseUrl: string, size: number): Promise<string | null> {
    let smallest: string | null = null;
    for (const url of [`${baseUrl}?size=${size}`, `${baseUrl}?size=${size / 2}`, baseUrl]) {
        const result = await imageUrlToBase64(url);
        if (!result) continue;
        if ((result.length - result.indexOf(",") - 1) * 3 / 4 <= UPLOAD_LIMIT) return result;
        if (!smallest || result.length < smallest.length) smallest = result;
    }
    return smallest;
}

async function processImage(imageData: ImageInput, userId: string, type: "avatar" | "banner", guildId?: string, useGuildPath?: boolean): Promise<string | null> {
    if (!imageData) return null;

    if (typeof imageData === "object" && isNonEmptyString(imageData?.imageUri)) {
        return imageData.imageUri;
    }

    if (typeof imageData === "string") {
        if (imageData.startsWith("data:")) return imageData;
        if (/^https?:\/\//.test(imageData)) {
            return await imageUrlToBase64(imageData);
        }

        const isAnimated = imageData.startsWith("a_");
        const size = type === "banner" ? 1024 : 512;
        const urlPath = type === "banner" ? "banners" : "avatars";
        const guildPath = guildId ? `guilds/${guildId}/users/${userId}/${type === "banner" ? "banners" : "avatars"}` : urlPath;
        const guildUrl = `https://cdn.discordapp.com/${guildPath}/${imageData}.${isAnimated ? "gif" : "png"}`;
        const globalUrl = `https://cdn.discordapp.com/${urlPath}/${userId}/${imageData}.${isAnimated ? "gif" : "png"}`;
        if (useGuildPath && guildId) {
            const guildResult = await fetchUnderLimit(guildUrl, size);
            if (guildResult) return guildResult;
        }
        return await fetchUnderLimit(globalUrl, size);
    }

    return null;
}

export async function getCurrentProfile(guildId?: string, options: CurrentProfileOptions = {}): Promise<Omit<ProfilePreset, "name" | "timestamp">> {
    const currentUser = UserStore.getCurrentUser();
    const baseProfile = UserProfileStore.getUserProfile(currentUser.id);
    const isGuildProfile = options.isGuildProfile ?? Boolean(guildId);
    const effectiveGuildId = isGuildProfile ? guildId : undefined;
    const guildProfile = effectiveGuildId ? UserProfileStore.getGuildMemberProfile(currentUser.id, effectiveGuildId) : null;
    const userProfile = guildProfile ?? baseProfile;
    const userAny = currentUser;
    const guildMember = effectiveGuildId ? GuildMemberStore.getMember(effectiveGuildId, currentUser.id) : null;

    const pendingChangesDefault: PendingChanges = UserProfileSettingsStore.getPendingChanges() ?? {};
    const pendingChangesForGuild: PendingChanges = UserProfileSettingsStore.getPendingChanges(effectiveGuildId) ?? {};
    const pendingChanges: PendingChanges = isGuildProfile
        ? (effectiveGuildId ? pendingChangesForGuild : {})
        : pendingChangesDefault;
    const customStatusSetting = CustomStatusSettings.getSetting();
    const customStatus = isGuildProfile
        ? null
        : {
            text: customStatusSetting?.text ?? "",
            emojiId: customStatusSetting?.emojiId ?? "0",
            emojiName: customStatusSetting?.emojiName ?? "",
            expiresAtMs: customStatusSetting?.expiresAtMs ?? "0"
        };

    const avatarDecorationSource = "pendingAvatarDecoration" in pendingChanges
        ? pendingChanges.pendingAvatarDecoration
        : (isGuildProfile ? guildMember?.avatarDecoration : userAny.avatarDecorationData);
    const avatarDecoration = hasAvatarDecoration(avatarDecorationSource)
        ? {
            ...avatarDecorationSource,
            asset: avatarDecorationSource.asset,
            skuId: avatarDecorationSource.skuId
        }
        : null;

    let profileEffect: ProfileEffect | null = null;
    const effectToUse = "pendingProfileEffect" in pendingChanges
        ? pendingChanges.pendingProfileEffect
        : userProfile?.profileEffect;

    if (effectToUse) {
        if (effectToUse.skuId && effectToUse.effects) {
            profileEffect = {
                skuId: effectToUse.skuId,
                title: effectToUse.title,
                description: effectToUse.description,
                accessibilityLabel: effectToUse.accessibilityLabel,
                reducedMotionSrc: effectToUse.reducedMotionSrc,
                thumbnailPreviewSrc: effectToUse.thumbnailPreviewSrc,
                effects: effectToUse.effects,
                animationType: effectToUse.animationType,
                staticFrameSrc: effectToUse.staticFrameSrc,
                type: effectToUse.type || 1
            };
        } else if (effectToUse.skuId) {
            const collectibles = userProfile?.collectibles;
            const collectible = collectibles?.find(c => c?.skuId === effectToUse.skuId);
            if (collectible) {
                profileEffect = {
                    skuId: collectible.skuId,
                    title: collectible.title,
                    description: collectible.description,
                    accessibilityLabel: collectible.accessibilityLabel,
                    reducedMotionSrc: collectible.reducedMotionSrc,
                    thumbnailPreviewSrc: collectible.thumbnailPreviewSrc,
                    effects: collectible.effects,
                    animationType: collectible.animationType,
                    staticFrameSrc: collectible.staticFrameSrc,
                    type: collectible.type || 1
                };
            }
        }
    }

    const nameplateToUse = "pendingNameplate" in pendingChanges
        ? pendingChanges.pendingNameplate
        : (isGuildProfile ? guildMember?.collectibles?.nameplate : userAny.collectibles?.nameplate);
    const nameplate = nameplateToUse ? {
        skuId: nameplateToUse.skuId,
        asset: nameplateToUse.asset,
        label: nameplateToUse.label,
        palette: typeof nameplateToUse.palette === "string" ? nameplateToUse.palette : undefined,
        type: nameplateToUse.type || 2
    } : null;

    const savedDisplayNameStyles = isGuildProfile
        ? (guildMember?.displayNameStyles ?? userAny.displayNameStyles)
        : userAny.displayNameStyles;
    const displayNameStylesToUse = "pendingDisplayNameStyles" in pendingChanges
        ? pendingChanges.pendingDisplayNameStyles
        : savedDisplayNameStyles;
    const displayNameStyles = normalizeDisplayNameStyles(displayNameStylesToUse);

    const avatarToUse: ImageInput = "pendingAvatar" in pendingChanges
        ? pendingChanges.pendingAvatar
        : (isGuildProfile ? (guildMember?.avatar ?? currentUser.avatar ?? null) : (currentUser.avatar ?? null));

    const useGuildAvatar = !!(effectiveGuildId && isGuildProfile && guildMember?.avatar && avatarToUse === guildMember.avatar);

    const avatarDataUrl = hasImageInput(avatarToUse)
        ? await processImage(avatarToUse, currentUser.id, "avatar", effectiveGuildId, useGuildAvatar)
        : null;

    const bannerToUse: ImageInput = "pendingBanner" in pendingChanges
        ? pendingChanges.pendingBanner
        : (isGuildProfile ? (guildProfile?.banner ?? baseProfile?.banner) : baseProfile?.banner);
    const useGuildBanner = !!(effectiveGuildId && isGuildProfile && guildProfile?.banner && bannerToUse === guildProfile?.banner);

    const bannerDataUrl = hasImageInput(bannerToUse)
        ? await processImage(bannerToUse, currentUser.id, "banner", effectiveGuildId, useGuildBanner)
        : null;

    return {
        avatarDataUrl,
        bannerDataUrl,
        bio: "pendingBio" in pendingChanges ? pendingChanges.pendingBio ?? null : (userProfile?.bio ?? null),
        accentColor: "pendingAccentColor" in pendingChanges ? pendingChanges.pendingAccentColor ?? null : (userProfile?.accentColor ?? null),
        themeColors: "pendingThemeColors" in pendingChanges ? pendingChanges.pendingThemeColors ?? null : (userProfile?.themeColors ?? null),
        globalName: isGuildProfile
            ? ("pendingNickname" in pendingChanges ? pendingChanges.pendingNickname ?? null : (guildMember?.nick ?? null))
            : ("pendingGlobalName" in pendingChanges ? pendingChanges.pendingGlobalName ?? null : (currentUser.globalName ?? null)),
        pronouns: "pendingPronouns" in pendingChanges ? pendingChanges.pendingPronouns ?? null : (userProfile?.pronouns ?? null),
        avatarDecoration,
        profileEffect,
        nameplate,
        primaryGuildId: isGuildProfile
            ? null
            : ("pendingPrimaryGuildId" in pendingChanges ? pendingChanges.pendingPrimaryGuildId ?? null : (userAny.primaryGuild?.identityGuildId ?? null)),
        customStatus,
        displayNameStyles
    };
}

function jsonEq(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    return JSON.stringify(a) === JSON.stringify(b);
}

function customStatusEq(a: CustomStatus | null | undefined, b: CustomStatus | null | undefined): boolean {
    if (a == null || b == null) return a == null && b == null;
    return a.text === b.text
        && String(a.emojiId ?? "") === String(b.emojiId ?? "")
        && a.emojiName === b.emojiName
        && String(a.expiresAtMs ?? "0") === String(b.expiresAtMs ?? "0");
}

function resolvePendingAvatar(pendingChanges: PendingChanges | null): ImageInput {
    if (!pendingChanges) return null;

    return hasImageInput(pendingChanges.pendingAvatar) ? pendingChanges.pendingAvatar : null;
}

function normalizeImageValue(value: unknown): string | null {
    if (typeof value === "string") return value;
    if (value && typeof value === "object" && "imageUri" in value) {
        const { imageUri } = value as { imageUri: unknown; };
        return typeof imageUri === "string" ? imageUri : null;
    }
    return null;
}

function collectibleEqBySku(a: { skuId?: string | number | null; } | null | undefined, b: { skuId?: string | number | null; } | null | undefined): boolean {
    if (a == null || b == null) return a == null && b == null;
    return String(a.skuId ?? "") === String(b.skuId ?? "");
}

function avatarDecorationEq(a: { skuId?: string | number | null; asset?: string | null; } | null | undefined, b: { skuId?: string | number | null; asset?: string | null; } | null | undefined): boolean {
    if (a == null || b == null) return a == null && b == null;
    return String(a.skuId ?? "") === String(b.skuId ?? "") && String(a.asset ?? "") === String(b.asset ?? "");
}

function nameplateEq(a: { skuId?: string | number | null; asset?: string | null; } | null | undefined, b: { skuId?: string | number | null; asset?: string | null; } | null | undefined): boolean {
    if (a == null || b == null) return a == null && b == null;
    return String(a.skuId ?? "") === String(b.skuId ?? "") && String(a.asset ?? "") === String(b.asset ?? "");
}

export async function loadPresetAsPending(preset: ProfilePreset, guildId?: string, options: LoadPresetOptions = {}) {
    try {
        const isGuild = options.isGuildProfile ?? Boolean(guildId);
        if (isGuild && !guildId) return;
        const current = await getCurrentProfile(guildId, {
            isGuildProfile: isGuild
        });
        const pendingChanges = (isGuild && guildId
            ? UserProfileSettingsStore.getPendingChanges(guildId)
            : UserProfileSettingsStore.getPendingChanges());
        const setPending = (payload: Record<string, unknown>) => {
            const cleanPayload = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
            if (!Object.keys(cleanPayload).length) return;
            setPendingChanges(cleanPayload, isGuild ? guildId : undefined);
        };

        if ("avatarDataUrl" in preset) {
            const avatarValue = preset.avatarDataUrl;
            const isDataUri = avatarValue?.startsWith?.("data:");
            const presetAvatar = normalizeImageValue(isDataUri ? avatarValue : null);
            const currentAvatar = normalizeImageValue(current.avatarDataUrl);
            const pendingAvatar = normalizeImageValue(resolvePendingAvatar(pendingChanges));
            if (presetAvatar !== currentAvatar && presetAvatar !== pendingAvatar) {
                const avatarPayload =
                    isDataUri
                        ? {
                            assetOrigin: "NEW_ASSET",
                            imageUri: avatarValue,
                            description: `profilesets-${preset.name ?? "preset"}`
                        }
                        : null;
                const avatarImageUri = avatarPayload != null && "imageUri" in Object(avatarPayload)
                    ? (avatarPayload as { imageUri?: unknown; }).imageUri
                    : null;
                if (isNonEmptyString(avatarImageUri)) {
                    openProfileImagePreview("AVATAR", { ...Object(avatarPayload), imageUri: avatarImageUri }, guildId);
                } else {
                    setPending({ pendingAvatar: avatarPayload });
                }
            }
        }

        if ("bannerDataUrl" in preset && preset.bannerDataUrl !== current.bannerDataUrl) {
            const bannerPayload = preset.bannerDataUrl?.startsWith?.("data:")
                ? {
                    assetOrigin: "NEW_ASSET",
                    imageUri: preset.bannerDataUrl,
                    description: `profilesets-${preset.name ?? "preset"}`
                }
                : preset.bannerDataUrl;

            const bannerImageUri = bannerPayload != null && "imageUri" in Object(bannerPayload)
                ? (bannerPayload as { imageUri?: unknown; }).imageUri
                : null;
            if (isNonEmptyString(bannerImageUri)) {
                openProfileImagePreview("BANNER", { ...Object(bannerPayload), imageUri: bannerImageUri }, guildId);
            } else {
                setPending({ pendingBanner: bannerPayload });
            }
        }

        if (!options.skipBio && preset?.bio !== current?.bio) {
            setPending({ pendingBio: preset.bio ?? "" });
        }

        if (!options.skipPronouns && preset?.pronouns !== current?.pronouns) {
            setPending({ pendingPronouns: preset.pronouns ?? "" });
        }

        if (!options.skipGlobalName && preset?.globalName !== current?.globalName) {
            setPending(isGuild ? { pendingNickname: preset.globalName } : { pendingGlobalName: preset.globalName });
        }

        if (preset.avatarDecoration !== undefined && !avatarDecorationEq(preset.avatarDecoration, current.avatarDecoration)) {
            setPending({
                pendingAvatarDecoration: preset.avatarDecoration
            });
        }

        if (preset.profileEffect !== undefined && !collectibleEqBySku(preset.profileEffect, current.profileEffect)) {
            setPending({
                pendingProfileEffect: preset.profileEffect
            });
        }

        if (preset.nameplate !== undefined && !nameplateEq(preset.nameplate, current.nameplate)) {
            setPending({
                pendingNameplate: preset.nameplate
            });
        }

        if (preset.displayNameStyles !== undefined) {
            const presetDisplayNameStyles = normalizeDisplayNameStyles(preset.displayNameStyles);
            if (!jsonEq(presetDisplayNameStyles, current.displayNameStyles)) {
                setPending({ pendingDisplayNameStyles: presetDisplayNameStyles });
            }
        }

        if (preset.accentColor !== undefined && preset.accentColor !== current.accentColor) {
            setPending({ pendingAccentColor: preset.accentColor });
        }

        if (preset.themeColors !== undefined && !jsonEq(preset.themeColors, current.themeColors)) {
            setPending({ pendingThemeColors: preset.themeColors ?? null });
        }

        if (preset.primaryGuildId !== undefined && !isGuild && preset.primaryGuildId !== current.primaryGuildId) {
            setPending({ pendingPrimaryGuildId: preset.primaryGuildId ?? null });
        }

        if (preset.customStatus !== undefined && !isGuild && !customStatusEq(preset.customStatus, current.customStatus)) {
            const expires = Number(preset.customStatus?.expiresAtMs ?? 0);
            CustomStatusSettings.updateSetting({
                text: preset.customStatus?.text ?? "",
                expiresAtMs: expires > Date.now() ? String(expires) : "0",
                emojiId: preset.customStatus?.emojiId ?? "0",
                emojiName: preset.customStatus?.emojiName ?? "",
                createdAtMs: String(Date.now())
            });
        }
    } catch (err) {
        throw err;
    }
}
