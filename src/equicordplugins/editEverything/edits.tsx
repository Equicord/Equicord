/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChevronSmallDownIcon, ChevronSmallUpIcon } from "@components/Icons";
import { Button, Card, ErrorBoundary, Paragraph } from "@components/index";
import { classNameFactory } from "@utils/css";
import { RenderModalProps } from "@vencord/discord-types";
import { ChannelStore, Clickable, GuildStore, Modal, openModal, showToast, TabBar, UserStore, useState } from "@webpack/common";

import { EditKind, findRole, logger, settings } from "./data";
import { getChanges, getEditedIds, getOriginalName, getServerName, resetEdits } from "./log";
import { ImageBackup, openEntityEditModal, openUserEditModal } from "./modal";

const cl = classNameFactory("vc-editEverything-");

const tabs = [
    { id: "log", label: "Edit Log" },
    { id: "guild", label: "Servers" },
    { id: "channel", label: "Channels" },
    { id: "role", label: "Roles" },
    { id: "user", label: "Users" },
] as const;

const kindLabels = { guild: "Server", channel: "Channel", role: "Role", user: "User" } as const;

function EditedItem({ kind, id }: { kind: EditKind; id: string; }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const changes = getChanges(kind, id);
    const user = kind === "user" ? UserStore.getUser(id) : undefined;
    const canEdit = {
        user: () => user,
        guild: () => GuildStore.getGuild(id),
        channel: () => ChannelStore.getChannel(id),
        role: () => findRole(id)
    }[kind]();
    const serverName = getServerName(kind, id);
    const Chevron = open ? ChevronSmallUpIcon : ChevronSmallDownIcon;

    async function reset() {
        setBusy(true);
        try {
            await resetEdits(kind, id);
        } catch (error) {
            logger.error("Could not reset edits", error);
            showToast({ text: "Could not reset edits.", variant: "critical" });
            setBusy(false);
        }
    }

    return (
        <Card defaultPadding={false}>
            <Clickable className={cl("editHeader")} aria-expanded={open} onClick={() => setOpen(!open)}>
                <Paragraph className={cl("editName")}>{getOriginalName(kind, id)}</Paragraph>
                <Paragraph size="sm" className={cl("description")}>
                    {serverName && `${serverName}, `}{changes.length} {changes.length === 1 ? "edit" : "edits"}
                </Paragraph>
                <Chevron width={20} height={20} />
            </Clickable>
            {open && (
                <div className={cl("editBody")}>
                    {changes.map(({ label, value, image }, index) => (
                        <div key={`${label}-${index}`} className={cl("editRow")}>
                            <Paragraph size="sm" className={cl("description")}>{label}</Paragraph>
                            <Paragraph size="sm" className={cl("editValue")}>{value}</Paragraph>
                            {image && <img className={cl("editImage")} src={image} alt="" />}
                        </div>
                    ))}
                    <div className={cl("editActions")}>
                        {canEdit && (
                            <Button
                                size="small"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => user ? openUserEditModal(user) : kind !== "user" && openEntityEditModal(kind, id)}
                            >
                                Edit
                            </Button>
                        )}
                        <Button size="small" variant="dangerPrimary" disabled={busy} onClick={reset}>Reset</Button>
                    </div>
                </div>
            )}
        </Card>
    );
}

function EditsModal({ modalProps }: { modalProps: RenderModalProps; }) {
    settings.use(["log", "users", "guilds", "channels", "roles"]);
    const [tab, setTab] = useState<typeof tabs[number]["id"]>("log");
    const log = settings.plain.log ?? [];
    const ids = tab === "log" ? [] : getEditedIds(tab);

    return (
        <Modal
            {...modalProps}
            title="Edits"
            size="lg"
            input={
                <TabBar type="top" look="brand" className={cl("tabBar")} selectedItem={tab} onItemSelect={setTab}>
                    {tabs.map(({ id, label }) => (
                        <TabBar.Item id={id} key={id} className={cl("tab")}>{label}</TabBar.Item>
                    ))}
                </TabBar>
            }
            actions={tab === "log" && log.length ? [{
                text: "Clear Log",
                variant: "critical-primary",
                onClick: () => { settings.store.log = []; }
            }] : []}
        >
            <div className={cl("edits")}>
                {tab === "log" && log.map(({ kind, id, name, time, changes }) => (
                    <Card key={`${time}-${id}`} defaultPadding={false} className={cl("editBody")}>
                        <div className={cl("editRow")}>
                            <Paragraph className={cl("editName")}>{name}</Paragraph>
                            <Paragraph size="sm" className={cl("description")}>
                                {kindLabels[kind]}, {new Date(time).toLocaleString()}
                            </Paragraph>
                        </div>
                        {changes.map(({ label, from, to }) => (
                            <div key={label} className={cl("editRow")}>
                                <Paragraph size="sm" className={cl("description")}>{label}</Paragraph>
                                <Paragraph size="sm" className={cl("editValue")}>{from ?? "Default"} to {to ?? "Default"}</Paragraph>
                            </div>
                        ))}
                    </Card>
                ))}
                {tab !== "log" && ids.map(id => <EditedItem key={`${tab}-${id}`} kind={tab} id={id} />)}
                {!(tab === "log" ? log : ids).length && <Paragraph className={cl("description")}>No edits.</Paragraph>}
            </div>
        </Modal>
    );
}

const SafeEditsModal = ErrorBoundary.wrap(EditsModal, { noop: false });

export function openEditsModal() {
    openModal(modalProps => <SafeEditsModal modalProps={modalProps} />);
}

export function PluginSettings() {
    return (
        <div className={cl("backup")}>
            <Button className={cl("shopButton")} onClick={openEditsModal}>View Edits</Button>
            <ImageBackup />
        </div>
    );
}
