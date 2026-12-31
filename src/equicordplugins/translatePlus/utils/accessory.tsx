/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { languages } from "@equicordplugins/translatePlus/misc/languages";
import { cl, Translation } from "@equicordplugins/translatePlus/misc/types";
import { settings } from "@equicordplugins/translatePlus/settings";
import { Logger } from "@utils/Logger";
import { Message } from "@vencord/discord-types";
import { ChannelStore, Parser, useEffect, UserStore, useState } from "@webpack/common";

import { Icon } from "./icon";
import { FAILED_TEXT, translate } from "./translator";

const logger = new Logger("Translate+");
const setters = new Map();
const autoTranslations = new Map<string, Promise<Translation>>();

export function Accessory({ message }: { message: Message; }) {
    const [translation, setTranslation] = useState<Translation | undefined>(undefined);
    const ids: string[] = settings.use(["autoChannels"]).autoChannels.match(/\d+/g) ?? [];
    const auto = ids.includes(message.channel_id) || ids.includes(ChannelStore.getChannel(message.channel_id)?.parent_id);

    useEffect(() => {
        if ((message as any).vencordEmbeddedBy) return;

        setters.set(message.id, setTranslation);

        return () => void setters.delete(message.id);
    }, []);

    useEffect(() => {
        if (!auto || !message.content || (message as any).vencordEmbeddedBy || message.author.id === UserStore.getCurrentUser().id) return;

        let cancelled = false;
        const { target } = settings.store;
        const key = `${target}:${message.content}`;
        const pending = autoTranslations.get(key) ?? translate(message.content);
        autoTranslations.set(key, pending);

        pending.then(result => {
            if (result.text === FAILED_TEXT) autoTranslations.delete(key);
            else if (!cancelled && result.src !== target && result.text !== message.content) setTranslation(result);
        }).catch(e => {
            autoTranslations.delete(key);
            logger.error("Failed to auto translate message", e);
        });

        return () => {
            cancelled = true;
            setTranslation(undefined);
        };
    }, [auto, message.content]);

    if (!translation) return null;

    return (
        <div className={cl("accessory")}>
            <Icon height={16} width={16} />
            {Parser.parse(translation.text)}
            {" "}
            (translated from {languages[translation.src] ?? translation.src} - <button onClick={() => setTranslation(undefined)} className={cl("dismiss")}>Dismiss</button>)
        </div>
    );
}

export async function handleTranslate(message: Message) {
    setters.get(message.id)!(await translate(message.content));
}
