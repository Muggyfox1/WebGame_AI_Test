export function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

export function logToElement(element, message) {
    if (!element) {
        console.log(message);
        return;
    }

    const entry = document.createElement('div');
    entry.textContent = message;
    element.appendChild(entry);
}

export function formatScore(score) {
    return `Score: ${score}`;
}
