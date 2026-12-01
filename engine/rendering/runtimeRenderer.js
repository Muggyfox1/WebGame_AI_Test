function overlaps(first, second) {
    return first.x < second.x + second.width && first.x + first.width > second.x
        && first.y < second.y + second.height && first.y + first.height > second.y;
}

export function render() {
        if (!this.canvas || !this.context || !this.gameData) {
            return;
        }

        if (this.controllerMode === 'platformer') {
            this.renderPlatformer();
            return;
        }

        const { viewport, player, goal, palette } = this.gameData;
        this.context.clearRect(0, 0, viewport.width, viewport.height);
        this.context.fillStyle = palette.background;
        this.context.fillRect(0, 0, viewport.width, viewport.height);

        this.context.strokeStyle = palette.border;
        this.context.strokeRect(0.5, 0.5, viewport.width - 1, viewport.height - 1);

        this.context.font = '16px Arial';
        this.context.fillStyle = palette.text;
        this.context.fillText(this.gameData.meta.name, 20, 28);
        this.context.font = '12px Arial';
        this.context.fillText(this.gameData.meta.description, 20, 48);

        this.context.fillStyle = palette.wall;
        this.gameData.obstacles.forEach((obstacle) => {
            this.context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
        });

        this.context.fillStyle = goal.color;
        this.context.fillRect(goal.x, goal.y, goal.width, goal.height);

        this.context.fillStyle = player.color;
        this.context.fillRect(this.playerPosition.x, this.playerPosition.y, player.size, player.size);

        if (this.hasWon) {
            this.context.fillStyle = 'rgba(15, 23, 42, 0.72)';
            this.context.fillRect(0, 0, viewport.width, viewport.height);
            this.context.fillStyle = '#f8fafc';
            this.context.font = 'bold 24px Arial';
            this.context.fillText('Goal reached!', viewport.width / 2 - 70, viewport.height / 2 - 10);
            this.context.font = '14px Arial';
            this.context.fillText('Use Restart to play again.', viewport.width / 2 - 85, viewport.height / 2 + 16);
        } else {
            this.context.fillStyle = palette.text;
            this.context.font = '12px Arial';
            this.context.fillText(this.statusMessage, 20, viewport.height - 24);
        }
    }


export function getCameraOffset() {
        const { viewport, player } = this.gameData;
        const view = this.gameData.camera || viewport;
        const playerBounds = {
            x: this.playerPosition.x,
            y: this.playerPosition.y,
            width: player.size,
            height: player.size
        };
        const cameraLock = this.cameraLocks?.find((lock) => overlaps(playerBounds, lock));
        const baseOffset = cameraLock
            ? { x: cameraLock.cameraX, y: cameraLock.cameraY }
            : {
            x: Math.max(0, Math.min(viewport.width - view.width,
                this.playerPosition.x + player.size / 2 - view.width / 2)),
            y: Math.max(0, Math.min(viewport.height - view.height,
                this.playerPosition.y + player.size / 2 - view.height / 2))
        };
        if (this.cameraShakeTime <= 0 || this.cameraShakeStrength <= 0) return baseOffset;
        const shakeX = (Math.random() * 2 - 1) * this.cameraShakeStrength;
        const shakeY = (Math.random() * 2 - 1) * this.cameraShakeStrength;
        return {
            x: Math.max(0, Math.min(viewport.width - view.width, baseOffset.x + shakeX)),
            y: Math.max(0, Math.min(viewport.height - view.height, baseOffset.y + shakeY))
        };
    }


