/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ExpandableSection } from "@components/ExpandableCard";
import { Span } from "@components/Span";
import { classNameFactory } from "@utils/css";
import { User } from "@vencord/discord-types";
import { IconUtils, lodash, RelationshipStore, useCallback, useMemo, UserStore, useStateFromStores } from "@webpack/common";

import { settings } from "./index";
import { SoundOverrideComponent } from "./SoundOverrideComponent";
import { makeEmptyOverride, soundTypes } from "./types";

const cl = classNameFactory("vc-custom-sounds-");
const ringtone = soundTypes.find(type => type.id === "call_ringing");

function UserSounds({ user }: { user: User; }) {
    const { id } = user;
    const override = useMemo(() => ({ ...makeEmptyOverride(), ...settings.store.userRingtones[id] }), [id]);
    const renderContent = useCallback(() => (
        <SoundOverrideComponent
            type={{ ...ringtone, id: `call_ringing:${id}`, name: "Call Ringing" }}
            override={override}
            onChange={async () => { settings.store.userRingtones[id] = { ...override }; }}
        />
    ), [id, override]);

    return (
        <ExpandableSection className={cl("user")} renderContent={renderContent}>
            <div className={cl("user-header")}>
                <img className={cl("avatar")} src={IconUtils.getUserAvatarURL(user, false, 24)} alt="" loading="lazy" />
                <Span size="md" weight="medium">{user.globalName ?? user.username}</Span>
            </div>
        </ExpandableSection>
    );
}

export function UserRingtones({ query }: { query: string; }) {
    const friendIds = useStateFromStores([RelationshipStore], () => RelationshipStore.getFriendIDs(), [], lodash.isEqual);

    const users = friendIds
        .map(id => UserStore.getUser(id))
        .filter(user => user && `${user.globalName ?? ""} ${user.username}`.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => (a.globalName ?? a.username).localeCompare(b.globalName ?? b.username));

    return (
        <div className={cl("users")}>
            {users.map(user => <UserSounds key={user.id} user={user} />)}
        </div>
    );
}
