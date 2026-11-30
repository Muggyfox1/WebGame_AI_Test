export function isFullscreenSupported(element, documentRef = globalThis.document) {
    return Boolean(element?.requestFullscreen && documentRef?.exitFullscreen);
}

export function isFullscreen(element, documentRef = globalThis.document) {
    return documentRef?.fullscreenElement === element;
}

export async function toggleFullscreen(element, documentRef = globalThis.document) {
    if (!isFullscreenSupported(element, documentRef)) {
        return { ok: false, state: 'unsupported' };
    }
    if (isFullscreen(element, documentRef)) {
        await documentRef.exitFullscreen();
        return { ok: true, state: 'windowed' };
    }
    await element.requestFullscreen();
    return { ok: true, state: 'fullscreen' };
}
