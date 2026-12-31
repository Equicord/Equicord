import { FluxStore,Guild } from "..";

export class GuildStore extends FluxStore {
    database: {
        get(guildId: string): Guild | undefined;
        set(guildId: string, guild: Guild): void;
    };
    getGuild(guildId: string): Guild;
    getGuildCount(): number;
    getGuilds(): Record<string, Guild>;
    getGuildsArray(): Guild[];
    getGuildIds(): string[];
}
