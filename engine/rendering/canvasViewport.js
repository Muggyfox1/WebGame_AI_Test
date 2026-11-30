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

export function getCanvasDisplaySize(logicalSize, availableSize) {
    const logicalWidth = Number(logicalSize?.width) || 0;
    const logicalHeight = Number(logicalSize?.height) || 0;
    const availableWidth = Number(availableSize?.width) || 0;
    const availableHeight = Number(availableSize?.height) || 0;
    if (logicalWidth <= 0 || logicalHeight <= 0 || availableWidth <= 0 || availableHeight <= 0) {
        return { width: 0, height: 0, scale: 0 };
    }
    const scale = Math.min(availableWidth / logicalWidth, availableHeight / logicalHeight);
    return {
        width: Math.floor(logicalWidth * scale),
        height: Math.floor(logicalHeight * scale),
        scale
    };
}
