export default class Engine {
    constructor() {
        this.gameData = null;
        this.isRunning = false;
        this.lastFrameTime = 0;
        console.log('Engine initialized');
    }

    loadGameData(data) {
        this.gameData = {
            playerName: data.playerName || 'Player',
            score: typeof data.score === 'number' ? data.score : 0,
            level: typeof data.level === 'number' ? data.level : 1,
            raw: data,
        };

        console.log('Game data loaded:', this.gameData);
    }

    start() {
        if (!this.gameData) {
            console.warn('Engine start prevented: no game data loaded.');
            return;
        }

        if (this.isRunning) {
            console.log('Engine already running.');
            return;
        }

        this.isRunning = true;
        this.lastFrameTime = performance.now();
        this._runLoop();

        console.log('Engine started');
    }

    _runLoop() {
        if (!this.isRunning) {
            return;
        }

        requestAnimationFrame((timestamp) => {
            const deltaTime = timestamp - this.lastFrameTime;
            this.lastFrameTime = timestamp;
            this.update(deltaTime);
            this._runLoop();
        });
    }

    update(deltaTime) {
        if (!this.gameData) {
            return;
        }

        this.gameData.score += Math.round(deltaTime * 0.01);
        console.log(`Running ${this.gameData.playerName} - Level ${this.gameData.level} - Score ${this.gameData.score}`);
    }
}
