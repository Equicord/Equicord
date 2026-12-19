/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// It really sucks when Vesktop patches break, because to fix them, we need to do a full app update, which is hundreds of MB.
// This is really inconvenient for users if we do it for individual broken patches.
// So instead, Vencord will now ship some patches for Vesktop, allowing us to hotfix issues

import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";

import { IS_UNSUPPORTED_VESKTOP_VERSION, isVesktopVersionAtLeast, showUnsupportedVesktopVersionModal } from "./supportHelper";

// Reporter ignores plugin targets, so we need to mock VesktopPatchGlobals, VesktopNative & Vesktop version for it to work

if (IS_REPORTER && !IS_VESKTOP && !IS_EQUIBOP) {
    window.VesktopPatchGlobals = new Proxy({
        getPlatformClass: () => "platform-web",
        getFilteredDevices: () => navigator.mediaDevices.enumerateDevices(),
        scaleEncodeToSinkWants: (encode: unknown) => encode,
    }, {
        get(target, prop) {
            return target[prop] || (() => { });
        }
    });

    window.VesktopNative = new Proxy({}, {
        get(target, prop) {
            return target[prop] ??= new Proxy(() => { }, {
                get(nested, nestedProp) {
                    return nested[nestedProp] || (() => { });
                }
            });
        }
    });
}

const hasExternalEquibopPatches = IS_EQUIBOP && (VesktopNative.app?.usesEquicordPatches === true || isVesktopVersionAtLeast("3.3.7"));

const equibopSettings = hasExternalEquibopPatches ? VesktopNative.settings.get() : null;

const equibopPlatform = (() => {
    if (!hasExternalEquibopPatches) return "unknown";
    const platform = (VesktopNative.app.getPlatformSpoofInfo?.()?.originalPlatform ?? navigator.platform ?? "").toLowerCase();
    if (platform.startsWith("win")) return "windows";
    if (platform.startsWith("mac") || platform.startsWith("darwin")) return "macos";
    if (platform.startsWith("linux")) return "linux";
    return "unknown";
})();

const isMac = equibopPlatform === "macos";
const isLinux = equibopPlatform === "linux";

