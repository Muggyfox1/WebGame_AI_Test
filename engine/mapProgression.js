export function buildProgressionSummary(runtimeSaveData, health, maxHealth) {
    const abilities = Object.entries(runtimeSaveData?.abilities ?? {})
        .filter(([, unlocked]) => Boolean(unlocked))
        .map(([id]) => id);
    const milestones = Object.entries(runtimeSaveData?.worldFlags ?? {})
        .filter(([, complete]) => Boolean(complete))
        .map(([id]) => id);
    return {
        abilities,
        milestones,
        health: { current: health, maximum: maxHealth },
        visitedRooms: runtimeSaveData?.visitedScenes?.length ?? 0
    };
}

function roomIsConnectedToVisited(scene, projectData, runtimeSaveData, discovered) {
    return projectData.scenes.some((visitedScene) => discovered.has(visitedScene.id)
        && ((visitedScene.level.entities.doors || []).some((door) =>
            door.targetSceneId === scene.id
            && (!door.hiddenUntilFlag || runtimeSaveData?.worldFlags?.[door.hiddenUntilFlag]))
            || (visitedScene.transitions || []).some((transition) => transition.action.sceneId === scene.id)));
}

export function buildRoomMap(projectData, runtimeSaveData, currentSceneId) {
    const discovered = new Set(runtimeSaveData?.visitedScenes ?? []);
    const rooms = projectData.scenes.map((scene) => {
        const isVisited = discovered.has(scene.id);
        const isRevealed = isVisited || roomIsConnectedToVisited(scene, projectData, runtimeSaveData, discovered);
        return {
            id: scene.id,
            name: isRevealed ? scene.name : 'Unexplored',
            isCurrent: scene.id === currentSceneId,
            isVisited,
            isRevealed,
            markers: runtimeSaveData?.mapMarkers?.[scene.id] || []
        };
    }).filter((room) => room.isRevealed);
    const connections = [];
    projectData.scenes.filter((scene) => discovered.has(scene.id)).forEach((scene) => {
        const targets = [
            ...(scene.level.entities.doors || [])
                .filter((door) => !door.hiddenUntilFlag || runtimeSaveData?.worldFlags?.[door.hiddenUntilFlag])
                .map((door) => door.targetSceneId),
            ...(scene.transitions || []).map((transition) => transition.action.sceneId)
        ];
        targets.filter((sceneId) => projectData.scenes.some((candidate) => candidate.id === sceneId))
            .forEach((sceneId) => {
                connections.push({ source: scene.id, target: sceneId });
            });
    });
    return { rooms, connections };
}

export function addMapMarkerToSave(projectData, runtimeSaveData, sceneId, marker) {
    const scene = projectData?.scenes.find((item) => item.id === sceneId);
    if (!scene) throw new Error(`Cannot mark unknown scene "${sceneId}".`);
    if (!runtimeSaveData.visitedScenes.includes(sceneId)) {
        throw new Error('Map markers can only be placed in visited rooms.');
    }
    const { x, y, label = 'Marker' } = marker || {};
    if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))
        || Number(x) < 0 || Number(y) < 0
        || Number(x) > scene.level.viewport.width || Number(y) > scene.level.viewport.height
        || typeof label !== 'string' || !label.trim()) {
        throw new Error('Map marker requires a label and coordinates inside the room.');
    }
    const markers = runtimeSaveData.mapMarkers[sceneId] || [];
    markers.push({ x: Number(x), y: Number(y), label: label.trim() });
    runtimeSaveData.mapMarkers[sceneId] = markers;
    return markers.at(-1);
}
