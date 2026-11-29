export function getCanvasView(gameData, controllerMode) {
    if (!gameData) return null;
    return controllerMode === 'platformer'
        ? (gameData.camera || gameData.viewport)
        : gameData.viewport;
}

export function syncCanvasSize(canvas, gameData, controllerMode) {
    if (!canvas) return null;
    const view = getCanvasView(gameData, controllerMode);
    if (view) {
        canvas.width = view.width;
        canvas.height = view.height;
    }
    return canvas.getContext('2d');
}
