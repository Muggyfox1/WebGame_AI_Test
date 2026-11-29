function hasRequiredFlags(worldFlags, requiredFlags = []) {
    return requiredFlags.every((flag) => worldFlags[flag]);
}

export function findNearbyInteractable(interactables, player, facing) {
    const direction = facing === 'left' ? -1 : 1;
    const playerX = player.x + player.width / 2;
    const playerY = player.y + player.height / 2;
    return (interactables || [])
        .map((item) => {
            const deltaX = item.x + item.width / 2 - playerX;
            const deltaY = item.y + item.height / 2 - playerY;
            return {
                item,
                distance: Math.hypot(deltaX, deltaY),
                isFacing: deltaX === 0 || Math.sign(deltaX) === direction
            };
        })
        .filter(({ item, distance, isFacing }) =>
            isFacing && distance <= Number(item.interactionRange ?? 64))
        .sort((first, second) => first.distance - second.distance)[0]?.item ?? null;
}

export function resolveInteractableMessage(interactable, runtimeSaveData, actionHandlers = {}) {
    if (interactable.requiresFlag && !runtimeSaveData.worldFlags[interactable.requiresFlag]) {
        return {
            handled: false,
            statusMessage: interactable.lockedMessage || `${interactable.name || 'This terminal'} is locked.`
        };
    }
    let statusMessage = interactable.message;
    for (const action of interactable.actions || []) {
        if (action.type === 'setWorldFlag') {
            runtimeSaveData.worldFlags[action.flagId] = action.value ?? true;
        } else if (action.type === 'showMessage') {
            statusMessage = action.message;
        } else if (typeof actionHandlers[action.type] === 'function') {
            const result = actionHandlers[action.type](action) || {};
            if (typeof result.statusMessage === 'string' && result.statusMessage.trim()) {
                statusMessage = result.statusMessage;
            }
            if (result.handled === false) {
                return { handled: false, statusMessage };
            }
        }
    }
    const availableHint = (interactable.hints || [])
        .filter((hint) => hasRequiredFlags(runtimeSaveData.worldFlags, hint.requiresFlags))
        .at(-1);
    if (availableHint) statusMessage = availableHint.message;
    return { handled: true, statusMessage };
}

export function activateUpgradeStation(upgradeStation, runtimeSaveData) {
    if (upgradeStation.requiresFlag
        && !runtimeSaveData.worldFlags[upgradeStation.requiresFlag]) {
        return {
            activated: false,
            statusMessage: `${upgradeStation.name || 'Upgrade station'} is inactive. Find ${upgradeStation.requiresFlag}.`
        };
    }
    const alreadyOwned = Boolean(runtimeSaveData.abilities[upgradeStation.abilityId]);
    runtimeSaveData.abilities[upgradeStation.abilityId] = true;
    if (upgradeStation.tutorialFlag) {
        runtimeSaveData.worldFlags[upgradeStation.tutorialFlag] = true;
    }
    upgradeStation.active = true;
    return {
        activated: true,
        statusMessage: alreadyOwned
            ? `${upgradeStation.name || 'Upgrade station'}: upgrade already acquired.`
            : upgradeStation.tutorialMessage
                || `${upgradeStation.name || upgradeStation.abilityId} acquired!`
    };
}
