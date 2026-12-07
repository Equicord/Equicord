/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Span } from "@components/Span";
import { Text } from "@components/Text";
import { Native } from "@equicordplugins/songSpotlight.desktop/service";
import {
    OverlayClasses,
    ProfileCardClasses,
    ProfileCardContainerClasses,
    Spinner,
} from "@equicordplugins/songSpotlight.desktop/ui/common";
import { RenderSongInfo } from "@song-spotlight/api/handlers";
import { UserData } from "@song-spotlight/api/structs";
import { sid } from "@song-spotlight/api/util";
import { classes } from "@utils/misc";
import { User } from "@vencord/discord-types";
import {
    openUserProfileModal,
    SelectedChannelStore,
    SelectedGuildStore,
    useEffect,
    useMemo,
    UserStore,
    useState,
} from "@webpack/common";

interface CollapsedProfileSongsProps {
    data?: UserData;
    user: User;
    isSideBar: boolean;
}

export default function CollapsedProfileSongs({ data, user, isSideBar }: CollapsedProfileSongsProps) {
    const [renders, setRenders] = useState(new Map<string, RenderSongInfo>());
    const previews = useMemo(() => data?.slice(0, 4), [data]);
    const userId = user?.id;

    useEffect(() => {
        setRenders(new Map());
        if (!previews) return;

        for (const song of previews) {
            Native.renderSong(song)
                .catch(() => null)
                .then(info => {
                    if (!info) return;
                    setRenders(renders => new Map(renders).set(sid(song), info));
                });
        }
    }, [previews]);

    return (
        <section className={ProfileCardClasses.container}>
            <ul className={ProfileCardClasses.cardsList} tabIndex={-1}>
                <li className={ProfileCardClasses.firstCardContainer}>
                    <div
                        className={ProfileCardContainerClasses.breadcrumb}
                        aria-label="Song Spotlight"
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                            const user = UserStore.getUser(userId);
                            if (!user) return;

                            const guildId = SelectedGuildStore.getGuildId();
                            openUserProfileModal({
                                userId,
                                guildId,
                                channelId: SelectedChannelStore.getChannelId(),
                                sourceAnalyticsLocations: [
                                    "username",
                                    "user profile popout",
                                ],
                                tabSection: "SONG_SPOTLIGHT",
                            });
                        }}
                    >
                        <div className={classes(OverlayClasses.overlay, ProfileCardContainerClasses.innerContainer, ProfileCardClasses.card)}>
                            <Text size={isSideBar ? "sm" : "xs"} weight="medium">Song Spotlight</Text>
                            <div className={ProfileCardContainerClasses.icons}>
                                {previews && data
                                    ? previews.map((song, i) => {
                                        const render = renders.get(sid(song));
                                        const showCount = i === 3 && data.length > 4;

                                        return (
                                            <div className={ProfileCardContainerClasses.icon} key={i}>
                                                {render?.thumbnailUrl && (
                                                    <img
                                                        src={render.thumbnailUrl}
                                                        alt={render.label}
                                                        className={classes(showCount && ProfileCardContainerClasses.displayCount)}
                                                    />
                                                )}
                                                {showCount && (
                                                    <div className={ProfileCardContainerClasses.displayCountText}>
                                                        <Span className={ProfileCardContainerClasses.displayCountTextColor} size="xs" weight="medium" defaultColor={false}>
                                                            +{data.length - 3}
                                                        </Span>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })
                                    : <Spinner type={Spinner.Type.SPINNING_CIRCLE} />}
                            </div>
                        </div>
                    </div>
                </li>
            </ul>
        </section>
    );
}
