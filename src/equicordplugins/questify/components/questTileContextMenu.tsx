/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { CopyIdIcon, EyeIcon, EyeSlashIcon, OpenExternalIcon, PlusIcon, RobotIcon, XSmallIcon } from "@components/Icons";
import { addIgnoredQuest, questIsIgnored, removeIgnoredQuest } from "@equicordplugins/questify/settings/ignoredQuests";
import { rerenderQuests } from "@equicordplugins/questify/settings/rerender";
import { canAutoCompleteQuest, enrollAndLaunchQuestActivity, enrollAndStartQuestAutoComplete, ensureQuestEnrolled, getQuestActivityApplicationId, getQuestAutoCompleteEntry, isQuestEnrollmentCompatible, stopQuestAutoComplete } from "@equicordplugins/questify/utils/completion";
import { getQuestStatus, QuestStatus, refreshQuest } from "@equicordplugins/questify/utils/questState";
import { q } from "@equicordplugins/questify/utils/ui";
import { copyToClipboard } from "@utils/clipboard";
import type { Quest } from "@vencord/discord-types";
import { Menu } from "@webpack/common";
import type { ReactNode } from "react";

export function QuestTileContextMenu(
    children: ReactNode[],
    props: { quest?: Quest; },
    isClaimedMenu: boolean = false,
): void {
    const quest = props.quest && refreshQuest(props.quest);

    if (!quest) {
        return;
    }

    const isIgnored = questIsIgnored(quest.id);
    const isEnrolled = Boolean(quest.userStatus?.enrolledAt);
    const isAutoCompleting = getQuestAutoCompleteEntry(quest) != null;
    const canStartAutoComplete = !isClaimedMenu && canAutoCompleteQuest(quest);
    const canEnroll = !isClaimedMenu && !isEnrolled && !quest.userStatus?.completedAt
        && getQuestStatus(quest, []) === QuestStatus.Unclaimed && isQuestEnrollmentCompatible(quest);
    const canLaunchActivity = getQuestActivityApplicationId(quest) !== null && (isEnrolled || canEnroll);

    children.unshift((
        <Menu.MenuGroup>
            {canLaunchActivity && (
                <Menu.MenuItem
                    id={q("launch-activity")}
                    label="Launch Activity"
                    icon={OpenExternalIcon}
                    leadingAccessory={{ type: "icon", icon: OpenExternalIcon }}
                    action={async () => {
                        await enrollAndLaunchQuestActivity(quest);
                        rerenderQuests();
                    }}
                />
            )}
            {canEnroll && (
                <Menu.MenuItem
                    id={q("enroll-in-quest")}
                    label="Enroll in Quest"
                    icon={PlusIcon}
                    leadingAccessory={{ type: "icon", icon: PlusIcon }}
                    action={async () => {
                        if ((await ensureQuestEnrolled(quest)).type === "success") {
                            rerenderQuests();
                        }
                    }}
                />
            )}
            {isAutoCompleting ? (
                <Menu.MenuItem
                    id={q("stop-auto-complete")}
                    label="Stop Auto-Complete"
                    icon={XSmallIcon}
                    leadingAccessory={{ type: "icon", icon: XSmallIcon }}
                    action={() => {
                        stopQuestAutoComplete(quest, {
                            manual: true,
                            preserveResume: false,
                            terminalHeartbeat: true,
                        });
                        rerenderQuests();
                    }}
                />
            ) : canStartAutoComplete ? (
                <Menu.MenuItem
                    id={q("start-auto-complete")}
                    label="Start Auto-Complete"
                    icon={RobotIcon}
                    leadingAccessory={{ type: "icon", icon: RobotIcon }}
                    action={async () => {
                        if (await enrollAndStartQuestAutoComplete(quest)) {
                            rerenderQuests();
                        }
                    }}
                />
            ) : null}
            {!isClaimedMenu && (!isIgnored ? (
                <Menu.MenuItem
                    id={q("ignore-quest")}
                    label="Mark as Ignored"
                    icon={EyeSlashIcon}
                    leadingAccessory={{ type: "icon", icon: EyeSlashIcon }}
                    action={() => addIgnoredQuest(quest.id)}
                />
            ) : (
                <Menu.MenuItem
                    id={q("unignore-quest")}
                    label="Unmark as Ignored"
                    icon={EyeIcon}
                    leadingAccessory={{ type: "icon", icon: EyeIcon }}
                    action={() => removeIgnoredQuest(quest.id)}
                />
            ))}
            <Menu.MenuItem
                id={q("copy-quest-id")}
                label="Copy Quest ID"
                icon={CopyIdIcon}
                leadingAccessory={{ type: "icon", icon: CopyIdIcon }}
                action={() => copyToClipboard(quest.id)}
            />
        </Menu.MenuGroup>
    ));
}
