import { normalizeRuntimeSaveData } from '../shared/projectSchema.js';

export function recordSceneState(runtimeSaveData, currentSceneId, currentEntryPointId, playerPosition, gameData) {
    if (!runtimeSaveData || !currentSceneId || !gameData) return;
    const sceneState = runtimeSaveData.sceneStates[currentSceneId] || { flags: {} };
    runtimeSaveData.sceneStates[currentSceneId] = {
        ...sceneState,
        entryPointId: currentEntryPointId,
        playerPosition: { ...playerPosition }
    };
}

export function updateSaveLocation(runtimeSaveData, currentSceneId, entryPointId, playerPosition) {
    if (!runtimeSaveData) return;
    runtimeSaveData.currentSceneId = currentSceneId;
    runtimeSaveData.entryPointId = entryPointId;
    runtimeSaveData.playerPosition = { ...playerPosition };
}

export function createNormalizedSaveData({
    runtimeSaveData,
    projectData,
    currentSceneId,
    currentEntryPointId,
    playerPosition,
    health,
    maxHealth,
    gameData
}) {
    if (!projectData || !gameData) throw new Error('Load a project before saving progress.');
    recordSceneState(runtimeSaveData, currentSceneId, currentEntryPointId, playerPosition, gameData);
    runtimeSaveData.currentSceneId = currentSceneId;
    runtimeSaveData.entryPointId = currentEntryPointId;
    runtimeSaveData.playerPosition = { ...playerPosition };
    runtimeSaveData.health = health;
    runtimeSaveData.maxHealth = maxHealth;
    return normalizeRuntimeSaveData(runtimeSaveData, projectData);
}

export function readSaveFromStorage(storage, saveKeyPrefix, projectId) {
    const raw = storage.getItem(`${saveKeyPrefix}${projectId}`);
    if (!raw) throw new Error('No saved progress was found for this project.');
    return JSON.parse(raw);
}
