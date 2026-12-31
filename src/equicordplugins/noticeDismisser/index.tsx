/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { DeleteIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import definePlugin, { OptionType } from "@utils/types";
import { findByCodeLazy } from "@webpack";
import { GuildStore, SearchableSelect, SelectedGuildStore, TextInput, useEffect, useState, useStateFromStores } from "@webpack/common";
import type { ReactNode } from "react";

const cl = classNameFactory("vc-notice-dismisser-");
const nodeToText: (node: ReactNode) => string | undefined = findByCodeLazy(".toString():", ".isValidElement(", ".props.children)");

interface Rule {
    id: string;
    text: string;
    guildId?: string;
}

interface RuleRowProps {
    rule: Rule;
    onChange(rule: Rule): void;
    onRemove(): void;
}

interface NoticeProps {
    message: ReactNode;
    onDismiss?(): void;
}

function RuleRow({ rule, onChange, onRemove }: RuleRowProps) {
    const [text, setText] = useState(rule.text);

    return (
        <div className={cl("rule")}>
            <TextInput
                placeholder="Notice contains"
                value={text}
                onChange={setText}
                onBlur={() => onChange({ ...rule, text: text.trim() })}
            />
            <SearchableSelect
                placeholder="Any server"
                options={GuildStore.getGuildsArray().map(g => ({ value: g.id, label: g.name }))}
                value={rule.guildId}
                onChange={guildId => onChange({ ...rule, guildId: guildId ?? undefined })}
                clearable
            />
            <Button variant="secondary" size="iconOnly" aria-label="Delete rule" onClick={onRemove}>
                <DeleteIcon width={20} height={20} />
            </Button>
        </div>
    );
}

function Rules() {
    const { rules } = settings.use(["rules"]);

    return (
        <div className={cl("rules")}>
            {rules.map(rule => (
                <RuleRow
                    key={rule.id}
                    rule={rule}
                    onChange={updated => settings.store.rules = rules.map(r => r.id === rule.id ? updated : r)}
                    onRemove={() => settings.store.rules = rules.filter(r => r.id !== rule.id)}
                />
            ))}
            <Button onClick={() => settings.store.rules = [...rules, { id: crypto.randomUUID(), text: "" }]}>
                Add Rule
            </Button>
        </div>
    );
}

const settings = definePluginSettings({
    ruleList: {
        type: OptionType.COMPONENT,
        component: Rules
    },
    rules: {
        type: OptionType.CUSTOM,
        default: [] as Rule[],
        description: "Rules for which notices to dismiss."
    }
});

export default definePlugin({
    name: "NoticeDismisser",
    description: "Automatically dismisses notices that contain specific text, optionally only in a specific server.",
    tags: ["Notifications", "Servers", "Utility"],
    searchTerms: ["banner", "nagbar"],
    authors: [Devs.thororen],
    settings,

    patches: [
        {
            find: '"app_global_banner"',
            replacement: {
                match: /(?<=return)"promotion"===(\i)\.variant\?/,
                replace: " $self.useDismissNotice($1)?null:$&"
            }
        }
    ],

    useDismissNotice({ message, onDismiss }: NoticeProps) {
        const { rules } = settings.use(["rules"]);
        const guildId = useStateFromStores([SelectedGuildStore], () => SelectedGuildStore.getGuildId());

        const text = nodeToText(message)?.toLowerCase();
        const shouldDismiss = !!onDismiss && rules.some(rule =>
            rule.text && text?.includes(rule.text.toLowerCase()) && (!rule.guildId || rule.guildId === guildId)
        );

        useEffect(() => {
            if (shouldDismiss) onDismiss();
        }, [shouldDismiss, text, guildId]);

        return shouldDismiss;
    }
});
