/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2022 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import * as DataStore from "@api/DataStore";
import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import { Queue } from "@utils/Queue";
import { ChannelStore, Constants, FluxDispatcher, RestAPI, SelectedGuildStore, UserProfileStore, useStateFromStores } from "@webpack/common";

import { PronounsFormat, settings } from "./settings";

interface CachedPronouns {
    pronouns: string;
    fetchedAt: number;
}

interface ProfileFetchAction {
    guildId?: string;
    userProfile: {
        user: { id: string; };
        user_profile?: { pronouns?: string; };
        guild_member_profile?: { guild_id: string; pronouns?: string; };
    };
}

const CACHE_KEY = "UserMessagesPronouns_cache";
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

const logger = new Logger("UserMessagesPronouns");
const cache: Record<string, CachedPronouns> = {};
const attempted = new Set<string>();
const queue = new Queue(50);

const cacheKey = (id: string, guildId?: string | null) => guildId ? `${guildId}:${id}` : id;

export async function loadCache() {
    const saved = await DataStore.get<typeof cache>(CACHE_KEY);
    Object.assign(cache, saved, { ...cache });
}

export function cachePronouns({ userProfile, guildId = userProfile.guild_member_profile?.guild_id }: ProfileFetchAction) {
    const { user, user_profile, guild_member_profile } = userProfile;
    const fetchedAt = Date.now();

    const entries: typeof cache = { [user.id]: { pronouns: user_profile?.pronouns ?? "", fetchedAt } };
    if (guildId) entries[cacheKey(user.id, guildId)] = { pronouns: guild_member_profile?.pronouns ?? "", fetchedAt };

    Object.assign(cache, entries);
    return DataStore.update<typeof cache>(CACHE_KEY, old => ({ ...old, ...entries }));
}

const shouldLoad = (key: string) => settings.store.autoLoad && !attempted.has(key) && !(Date.now() - cache[key]?.fetchedAt < MAX_AGE);

export function queuePronouns(id: string) {
    const guildId = SelectedGuildStore.getGuildId() ?? undefined;
    const key = cacheKey(id, guildId);
    if (!shouldLoad(key)) return;

    queue.unshift(async () => {
        if (!shouldLoad(key)) return;
        attempted.add(key);

        try {
            const { body } = await RestAPI.get({
                url: Constants.Endpoints.USER_PROFILE(id),
                query: {
                    with_mutual_guilds: true,
                    with_mutual_friends_count: true,
                    guild_id: guildId
                },
                oldFormErrors: true
            });
            FluxDispatcher.dispatch({ type: "USER_PROFILE_FETCH_SUCCESS", userProfile: body, guildId });
        } catch (e) {
            const { status } = e as { status?: number; };
            logger.warn("Failed to load pronouns, status", status);
            if (status === 429) await sleep(60_000);
        }

        await sleep(settings.store.autoLoadDelay * 1000);
    });
}

function useDiscordPronouns(id: string, useGlobalProfile: boolean = false): string | undefined {
    return useStateFromStores(
        [UserProfileStore, SelectedGuildStore, ChannelStore],
        () => {
            const globalPronouns = UserProfileStore.getUserProfile(id)?.pronouns ?? cache[id]?.pronouns;
            if (useGlobalProfile) {
                return globalPronouns;
            }

            const guildId = SelectedGuildStore.getGuildId();
            return (UserProfileStore.getGuildMemberProfile(id, guildId!)?.pronouns ?? cache[cacheKey(id, guildId)]?.pronouns) || globalPronouns;
        },
        [id, useGlobalProfile]
    );
}

export function useFormattedPronouns(id: string, useGlobalProfile: boolean = false) {
    const pronouns = useDiscordPronouns(id, useGlobalProfile)?.trim().replace(/\n+/g, "");
    return settings.store.pronounsFormat === PronounsFormat.Lowercase ? pronouns?.toLowerCase() : pronouns;
}
