/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { EquicordDevs } from "@utils/constants";
import { classes } from "@utils/misc";
import definePlugin, { OptionType } from "@utils/types";
import { showToast } from "@webpack/common";

import { cl, SafeZipPreviewInline } from "./components";
import managedStyle from "./style.css?managed";
import { clearZipPreviewCache, getAttachmentFileName, isZipFile, Native, ZipPreviewAttachmentProps } from "./utils";

const settings = definePluginSettings({
    resetConfirmation: {
        type: OptionType.COMPONENT,
        description: "Ask for confirmation before previewing again.",
        hidden: IS_WEB,
        component: () => (
            <Button
                size="small"
                onClick={async () => {
                    await Native?.resetConfirmation();
                    showToast({ text: "ZIP previews will ask for confirmation again", variant: "success" });
                }}
            >
                Reset Confirmation Prompt
            </Button>
        )
    }
});

export default definePlugin({
    name: "ZipPreview",
    description: "Previews ZIP contents inside file attachments.",
    tags: ["Chat", "Utility"],
    authors: [EquicordDevs.justjxke],
    managedStyle,
    settings,

    patches: [
        {
            find: "#{intl::IMG_ALT_ATTACHMENT_FILE_TYPE}",
            replacement: {
                match: /(?<=renderAdjacentContent:\i}=(\i);.{0,120}className:)(\i\.\i)(,children:\[)/,
                replace: "$self.fileClassName($2)$3$self.renderZipPreview($1),"
            }
        }
    ],

    stop() {
        clearZipPreviewCache();
    },

    renderZipPreview(props: ZipPreviewAttachmentProps) {
        if (!isZipFile(getAttachmentFileName(props))) return null;
        return <SafeZipPreviewInline {...props} />;
    },

    fileClassName(className: string) {
        return classes(className, cl("file"));
    }
});
