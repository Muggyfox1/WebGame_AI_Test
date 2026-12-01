import { createPerformanceMetrics } from '../shared/performanceMetrics.js';

export function renderCurrentLevel() {
    if (!this.canvas || !this.context || !this.currentLevel) return;
    this.metrics ||= createPerformanceMetrics('editor');
    const frameStart = this.metrics.beginFrame();
    const { viewport, player, goal, obstacles, palette, tiles } = this.currentLevel;
    this.canvas.width = viewport.width;
    this.canvas.height = viewport.height;
    this.context = this.canvas.getContext('2d');
    this.context.clearRect(0, 0, viewport.width, viewport.height);
    this.context.fillStyle = palette.background;
    this.context.fillRect(0, 0, viewport.width, viewport.height);
    this.context.strokeStyle = palette.border;
    this.context.strokeRect(0.5, 0.5, viewport.width - 1, viewport.height - 1);
    if (this.gizmos?.grid !== false) for (let x = 0; x <= tiles.width; x += 1) {
      this.context.beginPath();
      this.context.moveTo(x * tiles.size, 0);
      this.context.lineTo(x * tiles.size, viewport.height);
      this.context.stroke();
    }
    if (this.gizmos?.grid !== false) for (let y = 0; y <= tiles.height; y += 1) {
      this.context.beginPath();
      this.context.moveTo(0, y * tiles.size);
      this.context.lineTo(viewport.width, y * tiles.size);
      this.context.stroke();
    }
    obstacles.forEach((obstacle) => {
      this.context.fillStyle = obstacle.color || palette.wall;
      this.context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
    });
    const drawEntity = (entity, color, label, detailColor = '#f5f7fa') => {
      this.context.fillStyle = entity.color || color;
      this.context.fillRect(entity.x, entity.y, entity.width, entity.height);
      this.context.strokeStyle = detailColor;
      this.context.lineWidth = 2;
      this.context.strokeRect(entity.x + 2, entity.y + 2, Math.max(1, entity.width - 4), Math.max(1, entity.height - 4));
      if (this.gizmos?.labels !== false && entity.width >= 18 && entity.height >= 18) {
        this.context.fillStyle = detailColor;
        this.context.font = 'bold 9px monospace';
        this.context.textAlign = 'center';
        this.context.textBaseline = 'middle';
        this.context.fillText(label, entity.x + entity.width / 2, entity.y + entity.height / 2);
        this.context.textAlign = 'start';
        this.context.textBaseline = 'alphabetic';
      }
      this.context.lineWidth = 1;
    };
    drawEntity(goal, '#f59e0b', 'EXIT', '#fff0bd');
    const entities = this.currentLevel.entities || {};
    (entities.pickups || []).forEach((pickup) => {
      drawEntity(pickup, '#27a978', '+', '#d2ffea');
    });
    (entities.upgrades || []).forEach((upgrade) => {
      drawEntity(upgrade, '#e67e32', 'UP', '#fff0bd');
    });
    (entities.enemies || []).forEach((enemy) => {
      drawEntity(enemy, '#ef5b5b', 'EN', '#ffe1dc');
    });
    (entities.switches || []).forEach((item) => {
      drawEntity(item, '#7058d6', 'SW', '#e3dcff');
    });
    (entities.doors || []).forEach((door) => {
      drawEntity(door, '#8a5b3e', door.requiresSwitchId ? 'LOCK' : 'DOOR', '#ffe2b7');
    });
    (entities.interactables || []).forEach((item) => {
      drawEntity(item, '#4b98a8', item.type === 'terminal' ? 'TERM' : 'SIGN', '#d7fff1');
    });
    (entities.checkpoints || []).forEach((item) => {
      drawEntity(item, '#58c995', 'SAVE', '#d7fff1');
    });
    (entities.hazards || []).forEach((item) => {
      drawEntity(item, '#ef5b5b', item.type === 'spikes' ? 'SPIKE' : item.type.toUpperCase(), '#ffe1dc');
    });
    const activeScene = this.getCurrentScene();
    if (this.gizmos?.labels === false) {
      this.context.fillStyle = player.color;
      this.context.fillRect(player.x, player.y, player.size, player.size);
    }
    if (this.gizmos?.labels !== false) (activeScene?.entryPoints || []).forEach((entryPoint) => {
      this.context.fillStyle = entryPoint.id === this.currentEntryPointId ? '#78e8d0' : '#a9c5ff';
      this.context.fillRect(entryPoint.x + 2, entryPoint.y - 7, 8, 8);
      this.context.fillStyle = '#e6f4f8';
      this.context.font = 'bold 9px monospace';
      this.context.fillText(entryPoint.name || entryPoint.id, entryPoint.x + 13, entryPoint.y);
    });
    this.context.fillStyle = player.color;
    this.context.fillRect(player.x, player.y, player.size, player.size);

    const selected = this.getSelectedObject();
    if (selected) {
      const rectangle = this.selectedObject.type === 'player'
        ? { x: selected.x, y: selected.y, width: selected.size, height: selected.size }
        : selected;
      this.context.save();
      this.context.strokeStyle = '#0f766e';
      this.context.lineWidth = 2;
      this.context.setLineDash([4, 3]);
      this.context.strokeRect(rectangle.x + 1, rectangle.y + 1, rectangle.width - 2, rectangle.height - 2);
      this.context.restore();
    }
    this.metrics.endFrame(frameStart);
    this.updateMetricsUi();
  }

