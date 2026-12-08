/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { migratePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";

import { patchActivityList as ActivityList } from "./patch-helpers/activityList";
import { showAllActivitiesComponent as AllActivities } from "./patch-helpers/popout";
import { settings } from "./settings";
import { ActivityListProps, AllActivitiesProps } from "./types";

migratePluginSettings("BetterActivities", "MemberListActivities");

export default definePlugin({
    name: "BetterActivities",
    description: "Shows activity icons in the member list and allows showing all activities",
    authors: [Devs.D3SOX, Devs.Arjix, Devs.AutumnVN, Devs.thororen],
    tags: ["Activity"],
    settings,
    renderActivityList: (props: ActivityListProps) => <ErrorBoundary noop><ActivityList {...props} /></ErrorBoundary>,
    renderAllActivities: (props: AllActivitiesProps) => <ErrorBoundary noop><AllActivities {...props} /></ErrorBoundary>,
    patches: [
        {
            // Patch activity icons
            find: '"ActivityStatus"),',
            replacement: [
                {
                    match: /(?<=className:\i,children:\[).*?(?=\i\(.{0,4}\),\i&&)/,
                    replace: "",
                    predicate: () => settings.store.removeGameActivityStatus,
                },
                {
                    match: /(?<=className:\i,children:\[\i\(.{0,15}\),)null.*?tooltipClassName:\i\}\),/,
                    replace: "",
                    predicate: () => settings.store.removeGameActivityStatus,
                },
                {
                    match: /(?<=hideTooltip:.{0,4}}=(\i).*?{}\))\]/g,
                    replace: ",$self.renderActivityList($1)]",
                    predicate: () => settings.store.memberList,
                }
            ],
        },
        {
            // Show all activities in the user popout/sidebar
            find: '"UserProfilePopout");',
            replacement: {
                match: /((\i)=.{0,10}(\i)\.id\).*?)\(0,\i\.jsxs?.{0,150}onClose:\i\}\)(?=.{0,30}userId:\i\.id)/,
                replace: "$1$self.renderAllActivities({ activity: $2, user: $3 })"
            },
            predicate: () => settings.store.userPopout
        },
    ],
});
