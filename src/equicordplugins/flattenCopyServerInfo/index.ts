/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";

export default definePlugin({
    name: "FlattenCopyServerInfo",
    description: "Moves the Copy Server Info submenu items back into the server context menu.",
    tags: ["Utility"],
    authors: [Devs.thororen],
    patches: [
        {
            find: 'id:"copy-server-info"',
            replacement: {
                match: /(?<=\(0,(\i)\.jsxs\)\()\i\.\i(?=,\{id:"copy-server-info")/,
                replace: "$1.Fragment",
            },
        },
    ],
});
