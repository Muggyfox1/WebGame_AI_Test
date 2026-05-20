export default class GameData {
    constructor() {
        this.playerName = 'Player';
        this.score = 0;
        this.level = 1;
        this.levels = [];
    }

    reset() {
        this.playerName = 'Player';
        this.score = 0;
        this.level = 1;
        this.levels = [];
    }

    toJSON() {
        return {
            playerName: this.playerName,
            score: this.score,
            level: this.level,
            levels: this.levels,
        };
    }
}

export class LevelData {
    constructor(levelNumber = 1, difficulty = 'normal', map = {}, enemies = []) {
        this.levelNumber = levelNumber;
        this.difficulty = difficulty;
        this.map = map;
        this.enemies = enemies;
        this.isComplete = false;
        this.timeLimit = null;
    }

    reset() {
        this.isComplete = false;
    }

    complete() {
        this.isComplete = true;
    }

    toJSON() {
        return {
            levelNumber: this.levelNumber,
            difficulty: this.difficulty,
            map: this.map,
            enemies: this.enemies,
            isComplete: this.isComplete,
            timeLimit: this.timeLimit,
        };
    }
}