export function renderPlatformer() {
        const context = this.context;
        const { viewport, player, palette } = this.gameData;
        const view = this.gameData.camera || viewport;
        const camera = this.getCameraOffset();
        this.cameraX = camera.x;
        this.cameraY = camera.y;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, view.width, view.height);
        context.fillStyle = palette.background;
        context.fillRect(0, 0, view.width, view.height);
        context.setTransform(1, 0, 0, 1, -this.cameraX, -this.cameraY);

        context.fillStyle = '#172739';
        for (let index = 0; index < 38; index += 1) {
            const x = (index * 97 + 31) % viewport.width;
            const y = 68 + ((index * 53) % 205);
            context.fillRect(x, y, index % 4 === 0 ? 3 : 2, 2);
        }
        context.fillStyle = 'rgba(116, 196, 203, 0.045)';
        for (let x = 0; x < viewport.width; x += 32) context.fillRect(x, 58, 1, viewport.height - 58);
        for (let y = 64; y < viewport.height; y += 32) context.fillRect(0, y, viewport.width, 1);

        this.gameData.obstacles.forEach((obstacle) => {
            context.fillStyle = obstacle.color || palette.wall;
            context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
            context.fillStyle = 'rgba(154, 197, 200, 0.22)';
            context.fillRect(obstacle.x, obstacle.y, obstacle.width, Math.min(3, obstacle.height));
            if (obstacle.height > 24) {
                context.fillStyle = 'rgba(7, 15, 25, 0.22)';
                for (let y = obstacle.y + 16; y < obstacle.y + obstacle.height; y += 16) {
                    context.fillRect(obstacle.x, y, obstacle.width, 1);
                }
            }
        });

        this.breakableWalls.forEach((wall) => {
            context.fillStyle = '#795948';
            context.fillRect(wall.x, wall.y, wall.width, wall.height);
            context.strokeStyle = '#edb06f';
            context.lineWidth = 2;
            context.strokeRect(wall.x + 1, wall.y + 1, wall.width - 2, wall.height - 2);
            context.fillStyle = '#f2d2a3';
            context.fillRect(wall.x + 4, wall.y + 4, wall.width - 8, 3);
            context.fillStyle = '#2c2430';
            context.fillRect(wall.x, wall.y - 7, wall.width, 4);
            context.fillStyle = '#ffb56e';
            context.fillRect(wall.x, wall.y - 7, wall.width * wall.currentHealth / wall.health, 4);
        });

        (this.oneWayPlatforms || []).forEach((platform) => {
            context.fillStyle = '#7cbcae';
            context.fillRect(platform.x, platform.y, platform.width, platform.height);
            context.fillStyle = '#c4f2dc';
            context.fillRect(platform.x, platform.y, platform.width, 2);
        });
        (this.gameData.entities.slopes || []).forEach((slope) => {
            context.fillStyle = '#8b9b75';
            context.beginPath();
            if (slope.direction === 'risingRight') {
                context.moveTo(slope.x, slope.y + slope.height);
                context.lineTo(slope.x + slope.width, slope.y);
                context.lineTo(slope.x + slope.width, slope.y + slope.height);
            } else {
                context.moveTo(slope.x, slope.y);
                context.lineTo(slope.x, slope.y + slope.height);
                context.lineTo(slope.x + slope.width, slope.y + slope.height);
            }
            context.closePath();
            context.fill();
        });
        (this.specialPlatforms || []).forEach((platform) => {
            context.fillStyle = platform.type === 'bounce' ? '#d88be8' : '#e1ae61';
            context.fillRect(platform.x, platform.y, platform.width, platform.height);
            context.fillStyle = '#fff0bd';
            context.fillRect(platform.x + 4, platform.y + 2, platform.width - 8, 2);
        });

        this.pickups.forEach((pickup) => {
            const pulse = Math.sin(this.elapsedTime / 160) * 2;
            context.fillStyle = 'rgba(108, 255, 195, 0.17)';
            context.fillRect(pickup.x - 5 - pulse, pickup.y - 5 - pulse, pickup.width + 10 + pulse * 2, pickup.height + 10 + pulse * 2);
            context.fillStyle = '#8fffd1';
            context.fillRect(pickup.x + pickup.width / 2 - 3, pickup.y + 3, 6, pickup.height - 6);
            context.fillRect(pickup.x + 3, pickup.y + pickup.height / 2 - 3, pickup.width - 6, 6);
        });

        this.upgrades.forEach((upgrade) => {
            const pulse = Math.sin(this.elapsedTime / 120) * 3;
            const doubleJump = upgrade.abilityId === 'doubleJump';
            context.fillStyle = 'rgba(107, 193, 255, 0.18)';
            context.fillRect(upgrade.x - 8 - pulse, upgrade.y - 8 - pulse, upgrade.width + 16 + pulse * 2, upgrade.height + 16 + pulse * 2);
            if (doubleJump) {
                context.fillStyle = '#b7a5ff';
                context.fillRect(upgrade.x + upgrade.width / 2 - 2, upgrade.y + 8, 4, 12);
                for (let row = 0; row < 3; row += 1) {
                    context.fillRect(upgrade.x + upgrade.width / 2 - 4 + row, upgrade.y + 3 + row * 2, 8 - row * 2, 2);
                }
                context.fillStyle = '#e5dcff';
                context.font = 'bold 8px monospace';
                context.fillText('JUMP', upgrade.x + 1, upgrade.y - 5);
            } else {
                context.fillStyle = '#ff9d62';
                context.fillRect(upgrade.x + 4, upgrade.y + upgrade.height / 2 - 4, upgrade.width - 8, 8);
                context.fillRect(upgrade.x + upgrade.width - 7, upgrade.y + upgrade.height / 2 - 6, 4, 12);
                context.fillStyle = '#ffe0a6';
                context.font = 'bold 8px monospace';
                context.fillText('MISSILE', upgrade.x - 8, upgrade.y - 5);
            }
        });

        this.enemies.forEach((enemy) => {
            const isFlyer = enemy.behavior === 'flyer';
            const isShooter = enemy.behavior === 'shooter';
            context.fillStyle = enemy.hurtTime > 0 ? '#fff1b8' : '#f07b67';
            context.fillRect(enemy.x, enemy.y + 8, enemy.width, enemy.height - 8);
            context.fillStyle = isFlyer ? '#7c68c8' : isShooter ? '#c45d47' : '#b94f58';
            context.fillRect(enemy.x + 4, enemy.y + 3, enemy.width - 8, 10);
            if (isFlyer) {
                context.fillStyle = '#a99aef';
                context.fillRect(enemy.x - 5, enemy.y + 10, 8, 5);
                context.fillRect(enemy.x + enemy.width - 3, enemy.y + 10, 8, 5);
            }
            context.fillStyle = '#fff4df';
            const eyeX = enemy.direction > 0 ? enemy.x + enemy.width - 9 : enemy.x + 5;
            context.fillRect(eyeX, enemy.y + 8, 4, 4);
            if (isShooter) {
                context.fillStyle = '#ffd587';
                context.fillRect(enemy.direction > 0 ? enemy.x + enemy.width - 2 : enemy.x - 3, enemy.y + 18, 5, 6);
            }
            context.fillStyle = '#422d39';
            context.fillRect(enemy.x + 4, enemy.y + enemy.height - 3, 6, 3);
            context.fillRect(enemy.x + enemy.width - 10, enemy.y + enemy.height - 3, 6, 3);
            if (enemy.shielded) {
                context.fillStyle = 'rgba(126, 202, 255, 0.8)';
                context.fillRect(enemy.x - 3, enemy.y - 3, enemy.width + 6, 3);
                context.fillRect(enemy.x - 3, enemy.y + enemy.height, enemy.width + 6, 3);
                context.fillRect(enemy.x - 3, enemy.y, 3, enemy.height);
                context.fillRect(enemy.x + enemy.width, enemy.y, 3, enemy.height);
            }
            if (enemy.burnTime > 0) {
                context.strokeStyle = '#ff9b59';
                context.lineWidth = 2;
                context.strokeRect(enemy.x - 2, enemy.y - 2, enemy.width + 4, enemy.height + 4);
            } else if (enemy.ruptureTime > 0) {
                context.strokeStyle = '#ff9ff1';
                context.lineWidth = 2;
                context.strokeRect(enemy.x - 2, enemy.y - 2, enemy.width + 4, enemy.height + 4);
            } else if (enemy.slowTime > 0) {
                context.strokeStyle = '#8edaff';
                context.lineWidth = 2;
                context.strokeRect(enemy.x - 2, enemy.y - 2, enemy.width + 4, enemy.height + 4);
            }
        });

        this.bosses.forEach((boss) => {
            const preparing = boss.telegraphTimeRemaining > 0;
            context.fillStyle = preparing ? '#ffb36b' : boss.phase > 1 ? '#aa6dce' : '#db5e6b';
            context.fillRect(boss.x, boss.y + 8, boss.width, boss.height - 8);
            context.fillStyle = preparing ? '#ffe4aa' : boss.phase > 1 ? '#704b9c' : '#873b56';
            context.fillRect(boss.x + 7, boss.y + 3, boss.width - 14, 14);
            context.fillStyle = '#fff4df';
            context.fillRect(boss.x + boss.width / 2 - 3, boss.y + 9, 6, 6);
            context.fillStyle = '#43293f';
            context.fillRect(boss.x + 8, boss.y + boss.height - 4, 10, 4);
            context.fillRect(boss.x + boss.width - 18, boss.y + boss.height - 4, 10, 4);
            context.fillStyle = '#261e2b';
            context.fillRect(boss.x, boss.y - 12, boss.width, 6);
            context.fillStyle = '#ff6f79';
            context.fillRect(boss.x, boss.y - 12, boss.width * Math.max(0, boss.health / boss.maxHealth), 6);
            context.fillStyle = '#fff0d6';
            context.font = 'bold 9px monospace';
            context.fillText(`${boss.name || 'BOSS'} P${boss.phase}`, boss.x, boss.y - 17);
            if (preparing) {
                context.strokeStyle = '#ffd587';
                context.lineWidth = 2;
                context.strokeRect(boss.x - 4, boss.y - 4, boss.width + 8, boss.height + 8);
            }
        });

        this.damageIndicators.forEach((indicator) => {
            context.globalAlpha = Math.min(1, indicator.remaining / 180);
            context.fillStyle = indicator.color;
            context.font = 'bold 12px monospace';
            context.fillText(indicator.text, indicator.x, indicator.y);
        });
        context.globalAlpha = 1;

        this.switches.forEach((item) => {
            context.fillStyle = item.active ? '#4ce0ba' : '#6650c9';
            context.fillRect(item.x, item.y, item.width, item.height);
            context.fillStyle = item.active ? '#c1ffe9' : '#cbbaff';
            context.fillRect(item.x + 4, item.y + 4, item.width - 8, item.height - 8);
            context.fillStyle = item.active ? '#42d8b1' : '#886dff';
            context.fillRect(item.x + item.width / 2 - 2, item.y + 2, 4, item.height - 4);
            context.fillRect(item.x + 2, item.y + item.height / 2 - 2, item.width - 4, 4);
            context.fillStyle = item.active ? '#92f5d6' : '#b5a5ff';
            context.font = '9px monospace';
            context.fillText(item.active ? 'LIVE' : 'RELAY', item.x - 2, item.y - 5);
        });
        this.pressurePlates.forEach((plate) => {
            context.fillStyle = plate.active ? '#8df4bc' : '#87929d';
            context.fillRect(plate.x, plate.y, plate.width, plate.height);
            context.fillStyle = plate.active ? '#d9ffab' : '#bdc6cc';
            context.fillRect(plate.x + 2, plate.y, plate.width - 4, 2);
        });
        this.pushableObjects.forEach((object) => {
            context.fillStyle = '#b27d54';
            context.fillRect(object.x, object.y, object.width, object.height);
            context.strokeStyle = '#e2b77f';
            context.strokeRect(object.x + 2, object.y + 2, object.width - 4, object.height - 4);
        });

        this.doors.forEach((door) => {
            if (door.hidden) return;
            context.fillStyle = door.open ? '#1a3b43' : '#62463a';
            context.fillRect(door.x, door.y, door.width, door.height);
            context.strokeStyle = door.open ? '#64cfb2' : '#e8a467';
            context.lineWidth = 3;
            context.strokeRect(door.x + 1.5, door.y + 1.5, door.width - 3, door.height - 3);
            if (door.open) {
                context.fillStyle = 'rgba(111, 240, 197, 0.16)';
                context.fillRect(door.x + 5, door.y + 5, door.width - 10, door.height - 10);
                context.fillStyle = '#8effcf';
                context.font = '10px monospace';
                context.fillText('OPEN', door.x + 3, door.y - 7);
            } else {
                context.fillStyle = '#d99b69';
                for (let y = door.y + 7; y < door.y + door.height - 4; y += 12) {
                    context.fillRect(door.x + 6, y, door.width - 12, 4);
                }
                context.fillStyle = '#f6d69c';
                context.font = '10px monospace';
                context.fillText(`${door.currentHealth} HP`, door.x + 4, door.y - 7);
                if (door.requiresSwitchId && !this.switches.find((item) => item.id === door.requiresSwitchId)?.active) {
                    context.fillStyle = '#b7aaff';
                    context.fillText('LOCKED', door.x - 2, door.y + door.height + 12);
                }
            }
            context.lineWidth = 1;
        });

        this.checkpoints.forEach((checkpoint) => {
            context.fillStyle = checkpoint.active ? '#8effcf' : '#6a7891';
            context.fillRect(checkpoint.x + checkpoint.width / 2 - 3, checkpoint.y + 4, 6, checkpoint.height - 4);
            context.fillStyle = checkpoint.active ? '#d7fff1' : '#a9b5c8';
            context.fillRect(checkpoint.x + 2, checkpoint.y + 2, checkpoint.width - 4, 5);
            context.font = '9px monospace';
            context.fillText(checkpoint.active ? 'SAVED' : 'CHECKPOINT', checkpoint.x - 12, checkpoint.y - 5);
        });

        this.saveStations.forEach((station) => {
            context.fillStyle = station.active ? '#8effcf' : '#587b9b';
            context.fillRect(station.x, station.y, station.width, station.height);
            context.fillStyle = '#d7fff1';
            context.fillRect(station.x + 5, station.y + 5, station.width - 10, 4);
            context.fillStyle = '#102331';
            context.font = '8px monospace';
            context.fillText('SAVE', station.x + 4, station.y + station.height - 5);
        });
        this.upgradeStations.forEach((station) => {
            context.fillStyle = station.active ? '#8effcf' : '#9a77d8';
            context.fillRect(station.x, station.y, station.width, station.height);
            context.fillStyle = '#f1dcff';
            context.fillRect(station.x + 5, station.y + 5, station.width - 10, 4);
            context.font = '8px monospace';
            context.fillText(station.active ? 'READY' : 'UPGRADE', station.x - 4, station.y + station.height + 10);
        });
        (this.interactables || []).forEach((item) => {
            context.fillStyle = item.type === 'terminal' ? '#4b98a8' : '#9a845b';
            context.fillRect(item.x, item.y, item.width, item.height);
            context.strokeStyle = '#d7fff1';
            context.strokeRect(item.x, item.y, item.width, item.height);
            context.fillStyle = '#ffffff';
            context.font = '8px monospace';
            context.fillText(item.type === 'terminal' ? 'TERM' : 'SIGN', item.x, item.y - 4);
        });
        this.grapplePoints.forEach((point) => {
            const grappled = this.controller.grappleTarget
                && this.controller.grappleTarget.x >= point.x
                && this.controller.grappleTarget.x <= point.x + point.width
                && this.controller.grappleTarget.y >= point.y
                && this.controller.grappleTarget.y <= point.y + point.height;
            context.fillStyle = grappled ? '#ffe18a' : '#9d8bce';
            context.beginPath();
            context.arc(point.x + point.width / 2, point.y + point.height / 2, 7, 0, Math.PI * 2);
            context.fill();
            context.fillStyle = '#f6edff';
            context.beginPath();
            context.arc(point.x + point.width / 2, point.y + point.height / 2, 2, 0, Math.PI * 2);
            context.fill();
        });
        this.collectibles.forEach((item) => {
            context.fillStyle = item.type === 'key' ? '#ffd16e' : item.type === 'lore' ? '#90c8ff' : '#9fe6aa';
            context.fillRect(item.x + 3, item.y + 3, item.width - 6, item.height - 6);
            context.fillStyle = '#172739';
            context.font = 'bold 9px monospace';
            context.fillText(item.type === 'key' ? 'K' : item.type === 'lore' ? 'i' : '!',
                item.x + 6, item.y + item.height - 5);
        });

        this.hazards.forEach((hazard) => {
            context.fillStyle = hazard.type === 'heat' ? '#f07848' : hazard.type === 'laser' ? '#f14d73' : '#db6570';
            context.fillRect(hazard.x, hazard.y, hazard.width, hazard.height);
            context.fillStyle = '#ffd2a8';
            if (hazard.type === 'spikes') {
                for (let x = hazard.x; x < hazard.x + hazard.width; x += 12) {
                    context.beginPath();
                    context.moveTo(x, hazard.y + hazard.height);
                    context.lineTo(x + 6, hazard.y);
                    context.lineTo(x + 12, hazard.y + hazard.height);
                    context.fill();
                }
            } else {
                context.fillRect(hazard.x, hazard.y, hazard.width, Math.min(3, hazard.height));
            }
        });

        this.movingPlatforms.forEach((platform) => {
            context.fillStyle = '#64aab3';
            context.fillRect(platform.x, platform.y, platform.width, platform.height);
            context.fillStyle = '#c4f2dc';
            context.fillRect(platform.x, platform.y, platform.width, 2);
        });

        this.projectiles.forEach((projectile) => {
            const missile = projectile.abilityId === 'missiles';
            const upward = projectile.velocityY < 0;
            context.fillStyle = missile ? 'rgba(255, 146, 83, 0.45)' : 'rgba(105, 255, 220, 0.35)';
            context.fillRect(projectile.x - 4, projectile.y - 3, projectile.width + 8, projectile.height + 6);
            context.fillStyle = missile ? '#ffb36b' : '#baffec';
            context.fillRect(projectile.x, projectile.y, projectile.width, projectile.height);
            if (missile) {
                context.fillStyle = '#fff0bd';
                if (upward) {
                    context.fillRect(projectile.x + 2, projectile.y, projectile.width - 4, 4);
                } else {
                    context.fillRect(projectile.x + (projectile.velocityX > 0 ? projectile.width - 4 : 0), projectile.y + 2, 4, 4);
                }
            }
        });
        this.enemyProjectiles.forEach((projectile) => {
            context.fillStyle = 'rgba(255, 91, 112, 0.35)';
            context.fillRect(projectile.x - 3, projectile.y - 3, projectile.width + 6, projectile.height + 6);
            context.fillStyle = '#ff7185';
            context.fillRect(projectile.x, projectile.y, projectile.width, projectile.height);
        });

        this.activeZones.forEach((zone) => {
            if (zone.type === 'water') {
                context.fillStyle = 'rgba(57, 145, 202, 0.26)';
                context.fillRect(zone.x, zone.y, zone.width, zone.height);
            }
        });
        const accessibility = this.getAccessibilitySnapshot();
        if (this.activeZones.some((zone) => zone.type === 'darkness')
            && accessibility.useAnimatedDarkness
            && context.createRadialGradient) {
            context.setTransform(1, 0, 0, 1, 0, 0);
            const lightX = this.playerPosition.x - this.cameraX + player.size / 2;
            const lightY = this.playerPosition.y - this.cameraY + player.size / 2;
            const darkness = context.createRadialGradient(lightX, lightY, 20, lightX, lightY, 170);
            darkness.addColorStop(0, 'rgba(5, 9, 18, 0)');
            darkness.addColorStop(1, 'rgba(5, 9, 18, 0.92)');
            context.fillStyle = darkness;
            context.fillRect(0, 0, view.width, view.height);
            context.setTransform(1, 0, 0, 1, -this.cameraX, -this.cameraY);
        }

        const blinking = accessibility.useInvulnerabilityBlink
            && this.invulnerabilityTime > 0 && Math.floor(this.invulnerabilityTime / 70) % 2 === 0;
        if (!blinking) {
            const facingRight = this.controller.facing !== 'left';
            const lookingUp = this.controller.isActionDown('up');
            const playerX = this.playerPosition.x;
            const playerY = this.playerPosition.y;
            context.fillStyle = '#193b4a';
            context.fillRect(playerX + 3, playerY + 2, player.size - 6, player.size - 2);
            context.fillStyle = player.color;
            context.fillRect(playerX + 5, playerY + 5, player.size - 10, player.size - 8);
            context.fillStyle = '#d7fff1';
            if (lookingUp) {
                context.fillRect(playerX + 8, playerY + 5, 3, 4);
                context.fillRect(playerX + player.size - 11, playerY + 5, 3, 4);
            } else {
                context.fillRect(playerX + (facingRight ? 15 : 5), playerY + 7, 4, 4);
            }
            context.fillStyle = '#f3bd83';
            context.fillRect(playerX + 6, playerY + 1, player.size - 12, 5);
            context.fillStyle = '#8af2d2';
            context.fillRect(playerX + 4, playerY + player.size - 4, 7, 4);
            context.fillRect(playerX + player.size - 11, playerY + player.size - 4, 7, 4);
            context.fillStyle = '#ffd587';
            if (lookingUp) {
                context.fillRect(playerX + player.size / 2 - 2, playerY - 4, 4, 8);
            } else {
                context.fillRect(playerX + (facingRight ? player.size - 2 : -4), playerY + 12, 6, 4);
            }
        }
        if (this.meleeActiveTime > 0) {
            context.fillStyle = 'rgba(255, 213, 135, 0.8)';
            const slashX = this.controller.facing === 'left'
                ? this.playerPosition.x - 34
                : this.playerPosition.x + player.size;
            context.fillRect(slashX, this.playerPosition.y + (player.size - 22) / 2, 34, 22);
        }

        context.setTransform(1, 0, 0, 1, 0, 0);
        const highContrast = Boolean(accessibility.highContrast);
        context.fillStyle = accessibility.palette.hudTopBackground;
        context.fillRect(0, 0, view.width, 58);
        context.fillStyle = highContrast ? '#ffffff' : '#d7e9ec';
        context.font = 'bold 15px monospace';
        context.fillText(this.gameData.meta.name.toUpperCase(), 16, 23);
        context.font = '11px monospace';
        context.fillStyle = highContrast ? '#ffffff' : '#85a5ad';
        context.fillText(this.gameData.meta.description, 16, 42);
        context.font = 'bold 15px monospace';
        context.fillStyle = highContrast ? '#ffffff' : '#f0d7b1';
        context.fillText('VITALS', view.width - 190, 22);
        context.fillStyle = highContrast ? '#ffcf00' : '#ff8b79';
        context.fillText(`${'♥ '.repeat(this.health)}${'♡ '.repeat(Math.max(0, this.maxHealth - this.health))}`, view.width - 190, 44);
        context.fillStyle = highContrast ? '#ffffff' : '#78949c';
        context.font = '10px monospace';
        context.fillText('ROOM', view.width - 64, 20);
        context.fillStyle = highContrast ? '#ffffff' : '#b4d7d4';
        context.font = 'bold 12px monospace';
        context.fillText(`${this.projectData.scenes.findIndex((scene) => scene.id === this.currentSceneId) + 1} / ${this.projectData.scenes.length}`, view.width - 64, 40);
        if (this.runtimeSaveData?.abilities?.missiles) {
            context.fillStyle = '#ffad70';
            context.font = 'bold 10px monospace';
            context.fillText('MISSILES +2', 16, 72);
        }
        if (this.runtimeSaveData?.abilities?.doubleJump) {
            context.fillStyle = '#b7a5ff';
            context.font = 'bold 10px monospace';
            context.fillText('DOUBLE JUMP', 16, 84);
        }
        context.fillStyle = this.runtimeSaveData?.selectedWeapon === 'missiles' ? '#ffad70' : '#85e8d0';
        context.font = 'bold 10px monospace';
        context.fillText(`WEAPON: ${this.runtimeSaveData?.selectedWeapon === 'missiles' ? 'MISSILES' : 'PULSE'}`,
            16, 96);
        if (this.controller.chargeHeld) {
            context.fillStyle = '#ffd587';
            context.font = 'bold 10px monospace';
            context.fillText(`CHARGING ${Math.min(100, Math.floor(this.controller.chargeElapsed / 6))}%`,
                16, 108);
        }
        if (this.activeZones.some((zone) => zone.type === 'water')) {
            context.fillStyle = '#86d9ff';
            context.font = 'bold 10px monospace';
            context.fillText('UNDERWATER', view.width - 115, 74);
        } else if (this.activeZones.some((zone) => zone.type === 'lowGravity')) {
            context.fillStyle = '#d3c7ff';
            context.font = 'bold 10px monospace';
            context.fillText('LOW GRAVITY', view.width - 115, 74);
        }

        context.fillStyle = accessibility.palette.hudBottomBackground;
        context.fillRect(0, view.height - 25, view.width, 25);
        context.fillStyle = highContrast ? accessibility.palette.hudBottomText
            : this.statusMessage.startsWith('Ouch') ? '#ffae9f' : '#a9c5c6';
        context.font = '11px monospace';
        context.fillText(this.statusMessage, 14, view.height - 9);

        if (this.mapVisible) {
            const { rooms, connections } = this.getRoomMap();
            const panelWidth = Math.min(420, view.width - 40);
            const panelHeight = Math.min(250, view.height - 100);
            const panelX = (view.width - panelWidth) / 2;
            const panelY = 62;
            context.fillStyle = highContrast ? '#000000' : 'rgba(5, 12, 21, 0.94)';
            context.fillRect(panelX, panelY, panelWidth, panelHeight);
            context.strokeStyle = highContrast ? '#ffffff' : '#64cfb2';
            context.strokeRect(panelX, panelY, panelWidth, panelHeight);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 15px monospace';
            context.fillText('EXPLORED ROOMS', panelX + 16, panelY + 25);
            context.font = '12px monospace';
            rooms.forEach((room, index) => {
                context.fillStyle = room.isCurrent ? '#8effcf' : room.isVisited ? '#b4d7d4' : '#637b88';
                context.fillText(`${room.isCurrent ? '▶ ' : room.isVisited ? '  ' : '? '}${room.name}`,
                    panelX + 18, panelY + 52 + index * 19);
                room.markers.forEach((marker, markerIndex) => {
                    context.fillStyle = '#ffc37c';
                    context.fillText(`  • ${marker.label}`, panelX + 28,
                        panelY + 66 + (index + markerIndex) * 19);
                });
            });
            context.fillStyle = '#85a5ad';
            context.font = '10px monospace';
            context.fillText(`${connections.length} known room connection${connections.length === 1 ? '' : 's'} · press MAP to close`,
                panelX + 16, panelY + panelHeight - 14);
        }

        if (this.progressionVisible) {
            const progression = this.getProgressionSummary();
            const panelWidth = Math.min(420, view.width - 40);
            const panelHeight = Math.min(300, view.height - 100);
            const panelX = (view.width - panelWidth) / 2;
            const panelY = 62;
            context.fillStyle = highContrast ? '#000000' : 'rgba(5, 12, 21, 0.96)';
            context.fillRect(panelX, panelY, panelWidth, panelHeight);
            context.strokeStyle = highContrast ? '#ffffff' : '#b7a5ff';
            context.strokeRect(panelX, panelY, panelWidth, panelHeight);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 15px monospace';
            context.fillText('PROGRESSION', panelX + 16, panelY + 25);
            context.font = '11px monospace';
            context.fillStyle = '#b4d7d4';
            context.fillText(`HEALTH ${progression.health.current}/${progression.health.maximum}   ROOMS ${progression.visitedRooms}`,
                panelX + 16, panelY + 48);
            context.fillStyle = '#b7a5ff';
            context.fillText(`ABILITIES (${progression.abilities.length})`, panelX + 16, panelY + 72);
            const visibleAbilities = progression.abilities.slice(0, 5);
            visibleAbilities.forEach((ability, index) => {
                context.fillStyle = '#d7e9ec';
                context.fillText(`• ${ability.toUpperCase()}`, panelX + 22, panelY + 91 + index * 16);
            });
            context.fillStyle = '#ffc37c';
            const milestonesY = panelY + 104 + visibleAbilities.length * 16;
            context.fillText(`MILESTONES (${progression.milestones.length})`, panelX + 16, milestonesY);
            const visibleMilestones = progression.milestones.slice(0, 5);
            visibleMilestones.forEach((milestone, index) => {
                context.fillStyle = '#d7e9ec';
                context.fillText(`• ${milestone}`, panelX + 22, milestonesY + 19 + index * 15);
            });
            context.fillStyle = '#85a5ad';
            context.font = '10px monospace';
            context.fillText('Press PROGRESS to close', panelX + 16, panelY + panelHeight - 14);
        }

        context.strokeStyle = highContrast ? '#ffffff' : palette.border;
        context.strokeRect(0.5, 0.5, view.width - 1, view.height - 1);
        if (this.hasWon) {
            context.fillStyle = 'rgba(8, 17, 28, 0.82)';
            context.fillRect(0, 58, view.width, view.height - 83);
            context.fillStyle = '#d7fff1';
            context.font = 'bold 24px monospace';
            context.fillText('ROOM CLEARED', view.width / 2 - 94, view.height / 2);
        }
    }