export default definePlugin({
    name: "VesktopPatches",
    description: "Contains patches for Vesktop and Equibop",
    required: true,
    authors: [Devs.Ven],

    start() {
        if (IS_UNSUPPORTED_VESKTOP_VERSION) {
            showUnsupportedVesktopVersionModal();
        }
    },

    patches: [
        // RPC
        {
            find: ",setSystemTrayApplications",
            replacement: [
                {
                    // setObservedGamesCallback(detectableDB, callback, currentUserId) {
                    match: /setObservedGamesCallback\(\i,(\i)(?:,\i)*\)\{/,
                    replace: "$&return VesktopPatchGlobals.setObservedGamesCallback($1);",
                    predicate: () => isVesktopVersionAtLeast(IS_EQUIBOP ? "3.3.3" : "1.7.0")
                },
                {
                    match: /setGameDetection(Error)?Callback\(\i\)\{/g,
                    replace: "$&return;",
                    predicate: () => hasExternalEquibopPatches
                },
                // Called by overlay for running games. Will print an ugly error to the console due to missing native utils
                {
                    match: /((?:GetWindowFullscreenTypeByPid|GetWindowFullscreenTypeExtraByPid|GameDisplayModeIsGameSupported)\((?:\i,)*\i\)\{let\{\i:\i\}=)this\.getDiscordUtils\(\)/g,
                    replace: "$1{}",
                    predicate: () => hasExternalEquibopPatches
                }
            ]
        },
        // RunningGameStore has everything needed for RPC even on Web, it just has no native server for it. Re-enable support
        {
            find: 'displayName="RunningGameStore"',
            // The lock check throws on web and crashes the UI, so only enable detection if it can be patched too
            group: true,
            predicate: () => hasExternalEquibopPatches,
            replacement: [
                {
                    match: /if\((\i)\)(?=.+?canCollectExecutableFingerprintsForRunningGames\(\)\{return \1\})/,
                    replace: "if(true)"
                },
                // Function used by the Overlay and called for running games. The overlay causes a crash due to missing native utils
                // Return false to make the lock fail, which skips Overlay
                {
                    match: /acquireLock=\i=>\{/,
                    replace: "$&return false;"
                }
            ]
        },
        // Registered Games settings page
        {
            find: ".REGISTERED_GAMES_SIDEBAR_ITEM,{",
            predicate: () => hasExternalEquibopPatches,
            replacement: [
                {
                    match: /(\.REGISTERED_GAMES_SIDEBAR_ITEM,\{.{0,100}?usePredicate:)\i\.\i/,
                    replace: "$1()=>true"
                },
                {
                    match: /(\.getGamesSeen\(!1\)\.some\(.{0,30}?\)\)&&)\(0,\i\.\i\)\(\)/g,
                    replace: "$1true"
                }
            ]
        },

        // Window Methods
        {
            find: ",setSystemTrayApplications",
            predicate: () => hasExternalEquibopPatches,
            replacement: [
                {
                    match: /\i\.window\.(close|minimize|maximize)/g,
                    replace: "VesktopNative.win.$1"
                },
                {
                    match: /(focus(\(\i\)){).{0,150}?\.focus\(\i,\i\)/,
                    replace: "$1VesktopNative.win.focus$2"
                },
                {
                    match: /,getEnableHardwareAcceleration/,
                    replace: "$&:VesktopNative.app.getEnableHardwareAcceleration,_oldGetEnableHardwareAcceleration"
                }
            ]
        },

        // Devtools Fixes
        // Discord Web blocks the devtools key-bind on mac specifically, disable that
        {
            find: '"mod+alt+i"',
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /"discord\.com"===location\.host/,
                replace: "false"
            }
        },
        // Discord Web uses an incredibly broken devtools detector with false positives.
        // They "hide" (aka remove from storage) your token if it "detects" open devtools.
        // Due to the false positives, this leads to random logouts.
        // Patch their devtools detection to use proper Electron APIs instead to fix the false positives
        {
            find: ".setDevtoolsCallbacks(",
            group: true,
            predicate: () => hasExternalEquibopPatches,
            replacement: [
                {
                    match: /if\(null!=(\i)\)(?=.{0,50}\1\.window\.setDevtoolsCallbacks)/,
                    replace: "if(true)"
                },
                {
                    match: /\b\i\.window\.setDevtoolsCallbacks/g,
                    replace: "VesktopNative.win.setDevtoolsCallbacks"
                }
            ]
        },

        // Enable Notifications by Default
        {
            find: '"NotificationSettingsStore',
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /\.isPlatformEmbedded(?=\?\i\.\i\.ALL)/g,
                replace: "$&||true"
            }
        },

        // Hide Download Apps Button
        {
            find: '"app-download-button"',
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /return(?=.{0,50}id:"app-download-button")/,
                replace: "return null;return"
            }
        },

        // Hide Switch Device Modal for virtual screen share audio
        {
            find: "lastOutputSystemDevice.justChanged",
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /\.getState\(\)\.neverShowModal(?=.{0,50}?(\i)\.lastDeviceConnected)/,
                replace: "$& || VesktopPatchGlobals.shouldIgnoreDevice($1)"
            }
        },

        // Hide Venmic Input
        {
            find: 'setSinkId"in',
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /navigator\.mediaDevices\.enumerateDevices\(\)/,
                replace: "VesktopPatchGlobals.getFilteredDevices()"
            }
        },

        // Global Keybinds
        {
            find: ".PTT_NO_KEYBIND_WARNING]:{predicate:",
            predicate: () => hasExternalEquibopPatches,
            replacement: [
                {
                    match: /\.PTT_NO_KEYBIND_WARNING\]:\{predicate:\(\)=>/,
                    replace: "$&!VesktopPatchGlobals.hasPushToTalkBind()&&"
                },
                {
                    match: /STATUS_PAGE_SCHEDULED_MAINTENANCE_ACK:(\i),/,
                    replace: "$&VESKTOP_PTT_KEYBIND_CHANGED:$1,"
                }
            ]
        },
        {
            find: "#{intl::KEYBIND_IN_BROSWER_NOTICE}",
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /:(.{0,10}jsx.{0,50}message:.{0,100}#{intl::KEYBIND_IN_BROSWER_NOTICE})/,
                replace: ":true?VesktopPatchGlobals.renderKeybindsButton():$1"
            }
        },
        // Push to talk in Voice & Video settings
        {
            find: '"PTT Limited Modal"',
            predicate: () => hasExternalEquibopPatches,
            replacement: [
                // Don't warn that push to talk only works while focused
                {
                    match: /(===\i\.\i\.PUSH_TO_TALK&&)\i(?=&&.{0,400}"PTT Limited Modal")/,
                    replace: "$1false"
                },
                // Use the normal title instead of "Push-to-talk (Limited)"
                {
                    match: /(VOICE_PUSH_TO_TALK_SETTING,\{useTitle:function\(\)\{return )\i\.\i(?=\?)/,
                    replace: "$1true"
                },
                // Remove the subtitle telling you to download the desktop app
                {
                    match: /(?<=useSubtitle:function\(\)\{.{0,120}if\()!\i\.\i&&/,
                    replace: "false&&"
                },
                // Replace Discord's in-app recorder with our keybind settings
                {
                    match: /(VOICE_PUSH_TO_TALK_KEYBIND_SETTING,.+?layout:"horizontal-responsive",children:)\(0,\i\.jsxs\)\("div",\{className:\i\.\i,children:\[.+?\(0,\i\.jsx\)\(\i,\{shortcut:\i\}\)\]\}\)/,
                    replace: "$1VesktopPatchGlobals.renderKeybindsButton()"
                }
            ]
        },

        // Platform Class
        {
            find: "platform-web",
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: '"platform-web"',
                replace: "VesktopPatchGlobals.getPlatformClass()"
            }
        },

        // Popout Title Bar
        // Popout windows are frameless when not using the native title bar, so make Discord render its own title bar in them
        {
            find: '"Missing guestWindow reference"',
            predicate: () => hasExternalEquibopPatches && !equibopSettings?.nativeTitleBar,
            replacement: {
                match: /(\{withTitleBar:(\i),isFullScreen:\i\}=\i;return \2&&)\i\.isPlatformEmbedded/,
                replace: "$1true"
            }
        },

        // Windows Title Bar
        // https://github.com/Equicord/Equicord/blob/978d331602cf39226a3598164afba46dcdda91bb/src/equicordplugins/equicordHelper/index.tsx#L78
        {
            find: ".USE_OSX_NATIVE_TRAFFIC_LIGHTS",
            noWarn: true,
            predicate: () => hasExternalEquibopPatches && !isMac && !equibopSettings?.nativeTitleBar,
            replacement: [
                {
                    match: /case \i\.\i\.WINDOWS:/,
                    replace: 'case "WEB":'
                }
            ]
        },
        // Visual Refresh
        // https://github.com/Equicord/Equicord/blob/978d331602cf39226a3598164afba46dcdda91bb/src/equicordplugins/equicordHelper/index.tsx#L86

        {
            find: '"refresh-title-bar-small"',
            noWarn: true,
            predicate: () => hasExternalEquibopPatches && !isMac && !equibopSettings?.nativeTitleBar,
            replacement: [
                {
                    match: /\i===\i\.\i\.WINDOWS/g,
                    replace: "true"
                },
                {
                    match: /\i===\i\.\i\.WEB/g,
                    replace: "false"
                }
            ]
        },

        // Screen Share Fixes
        {
            // Web MediaEngine connection
            find: "BaseWebRTCConnection.updateVideoQuality",
            predicate: () => hasExternalEquibopPatches,
            replacement: [
                {
                    // Discord derives quality from the track's constraints, ignoring frame rate and using a fixed bitrate
                    match: /(setDesktopInput=(\i)=>\{if\(null!=\2\)\{)let.{0,350}?this\.videoQualityManager\.setGoliveQuality\(\{encode:\i,capture:\i,bitrateMax:\i\}\)/,
                    replace: "$1VesktopPatchGlobals.applyStreamQuality(this,$2.stream.getVideoTracks()[0])"
                },
                {
                    // Changing quality of an ongoing stream, e.g. via the Stream Settings context menu
                    match: /((\i)=this\.desktopInputPool\.get\((\i)\.desktopDescription\.id\);if\(null==\2\))return;/,
                    replace: "$1return VesktopPatchGlobals.updateOngoingStream(this,$3);"
                }
            ]
        },
        {
            // Video quality manager
            // https://github.com/Equicord/Equicord/blob/978d331602cf39226a3598164afba46dcdda91bb/src/plugins/webScreenShare.browser/index.tsx#L336
            find: "getDefaultGoliveQuality(){",
            noWarn: true,
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                // When viewers want a smaller resolution, Discord lowers the bitrate but keeps encoding at the full
                // resolution. Lower the encode resolution too, like the native client does
                match: /(getGoliveQuality\(\i,(\i)\)\{.+?return new \i\(\{encode:)this\.goliveMaxQuality\.encode/,
                replace: "$1VesktopPatchGlobals.scaleEncodeToSinkWants(this.goliveMaxQuality.encode,$2)"
            }
        },
        {
            // Stereo stream audio (sending and receiving) and a higher audio bitrate are behind an experiment
            // Force enable it
            find: 'push("web_screen_share_audio")',
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /\i\.getConfig\(\{location:"RTCConnection"\}\)\.enabled(?=&&\i\.push\("web_screen_share_audio"\))/,
                replace: "true"
            }
        },
        {
            // Stream context menu. The Stream Settings submenu is only shown in the native client
            // https://github.com/Equicord/Equicord/blob/978d331602cf39226a3598164afba46dcdda91bb/src/plugins/webScreenShare.browser/index.tsx#L346
            find: '"stream-settings-audio-enable"',
            noWarm: true,
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /\i\.isPlatformEmbedded(?=\?\(0,\i\.jsx\)\(\i\.\i,\{id:"stream-settings")/,
                replace: "true"
            }
        },

        // Spellcheck
        {
            find: ".enableSpellCheck",
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                // if (settings?.enableSpellCheck && isDesktop) { DiscordNative.onSpellcheck(openMenu(props)) } else { e.preventDefault(); openMenu(props) }
                match: /else .{0,20}?(\i)\.preventDefault\(\),(\i\(\i\))(?<=(\i)\??\.enableSpellCheck.+?)/,
                replace: "else VesktopPatchGlobals.onSlateContext($1, $3?.enableSpellCheck, () => $2)"
            }
        },

        // Streamer Mode
        {
            find: ".STREAMING_AUTO_STREAMER_MODE,{",
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                // remove if (platformEmbedded) check from streamer mode toggle
                match: /(?<=\.STREAMING_AUTO_STREAMER_MODE,\{.{0,300}?usePredicate:.{0,20}return )\i\.\i(?=\})/g,
                replace: "true"
            }
        },

        // Taskbar Flash
        {
            find: ".flashFrame(!0)",
            predicate: () => hasExternalEquibopPatches,
            replacement: {
                match: /(\i)&&\i\.\i\.taskbarFlash&&\i\.\i\.flashFrame\(!0\)/,
                replace: "VesktopPatchGlobals.flashFrame()"
            }
        },

        // VA-API H264
        {
            find: '"Encoded transforms not supported"',
            predicate: () => hasExternalEquibopPatches && isLinux && !!equibopSettings?.hardwareVideoEncoding,
            group: true,
            replacement: [
                {
                    match: /(setupEncryptionWorker\(\)\{let \i=)new Worker\(/,
                    replace: "$1VesktopPatchGlobals.createEncryptionWorker("
                },
                {
                    match: /(this\.setupEncodedTransforms\((\i)\.sender,\i\.ENCRYPT)\)/,
                    replace: '$1,$2.receiver?.track?.kind==="video")'
                },
                {
                    match: /(setupEncodedTransforms\(\i,\i)\)(\{.{0,160}?new RTCRtpScriptTransform\(this\.encryptionWorker,\{)operation:/,
                    replace: "$1,vesktopVideoSender)$2vesktopVideoSender,operation:"
                }
            ]
        }
    ]
});
