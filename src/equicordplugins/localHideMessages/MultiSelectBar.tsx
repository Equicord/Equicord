/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { React, ReactDOM, useEffect, useState } from "@webpack/common";

import { openHiddenManagerModal } from "./HiddenManagerModal";
import { hideController } from "./hideStore";

export function MultiSelectOverlay() {
    const [, setTick] = useState(0);

    useEffect(() => {
        return hideController.subscribe(() => setTick(t => t + 1));
    }, []);

    if (!hideController.isSelectMode()) return null;

    const selectedCount = hideController.getSelectedCount();
    const hiddenCount = hideController.getHiddenCount();

    const toolbar = (
        <div
            className="hm-float-bar"
            onClick={e => e.stopPropagation()}
        >
            <div className="hm-float-info">
                <span className="hm-float-dot" />
                <span className="hm-float-title">LocalHideMessages</span>
                <span className="hm-float-count">{selectedCount} selected</span>
                <span className="hm-float-hint">Click messages â€¢ Shift+Click for range â€¢ Esc to exit</span>
            </div>

            <div className="hm-float-actions">
                <button
                    type="button"
                    className="hm-btn"
                    onClick={() => hideController.selectAllInCurrentChat()}
                >
                    Select Loaded
                </button>
                <button
                    type="button"
                    className="hm-btn"
                    disabled={selectedCount === 0}
                    onClick={() => hideController.clearSelection()}
                >
                    Clear
                </button>
                <button
                    type="button"
                    className="hm-btn"
                    onClick={() => openHiddenManagerModal()}
                >
                    Hidden ({hiddenCount})
                </button>
                <button
                    type="button"
                    className="hm-btn danger"
                    disabled={selectedCount === 0}
                    onClick={() => hideController.hideSelectedMessages()}
                >
                    Hide Selected ({selectedCount})
                </button>
                <button
                    type="button"
                    className="hm-btn"
                    onClick={() => hideController.setSelectMode(false)}
                >
                    Done
                </button>
            </div>
        </div>
    );

    return ReactDOM.createPortal(toolbar, document.body);
}
