/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./style.css";

import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Heading } from "@components/Heading";
import { DeleteIcon } from "@components/Icons";
import { useSettingState } from "@components/settings/tabs/plugins/components/Common";
import { Devs } from "@utils/constants";
import { classNameFactory } from "@utils/css";
import { makeLazy } from "@utils/lazy";
import definePlugin, { makeRange, OptionType, PluginSettingComponentProps } from "@utils/types";
import type { Role } from "@vencord/discord-types";
import { ColorPicker, TextInput } from "@webpack/common";

const cl = classNameFactory("vc-role-color-palette-");

const HEX_COLOR = /^#[\da-f]{6}$/i;
const LIGHTNESS_WEIGHT = 0.2;

function PaletteSetting({ setValue, option }: PluginSettingComponentProps) {
    const [colors, setColors] = useSettingState<string[]>(settings.plain.colors ?? option.default);

    function update(newColors: string[]) {
        setColors(newColors);
        setValue(newColors);
    }

    return (
        <section>
            <Heading>Palette</Heading>
            <div className={cl("grid")}>
                {colors.map((color, i) => (
                    <div key={i} className={cl("row")}>
                        <div className={cl("swatch")}>
                            <ColorPicker
                                color={HEX_COLOR.test(color) ? parseInt(color.slice(1), 16) : 0}
                                onChange={value => update(colors.with(i, "#" + (value ?? 0).toString(16).padStart(6, "0")))}
                            />
                        </div>
                        <TextInput
                            value={color}
                            placeholder="#cba6f7"
                            maxLength={7}
                            error={HEX_COLOR.test(color) ? undefined : "Enter a hex color like #cba6f7."}
                            onChange={value => update(colors.with(i, value))}
                        />
                        <Button
                            variant="secondary"
                            size="iconOnly"
                            aria-label="Remove Color"
                            onClick={() => update(colors.toSpliced(i, 1))}
                        >
                            <DeleteIcon width={18} height={18} />
                        </Button>
                    </div>
                ))}
            </div>
            <Button variant="secondary" size="small" onClick={() => update([...colors, "#ffffff"])}>Add Color</Button>
        </section>
    );
}

const settings = definePluginSettings({
    usePalette: {
        type: OptionType.BOOLEAN,
        description: "Replace role colors with the closest color in your palette. Turn off to limit their saturation and brightness instead.",
        default: true,
        restartNeeded: true
    },
    colors: {
        type: OptionType.COMPONENT,
        component: PaletteSetting,
        default: [
            "#f5e0dc", "#f2cdcd", "#f5c2e7", "#cba6f7", "#f38ba8", "#eba0ac", "#fab387", "#f9e2af",
            "#a6e3a1", "#94e2d5", "#89dceb", "#74c7ec", "#89b4fa", "#b4befe", "#cdd6f4", "#a6adc8"
        ],
        restartNeeded: true
    },
    minSaturation: {
        type: OptionType.SLIDER,
        description: "Lowest saturation allowed. Gray roles stay gray.",
        markers: makeRange(0, 100, 10),
        default: 0,
        stickToMarkers: false,
        restartNeeded: true
    },
    maxSaturation: {
        type: OptionType.SLIDER,
        description: "Highest saturation allowed.",
        markers: makeRange(0, 100, 10),
        default: 60,
        stickToMarkers: false,
        restartNeeded: true
    },
    minBrightness: {
        type: OptionType.SLIDER,
        description: "Lowest brightness allowed.",
        markers: makeRange(0, 100, 10),
        default: 80,
        stickToMarkers: false,
        restartNeeded: true
    },
    maxBrightness: {
        type: OptionType.SLIDER,
        description: "Highest brightness allowed.",
        markers: makeRange(0, 100, 10),
        default: 100,
        stickToMarkers: false,
        restartNeeded: true
    }
}, {
    colors: { hidden() { return !this.store.usePalette; } },
    minSaturation: { hidden() { return this.store.usePalette; } },
    maxSaturation: { hidden() { return this.store.usePalette; } },
    minBrightness: { hidden() { return this.store.usePalette; } },
    maxBrightness: { hidden() { return this.store.usePalette; } }
});

function toRgb(hex: string) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function toWeightedOklab(hex: string) {
    const [r, g, b] = toRgb(hex).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

    return [
        LIGHTNESS_WEIGHT * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s),
        1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    ];
}

const getPalette = makeLazy(() =>
    settings.store.colors.filter(hex => HEX_COLOR.test(hex)).map(hex => ({ hex, lab: toWeightedOklab(hex) }))
);

function recolor(color: string) {
    const { usePalette, minSaturation, maxSaturation, minBrightness, maxBrightness } = settings.store;

    if (usePalette) {
        const lab = toWeightedOklab(color);
        let closest = color;
        let closestDistance = Infinity;

        for (const entry of getPalette()) {
            const distance = Math.hypot(...entry.lab.map((c, i) => c - lab[i]));
            if (distance < closestDistance) {
                closest = entry.hex;
                closestDistance = distance;
            }
        }

        return closest;
    }

    const rgb = toRgb(color);
    const max = Math.max(...rgb);
    const delta = max - Math.min(...rgb);
    const saturation = delta && Math.min(Math.max(delta / max, minSaturation / 100), maxSaturation / 100);
    const brightness = Math.min(Math.max(max, minBrightness / 100), maxBrightness / 100);

    return "#" + rgb
        .map(c => brightness * (1 - (delta && saturation * (max - c) / delta)))
        .map(c => Math.round(c * 255).toString(16).padStart(2, "0"))
        .join("");
}

export default definePlugin({
    name: "RoleColorPalette",
    description: "Restrict role colors to your own palette or a readable range.",
    tags: ["Roles", "Appearance", "Accessibility"],
    searchTerms: ["catppuccin", "contrast", "readable", "hsv"],
    authors: [Devs.thororen],
    settings,

    patches: [
        {
            find: ".unicode_emoji,flags:",
            replacement: {
                match: /(?<=\(0,\i\.\i\)\(\i\.\i,)\i(?=\)\})/,
                replace: "$self.recolorRole($&)"
            }
        },
        {
            find: ".ROLE_MENTION)",
            replacement: [
                {
                    match: /(?<=color:\i\?)(\i)\.color(?=:null,roleColors:)/,
                    replace: "parseInt($1.colorString.slice(1),16)"
                },
                {
                    match: /(?<=\{color:)\(0,\i\.\i\)\((\i)\.color\)(?=,colors:)/,
                    replace: "$1.colorString"
                }
            ]
        },
        {
            find: '"text":"locked"',
            replacement: {
                match: /(?<=color:\i\?)(\i)\.color(?=:null,roleColors:)/,
                replace: "parseInt($1.colorString.slice(1),16)"
            }
        }
    ],

    recolorRole(role: Role): Role {
        if (!role.color || !role.colorString) return role;

        const { primaryColor, secondaryColor, tertiaryColor } = role.colorStrings ?? {};

        return {
            ...role,
            colorString: recolor(role.colorString),
            colorStrings: role.colorStrings && {
                primaryColor: primaryColor && recolor(primaryColor),
                secondaryColor: secondaryColor && recolor(secondaryColor),
                tertiaryColor: tertiaryColor && recolor(tertiaryColor)
            }
        };
    }
});
