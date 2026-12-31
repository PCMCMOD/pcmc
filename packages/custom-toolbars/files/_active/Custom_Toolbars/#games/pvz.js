window.PCMC_CustomToolbars_PvZ = (function() {
    let activeGame = null;

    class PvZGame {
        constructor(panelEl, panelData, restoreCallback) {
            this.panelEl = panelEl;
            this.panelData = panelData;
            this.restoreCallback = restoreCallback;
            this.gridEl = panelEl.querySelector('.custom-toolbar-grid');
            this.cells = Array.from(this.gridEl.children); // 100 elements
            
            // Game State
            this.sunCount = 150;
            this.selectedCard = null; // 'sunflower', 'peashooter', 'wallnut', 'shovel'
            this.score = 0;
            
            this.tickCount = 0;
            this.isRunning = false;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.originalGlow = '0 0 15px rgba(34, 197, 94, 0.4)';
            this.gameInterval = null;
            this.speed = 100; // ms per tick
            this.audioCtx = null;
            
            // Grid Slots (10x10): plants[row * 10 + col] = { type, hp, lastShootTick, lastSunTick }
            this.plants = {};
            this.zombies = []; // Array of { id, x, row, hp, isEating, eatTick }
            this.projectiles = []; // Array of { x, row }
            this.suns = []; // Array of { id, x, y, targetY, expireTicks, isSunflowerSun }
            
            // Lawnmowers: state for rows 1, 3, 5, 7, 9
            this.lawnmowers = {
                1: { x: 0.0, active: false, triggered: false },
                3: { x: 0.0, active: false, triggered: false },
                5: { x: 0.0, active: false, triggered: false },
                7: { x: 0.0, active: false, triggered: false },
                9: { x: 0.0, active: false, triggered: false }
            };
            
            this.zombieIdCounter = 0;
            this.sunIdCounter = 0;
        }

        initAudio() {
            if (!this.audioCtx) {
                this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
        }

        playBeep(freq, type, duration, endFreq = null) {
            try {
                this.initAudio();
                if (!this.audioCtx) return;
                
                const osc = this.audioCtx.createOscillator();
                const gain = this.audioCtx.createGain();
                
                osc.type = type || 'sine';
                osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
                if (endFreq !== null) {
                    osc.frequency.exponentialRampToValueAtTime(endFreq, this.audioCtx.currentTime + duration);
                }
                
                gain.gain.setValueAtTime(0.05, this.audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + duration);
                
                osc.connect(gain);
                gain.connect(this.audioCtx.destination);
                
                osc.start();
                osc.stop(this.audioCtx.currentTime + duration);
            } catch (e) {
                console.warn("Audio Context beep error:", e);
            }
        }

        playPeaShootSound() {
            this.playBeep(450, 'sine', 0.06);
        }

        playShootSound() {
            this.playPeaShootSound();
        }

        playZombieEatSound() {
            // Short crunch sound
            this.playBeep(120, 'triangle', 0.05);
        }

        playEatSound() {
            this.playZombieEatSound();
        }

        playExplosionSound() {
            // Low rumble
            this.playBeep(180, 'sawtooth', 0.5, 30);
        }

        playSunCollectSound() {
            // Happy high pitch
            this.playBeep(783.99, 'sine', 0.1);
        }

        playSunSound() {
            this.playSunCollectSound();
        }

        playLawnmowerSound() {
            this.playBeep(100, 'sawtooth', 0.15);
        }

        playGameOverSound() {
            // Sad descending scale
            this.playBeep(220, 'sawtooth', 0.6, 50);
        }

        playDefeatSound() {
            this.playGameOverSound();
        }

        playPlantSound() {
            this.playBeep(220, 'triangle', 0.12, 110);
        }

        playWinSound() {
            // Victory tune
            setTimeout(() => this.playBeep(392.00, 'sine', 0.12), 0);
            setTimeout(() => this.playBeep(523.25, 'sine', 0.12), 120);
            setTimeout(() => this.playBeep(659.25, 'sine', 0.12), 240);
            setTimeout(() => this.playBeep(783.99, 'sine', 0.25), 360);
        }

        start() {
            if (this.panelEl._gameInstance && this.panelEl._gameInstance !== this) {
                this.panelEl._gameInstance.stop();
            }
            this.panelEl._gameInstance = this;

            this.isRunning = true;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.sunCount = 150;
            this.selectedCard = null;
            this.score = 0;
            this.tickCount = 0;
            this.plants = {};
            this.zombies = [];
            this.projectiles = [];
            this.suns = [];
            this.lastSpawnTick = 0;
            this.explosionEffect = null;
            this.originalIsLocked = !!this.panelData.isLocked;
            this.panelData.isLocked = true;
            
            // Reset lawnmowers
            for (let row of [1, 3, 5, 7, 9]) {
                this.lawnmowers[row] = { x: 0.0, active: false, triggered: false };
            }

            // Enable cell pointer events, clear text and set styles
            this.cells.forEach((cell, idx) => {
                cell.style.pointerEvents = 'auto';
                cell.style.opacity = '1';
                cell.classList.remove('spacer-cell');
                cell.innerHTML = '';
                cell.style.transition = 'none';
                cell.style.border = '1px solid rgba(255, 255, 255, 0.05)';
                cell.setAttribute('data-idx', idx);
            });

            this.panelEl.style.boxShadow = this.originalGlow;

            this.handleCellClick = this.handleCellClick.bind(this);
            this.handleKeyDown = this.handleKeyDown.bind(this);
            this.handleClickOutside = this.handleClickOutside.bind(this);
            this.handlePanelClick = this.handlePanelClick.bind(this);

            this.gridEl.addEventListener('click', this.handleCellClick, true);
            window.addEventListener('keydown', this.handleKeyDown, true);
            window.addEventListener('mousedown', this.handleClickOutside, true);
            this.panelEl.addEventListener('mousedown', this.handlePanelClick, true);

            this.render();
            this.gameInterval = setInterval(() => this.tick(), this.speed);
        }

        tick() {
            if (!this.isRunning || this.isPaused) return;
            this.tickCount++;

            // Update explosion effect timer
            if (this.explosionEffect && this.explosionEffect.ticksLeft > 0) {
                this.explosionEffect.ticksLeft--;
            }

            // 1. Sky Sun Spawn logic (every 80 ticks)
            if (this.tickCount % 80 === 0) {
                const col = Math.floor(Math.random() * 10);
                const targetY = 1 + Math.floor(Math.random() * 9); // row 1 to 9
                this.suns.push({
                    id: this.sunIdCounter++,
                    x: col,
                    y: -1.0,
                    targetY: targetY,
                    expireTicks: 80,
                    isSunflowerSun: false
                });
            }

            // 2. Sunflower Sun generation (every 180 ticks)
            for (let idx in this.plants) {
                const plant = this.plants[idx];
                if (plant.type === 'sunflower') {
                    if (this.tickCount - plant.lastSunTick >= 180) {
                        plant.lastSunTick = this.tickCount;
                        const row = Math.floor(idx / 10);
                        const col = idx % 10;
                        this.suns.push({
                            id: this.sunIdCounter++,
                            x: col,
                            y: row,
                            targetY: row,
                            expireTicks: 80,
                            isSunflowerSun: true
                        });
                    }
                }
            }

            // 3. Move and Expire Suns
            this.suns.forEach(sun => {
                if (sun.y < sun.targetY) {
                    sun.y += 0.25;
                    if (sun.y > sun.targetY) sun.y = sun.targetY;
                } else {
                    sun.expireTicks--;
                }
            });
            this.suns = this.suns.filter(sun => sun.expireTicks > 0);

            // 4. Peashooter shooting logic (every 25 ticks, if zombie in lane)
            for (let idx in this.plants) {
                const plant = this.plants[idx];
                if (plant.type === 'peashooter') {
                    const row = Math.floor(idx / 10);
                    const col = idx % 10;
                    
                    // Check if there are zombies ahead in the same row
                    const zombieAhead = this.zombies.some(z => z.row === row && z.x >= col && z.hp > 0);
                    if (zombieAhead) {
                        if (this.tickCount - plant.lastShootTick >= 25) {
                            plant.lastShootTick = this.tickCount;
                            this.projectiles.push({
                                x: col + 0.5,
                                row: row
                            });
                            this.playShootSound();
                        }
                    } else {
                        // Reset shooting timer if no zombies, so it shoots instantly when one enters
                        plant.lastShootTick = this.tickCount - 20;
                    }
                }
            }

            // 5. Move Peas and collision check
            this.projectiles.forEach(pea => {
                pea.x += 0.4;
            });
            
            // Check pea-zombie collision
            this.projectiles.forEach((pea, peaIdx) => {
                let hit = false;
                for (let i = 0; i < this.zombies.length; i++) {
                    const zombie = this.zombies[i];
                    if (zombie.row === pea.row && zombie.hp > 0) {
                        if (Math.abs(zombie.x - pea.x) < 0.5) {
                            zombie.hp--;
                            hit = true;
                            this.playBeep(261.63, 'sine', 0.05); // Hit sound
                            break;
                        }
                    }
                }
                if (hit) {
                    this.projectiles[peaIdx] = null; // Mark for deletion
                }
            });
            this.projectiles = this.projectiles.filter(pea => pea !== null && pea.x < 10);

            // 6. Zombie Spawning (progressive difficulty)
            // Starts at every 120 ticks, goes down to every 40 ticks
            const spawnInterval = Math.max(40, 120 - Math.floor(this.tickCount / 15));
            if (this.tickCount - this.lastSpawnTick >= spawnInterval) {
                this.lastSpawnTick = this.tickCount;
                const lanes = [1, 3, 5, 7, 9];
                const randomLane = lanes[Math.floor(Math.random() * lanes.length)];
                
                // 20% Armored, 25% Speedy, 55% Regular
                const randVal = Math.random();
                const isStrong = randVal < 0.20;
                const isSpeedy = !isStrong && randVal < 0.45;
                
                // Normal Health progression: 2 HP (0-40s), 3 HP (40s-2m), 4 HP (>2m)
                let maxHp = 2;
                if (this.tickCount > 1200) {
                    maxHp = 4;
                } else if (this.tickCount > 400) {
                    maxHp = 3;
                }
                
                if (isStrong) {
                    // Strong zombie has 6-8 HP randomly
                    maxHp = 6 + Math.floor(Math.random() * 3); // 6, 7, or 8
                } else if (isSpeedy) {
                    // Speedy zombie has slightly lower HP
                    maxHp = 2;
                }
                
                this.zombies.push({
                    id: this.zombieIdCounter++,
                    x: 9.5,
                    row: randomLane,
                    hp: maxHp,
                    maxHp: maxHp,
                    isStrong: isStrong,
                    isSpeedy: isSpeedy,
                    isEating: false,
                    eatTick: 0
                });
            }

            // 7. Zombie movement and eating logic
            this.zombies.forEach(zombie => {
                if (zombie.hp <= 0) return;

                const col = Math.floor(zombie.x);
                const plantIdx = zombie.row * 10 + col;
                const plant = this.plants[plantIdx];

                if (plant && plant.hp > 0) {
                    if (plant.type === 'potato_mine') {
                        if (this.tickCount >= plant.activeTick) {
                            // Boom!
                            zombie.hp = 0;
                            delete this.plants[plantIdx];
                            this.playBeep(200, 'sawtooth', 0.25, 80); // Explosion sound
                            
                            // Explosion visual
                            this.explosionEffect = {
                                row: zombie.row,
                                col: col,
                                ticksLeft: 3
                            };
                            zombie.isEating = false;
                        } else {
                            // Eat unarmed mine
                            zombie.isEating = true;
                            zombie.eatTick++;
                            if (zombie.eatTick % 10 === 0) {
                                plant.hp--;
                                this.playEatSound();
                                if (plant.hp <= 0) {
                                    delete this.plants[plantIdx];
                                    zombie.isEating = false;
                                }
                            }
                        }
                    } else {
                        // Normal plant eating
                        zombie.isEating = true;
                        zombie.eatTick++;
                        if (zombie.eatTick % 10 === 0) { // Deal damage every 1 sec
                            plant.hp--;
                            this.playEatSound();
                            if (plant.hp <= 0) {
                                delete this.plants[plantIdx];
                                zombie.isEating = false;
                            }
                        }
                    }
                } else {
                    // Keep walking
                    zombie.isEating = false;
                    const speedMultiplier = zombie.isSpeedy ? 2.0 : 1.0;
                    zombie.x -= 0.06 * speedMultiplier; // Zombie speed
                }

                // Check lawnmower trigger
                if (zombie.x <= 0.3) {
                    const mower = this.lawnmowers[zombie.row];
                    if (mower && !mower.triggered) {
                        mower.active = true;
                        mower.triggered = true;
                    } else if (mower && mower.triggered && !mower.active && zombie.x <= 0.0) {
                        // Lawnmower is gone and zombie entered house -> GAME OVER
                        this.gameOver();
                        return;
                    }
                }
            });

            // Clean up dead zombies
            this.zombies.forEach(z => {
                if (z.hp <= 0 && z.hp > -100) {
                    this.score += 100;
                    this.sunCount += 5; // Reward 5 suns for killing any zombie
                    z.hp = -999; // Mark as processed
                    this.playBeep(150, 'sawtooth', 0.1);
                }
            });
            this.zombies = this.zombies.filter(z => z.hp > -100);

            // 8. Update Lawnmowers
            for (let row in this.lawnmowers) {
                const mower = this.lawnmowers[row];
                if (mower.active) {
                    mower.x += 0.35;
                    this.playLawnmowerSound();
                    
                    // Kill all zombies in this row behind/at the mower
                    this.zombies.forEach(z => {
                        if (z.row === parseInt(row) && z.x <= mower.x) {
                            z.hp = 0;
                        }
                    });
                    
                    if (mower.x >= 9.5) {
                        mower.active = false;
                    }
                }
            }

            this.render();
        }

        render() {
            const gridColors = Array(100).fill(null);
            const gridIsCoin = Array(100).fill(false); // Coin style represents Suns
            const gridIsPea = Array(100).fill(false);
            const gridIsStrongZombie = Array(100).fill(false);
            const gridText = Array(100).fill('');
            const gridTitle = Array(100).fill('');

            // Draw Divider Rows as dark separators
            const dividers = [2, 4, 6, 8];
            dividers.forEach(row => {
                for (let col = 0; col < 10; col++) {
                    gridColors[row * 10 + col] = 'rgba(0, 0, 0, 0.45)';
                }
            });

            // Draw Lawnmowers at Column 0 of lanes
            for (let r of [1, 3, 5, 7, 9]) {
                const mower = this.lawnmowers[r];
                if (mower.triggered) {
                    if (mower.active) {
                        const col = Math.floor(mower.x);
                        if (col < 10) {
                            const idx = r * 10 + col;
                            gridColors[idx] = '#EF4444'; // Active red mower
                            gridTitle[idx] = 'Активная газонокосилка!';
                        }
                    }
                } else {
                    const idx = r * 10;
                    gridColors[idx] = '#EA580C'; // Inactive orange-red mower
                    gridTitle[idx] = 'Газонокосилка — резервная защита линии';
                }
            }

            // Draw Placed Plants
            for (let idx in this.plants) {
                const plant = this.plants[idx];
                if (plant.hp <= 0) continue;
                
                if (plant.type === 'sunflower') {
                    gridColors[idx] = '#FDE047'; // Yellow
                    gridTitle[idx] = `Подсолнух (Здоровье: ${plant.hp}/4)`;
                } else if (plant.type === 'peashooter') {
                    gridColors[idx] = '#22C55E'; // Green
                    gridTitle[idx] = `Горохострел (Здоровье: ${plant.hp}/4)`;
                } else if (plant.type === 'wallnut') {
                    // Visual health feedback
                    if (plant.hp >= 10) {
                        gridColors[idx] = '#78350F'; // Dark brown
                    } else if (plant.hp >= 5) {
                        gridColors[idx] = '#B45309'; // Medium orange-brown
                    } else {
                        gridColors[idx] = '#F59E0B'; // Damaged amber-yellow
                    }
                    gridTitle[idx] = `Стена-орех (Здоровье: ${plant.hp}/15)`;
                } else if (plant.type === 'potato_mine') {
                    if (this.tickCount >= plant.activeTick) {
                        gridColors[idx] = '#B45309'; // Armed brown
                        gridText[idx] = '🥔';
                        gridTitle[idx] = `Картофельная мина (Заряжена, Здоровье: ${plant.hp}/1)`;
                    } else {
                        gridColors[idx] = '#9CA3AF'; // Unarmed grey
                        gridText[idx] = '🌱';
                        gridTitle[idx] = `Картофельная мина (Заряжается..., Здоровье: ${plant.hp}/1)`;
                    }
                }
            }

            // Draw Pea Projectiles
            this.projectiles.forEach(pea => {
                const col = Math.floor(pea.x);
                if (col >= 0 && col < 10) {
                    const idx = pea.row * 10 + col;
                    // Only color it if the cell doesn't have a plant
                    if (!this.plants[idx]) {
                        gridColors[idx] = '#4ADE80'; // Light Green
                        gridIsPea[idx] = true;
                        gridTitle[idx] = 'Летящий горошек';
                    }
                }
            });

            // Draw Zombies
            this.zombies.forEach(z => {
                if (z.hp <= 0) return;
                const col = Math.floor(z.x);
                if (col >= 0 && col < 10) {
                    const idx = z.row * 10 + col;
                    gridColors[idx] = '#7C3AED'; // Purple Zombie
                    gridTitle[idx] = `Зомби (Здоровье: ${z.hp}/${z.maxHp || 3})`;
                    if (z.isStrong) {
                        gridColors[idx] = '#5B21B6'; // Darker purple for strong zombie
                        gridIsStrongZombie[idx] = true;
                        gridTitle[idx] = `Бронированный зомби (Здоровье: ${z.hp}/${z.maxHp})`;
                    } else if (z.isSpeedy) {
                        gridColors[idx] = '#06B6D4'; // Cyan for speedy zombie
                        gridTitle[idx] = `Быстрый зомби (Здоровье: ${z.hp}/${z.maxHp})`;
                    }
                }
            });

            // Draw Suns (Yellow circles)
            this.suns.forEach(sun => {
                const col = sun.x;
                const row = Math.floor(sun.y);
                if (row >= 0 && row < 10 && col >= 0 && col < 10) {
                    const idx = row * 10 + col;
                    gridColors[idx] = '#FBBF24'; // Golden Sun
                    gridIsCoin[idx] = true;
                    gridTitle[idx] = 'Солнышко! Кликните, чтобы собрать (+25 солнц)';
                }
            });

            // Draw Row 0 (Top UI row)
            // Sun count (cell 0)
            gridColors[0] = '#FEF08A';
            gridText[0] = this.sunCount.toString();
            gridTitle[0] = `Солнышки: ${this.sunCount} (ресурс для покупки растений)`;

            // Potato Mine Card (cell 1)
            gridColors[1] = (this.sunCount >= 25) ? '#FED7AA' : '#71717A';
            gridText[1] = '🥔';
            gridTitle[1] = 'Картофельная мина (25 солнц) — взрывается при контакте (3 сек на взвод)';
            if (this.selectedCard === 'potato_mine') gridColors[1] = '#C2410C';

            // Sunflower Card (cell 2)
            gridColors[2] = (this.sunCount >= 50) ? '#FEF08A' : '#71717A';
            gridText[2] = '🌻';
            gridTitle[2] = 'Подсолнух (50 солнц) — вырабатывает дополнительные солнышки';
            if (this.selectedCard === 'sunflower') gridColors[2] = '#EAB308'; // Highlighted active
            
            // Cherry Bomb Card (cell 3)
            gridColors[3] = (this.sunCount >= 150) ? '#FCA5A5' : '#71717A';
            gridText[3] = '🍒';
            gridTitle[3] = 'Вишневая бомба (150 солнц) — мгновенно взрывает всех зомби в области 3x3';
            if (this.selectedCard === 'cherry_bomb') gridColors[3] = '#DC2626';

            // Peashooter Card (cell 4)
            gridColors[4] = (this.sunCount >= 50) ? '#86EFAC' : '#71717A';
            gridText[4] = '🟢';
            gridTitle[4] = 'Горохострел (50 солнц) — стреляет горошком по зомби';
            if (this.selectedCard === 'peashooter') gridColors[4] = '#15803D'; // Highlighted active
            
            // Wall-nut Card (cell 6)
            gridColors[6] = (this.sunCount >= 50) ? '#FED7AA' : '#71717A';
            gridText[6] = '🛡️';
            gridTitle[6] = 'Стена-орех (50 солнц) — прочная преграда (высокое здоровье)';
            if (this.selectedCard === 'wallnut') gridColors[6] = '#C2410C'; // Highlighted active
            
            // Shovel (cell 8)
            gridColors[8] = '#E5E7EB';
            gridText[8] = '🧹';
            gridTitle[8] = 'Лопата — удалить растение с грядки';
            if (this.selectedCard === 'shovel') gridColors[8] = '#9CA3AF'; // Highlighted active
            
            // Exit (cell 9)
            gridColors[9] = '#FEE2E2'; // Light red
            gridText[9] = '❌';
            gridTitle[9] = 'Выйти из игры и восстановить панель';
            if (this.selectedCard === 'exit') gridColors[9] = '#FCA5A5';

            // Draw Explosion effect if active
            if (this.explosionEffect && this.explosionEffect.ticksLeft > 0) {
                const centerRow = this.explosionEffect.row;
                const centerCol = this.explosionEffect.col;
                for (let r = centerRow - 1; r <= centerRow + 1; r++) {
                    for (let c = centerCol - 1; c <= centerCol + 1; c++) {
                        if (r >= 1 && r < 10 && c >= 0 && c < 10) {
                            const idx = r * 10 + c;
                            gridColors[idx] = '#EF4444'; // Bright Red flash
                            gridText[idx] = '💥';
                        }
                    }
                }
            }

            // Paint elements to DOM
            for (let i = 0; i < 100; i++) {
                const cell = this.cells[i];
                if (!cell) continue;

                const color = gridColors[i];
                const text = gridText[i];
                const title = gridTitle[i];
                
                if (title) {
                    cell.setAttribute('data-pcmc-title', title);
                } else {
                    cell.removeAttribute('data-pcmc-title');
                }
                cell.removeAttribute('title');
                
                // Card affordability visual opacity (Row 0 cells 1, 2, 3, 4, 6)
                let cellOpacity = '1';
                if (i === 1) cellOpacity = (this.sunCount >= 25) ? '1' : '0.4';
                else if (i === 2) cellOpacity = (this.sunCount >= 50) ? '1' : '0.4';
                else if (i === 3) cellOpacity = (this.sunCount >= 150) ? '1' : '0.4';
                else if (i === 4) cellOpacity = (this.sunCount >= 50) ? '1' : '0.4';
                else if (i === 6) cellOpacity = (this.sunCount >= 50) ? '1' : '0.4';
                
                cell.style.opacity = cellOpacity;
                
                if (color) {
                    cell.style.backgroundColor = color;
                    if (text) {
                        cell.innerText = text;
                        cell.style.color = '#000000';
                        
                        const isEmoji = text === '🌻' || text === '🟢' || text === '🛡️' || text === '🧹' || text === '🥔' || text === '🌱' || text === '🍒' || text === '❌' || text === '💥';
                        cell.style.fontSize = isEmoji ? '16px' : '9px';
                        
                        cell.style.fontWeight = 'bold';
                        cell.style.display = 'flex';
                        cell.style.alignItems = 'center';
                        cell.style.justifyContent = 'center';
                    } else {
                        cell.innerText = '';
                    }
                } else {
                    cell.style.backgroundColor = 'rgba(0, 0, 0, 0.15)';
                    cell.innerText = '';
                }

                // Apply strong zombie border outline
                if (gridIsStrongZombie[i]) {
                    cell.style.outline = '2px solid #FBBF24'; // Golden outline
                    cell.style.outlineOffset = '-2px';
                } else {
                    cell.style.outline = '';
                    cell.style.outlineOffset = '';
                }

                // Apply circular/scale transformations for Suns and Projectiles
                if (gridIsCoin[i]) {
                    // Sun
                    cell.style.borderRadius = '50%';
                    cell.style.transform = 'scale(0.75)';
                } else if (gridIsPea[i]) {
                    // Pea
                    cell.style.borderRadius = '50%';
                    cell.style.transform = 'scale(0.35)';
                } else {
                    // Normal square block
                    cell.style.borderRadius = '';
                    cell.style.transform = '';
                }
            }
        }

        handleCellClick(e) {
            e.preventDefault();
            e.stopPropagation();

            if (!this.isRunning || this.isPaused || !this.isFocused) return;

            const cellEl = e.target.closest('[data-idx]');
            if (!cellEl) return;
            
            const idx = parseInt(cellEl.getAttribute('data-idx'));
            const row = Math.floor(idx / 10);
            const col = idx % 10;

            // 1. Check Sun collection click
            // Suns can land anywhere, including divider rows and columns
            const sunIdx = this.suns.findIndex(sun => sun.x === col && Math.floor(sun.y) === row);
            if (sunIdx !== -1) {
                this.sunCount += 25;
                this.suns.splice(sunIdx, 1);
                this.playSunSound();
                this.render();
                return;
            }

            // 2. Check UI row card click (Row 0)
            if (row === 0) {
                if (col === 1) {
                    // Potato Mine Card
                    if (this.sunCount >= 25) {
                        this.selectedCard = (this.selectedCard === 'potato_mine') ? null : 'potato_mine';
                    } else {
                        this.playBeep(150, 'sawtooth', 0.15); // Buzzer
                    }
                } else if (col === 2) {
                    // Sunflower Card
                    if (this.sunCount >= 50) {
                        this.selectedCard = (this.selectedCard === 'sunflower') ? null : 'sunflower';
                    } else {
                        this.playBeep(150, 'sawtooth', 0.15); // Buzzer
                    }
                } else if (col === 3) {
                    // Cherry Bomb Card
                    if (this.sunCount >= 150) {
                        this.selectedCard = (this.selectedCard === 'cherry_bomb') ? null : 'cherry_bomb';
                    } else {
                        this.playBeep(150, 'sawtooth', 0.15); // Buzzer
                    }
                } else if (col === 4) {
                    // Peashooter Card
                    if (this.sunCount >= 50) {
                        this.selectedCard = (this.selectedCard === 'peashooter') ? null : 'peashooter';
                    } else {
                        this.playBeep(150, 'sawtooth', 0.15); // Buzzer
                    }
                } else if (col === 6) {
                    // Wall-nut Card
                    if (this.sunCount >= 50) {
                        this.selectedCard = (this.selectedCard === 'wallnut') ? null : 'wallnut';
                    } else {
                        this.playBeep(150, 'sawtooth', 0.15); // Buzzer
                    }
                } else if (col === 8) {
                    // Shovel
                    this.selectedCard = (this.selectedCard === 'shovel') ? null : 'shovel';
                } else if (col === 9) {
                    // Exit Game
                    this.stop();
                    return;
                }
                this.render();
                return;
            }

            // 3. Battlefield clicks (rows 1, 3, 5, 7, 9 and cols 1 to 9)
            const activeLanes = [1, 3, 5, 7, 9];
            if (activeLanes.includes(row) && col >= 1 && col <= 9) {
                const plantIdx = row * 10 + col;
                const existingPlant = this.plants[plantIdx];

                if (this.selectedCard === 'shovel') {
                    if (existingPlant) {
                        // Return 50% of the cost (25 suns)
                        this.sunCount += 25;
                        delete this.plants[plantIdx];
                        this.playPlantSound();
                        this.selectedCard = null;
                    }
                } else if (this.selectedCard === 'potato_mine') {
                    if (!existingPlant && this.sunCount >= 25) {
                        this.sunCount -= 25;
                        this.plants[plantIdx] = {
                            type: 'potato_mine',
                            hp: 1,
                            activeTick: this.tickCount + 30
                        };
                        this.playPlantSound();
                        this.selectedCard = null;
                    }
                } else if (this.selectedCard === 'sunflower') {
                    if (!existingPlant && this.sunCount >= 50) {
                        this.sunCount -= 50;
                        this.plants[plantIdx] = {
                            type: 'sunflower',
                            hp: 4,
                            lastSunTick: this.tickCount
                        };
                        this.playPlantSound();
                        this.selectedCard = null;
                    }
                } else if (this.selectedCard === 'cherry_bomb') {
                    if (!existingPlant && this.sunCount >= 150) {
                        this.sunCount -= 150;
                        this.playBeep(180, 'sawtooth', 0.4, 50); // Explosion sound
                        
                        // Explode 3x3 area
                        const targetRow = row;
                        const targetCol = col;
                        
                        // Kill/damage all zombies in 3x3 area
                        this.zombies.forEach(z => {
                            if (z.hp > 0 && Math.abs(z.row - targetRow) <= 1 && Math.abs(z.x - targetCol) <= 1.5) {
                                z.hp = 0; // Instant kill in explosion zone
                            }
                        });
                        
                        // Create explosion visual effect
                        this.explosionEffect = {
                            row: targetRow,
                            col: targetCol,
                            ticksLeft: 3
                        };
                        
                        this.selectedCard = null;
                    }
                } else if (this.selectedCard === 'peashooter') {
                    if (!existingPlant && this.sunCount >= 50) {
                        this.sunCount -= 50;
                        this.plants[plantIdx] = {
                            type: 'peashooter',
                            hp: 4,
                            lastShootTick: this.tickCount - 15 // Shoot soon
                        };
                        this.playPlantSound();
                        this.selectedCard = null;
                    }
                } else if (this.selectedCard === 'wallnut') {
                    if (!existingPlant && this.sunCount >= 50) {
                        this.sunCount -= 50;
                        this.plants[plantIdx] = {
                            type: 'wallnut',
                            hp: 15
                        };
                        this.playPlantSound();
                        this.selectedCard = null;
                    }
                }
                this.render();
            }
        }

        focus() {
            if (this.isFocused) return;
            this.isFocused = true;
            this.panelEl.style.zIndex = '1000';
            window.addEventListener('keydown', this.handleKeyDown, true);
            if (!this.wasManuallyPaused) {
                this.isPaused = false;
                this.panelEl.style.boxShadow = this.originalGlow;
            }
            this.render();
        }

        defocus() {
            if (!this.isFocused) return;
            this.isFocused = false;
            this.panelEl.style.zIndex = '';
            window.removeEventListener('keydown', this.handleKeyDown, true);
            this.isPaused = true;
            this.panelEl.style.boxShadow = '0 0 10px rgba(255, 255, 255, 0.2)';
            this.render();
        }

        togglePause() {
            this.wasManuallyPaused = !this.wasManuallyPaused;
            this.isPaused = this.wasManuallyPaused;
            if (this.isPaused) {
                this.panelEl.style.boxShadow = '0 0 10px rgba(255, 255, 255, 0.2)';
            } else {
                this.panelEl.style.boxShadow = this.originalGlow;
            }
            this.render();
        }

        handlePanelClick(e) {
            if (!this.isRunning) return;
            this.focus();
        }

        handleKeyDown(e) {
            const key = e.key.toLowerCase();
            if (key === 'p') {
                e.preventDefault();
                e.stopPropagation();
                this.togglePause();
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                this.stop();
                return;
            }
            if (this.isPaused) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
        }

        handleClickOutside(e) {
            if (!this.isRunning) return;
            if (!this.panelEl.contains(e.target)) {
                this.defocus();
            }
        }

        gameOver() {
            this.isRunning = false;
            clearInterval(this.gameInterval);
            this.playDefeatSound();

            // Flash red on all cells
            this.cells.forEach(cell => {
                cell.style.backgroundColor = '#991B1B';
            });

            setTimeout(() => {
                const message = `Зомби съели ваши мозги! \nНабранные очки: ${this.score}`;
                if (window.PCMC_UI && window.PCMC_UI.showDialog) {
                    window.PCMC_UI.showDialog("Конец игры", message, [
                        { label: "OK", primary: true, action: () => this.stop() }
                    ]);
                } else {
                    alert(message);
                    this.stop();
                }
            }, 250);
        }

        stop() {
            this.isRunning = false;
            clearInterval(this.gameInterval);

            this.gridEl.removeEventListener('click', this.handleCellClick, true);
            window.removeEventListener('keydown', this.handleKeyDown, true);
            window.removeEventListener('mousedown', this.handleClickOutside, true);
            this.panelEl.removeEventListener('mousedown', this.handlePanelClick, true);

            if (activeGame === this) {
                activeGame = null;
            }

            if (this.panelEl._gameInstance === this) {
                this.panelEl._gameInstance = null;
            }

            // Restore original lock state
            if (this.panelData) {
                this.panelData.isLocked = this.originalIsLocked;
            }

            if (this.restoreCallback) {
                this.restoreCallback(this.panelEl, this.panelData);
            }
        }
    }

    return {
        start(panelEl, panelData, restoreCallback) {
            const game = new PvZGame(panelEl, panelData, restoreCallback);
            game.start();
        }
    };
})();
