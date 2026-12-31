window.PCMC_CustomToolbars_Mario = (function() {
    let activeGame = null;

    class MarioGame {
        constructor(panelEl, panelData, restoreCallback) {
            this.panelEl = panelEl;
            this.panelData = panelData;
            this.restoreCallback = restoreCallback;
            this.gridEl = panelEl.querySelector('.custom-toolbar-grid');
            this.cells = Array.from(this.gridEl.children); // 100 elements
            this.score = 0;
            
            // Mario state
            this.marioX = 2.0;
            this.marioY = 8.0; // stands on ground (row 9)
            this.marioVy = 0.0;
            this.isGrounded = true;
            this.scrollX = 0;
            
            this.isRunning = false;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.originalGlow = '0 0 15px rgba(239, 68, 68, 0.4)';
            this.gameInterval = null;
            this.speed = 90; // ms per frame tick
            this.audioCtx = null;
            
            // Keyboard states
            this.keys = { left: false, right: false, up: false };
            
            // Goombas
            this.goombas = [];
            
            // Level Map
            this.levelWidth = 90;
            this.levelMap = [];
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
                
                gain.gain.setValueAtTime(0.06, this.audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + duration);
                
                osc.connect(gain);
                gain.connect(this.audioCtx.destination);
                
                osc.start();
                osc.stop(this.audioCtx.currentTime + duration);
            } catch (e) {
                console.warn("Audio Context beep error:", e);
            }
        }

        playJumpSound() {
            // Sliding sweep upwards
            this.playBeep(180, 'triangle', 0.16, 580);
        }

        playCoinSound() {
            // High-pitched double ding
            this.playBeep(987.77, 'sine', 0.08); // B5
            setTimeout(() => {
                if (this.isRunning) {
                    this.playBeep(1318.51, 'sine', 0.15); // E6
                }
            }, 60);
        }

        playStompSound() {
            // Low noise stomp
            this.playBeep(110, 'triangle', 0.06, 40);
        }

        playDeathSound() {
            // Sad slide down
            this.playBeep(220, 'sawtooth', 0.4, 60);
        }

        playWinSound() {
            // Victory fan-fare
            const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99]; // C-E-G-C-E-G
            notes.forEach((freq, index) => {
                setTimeout(() => {
                    this.playBeep(freq, 'sine', 0.12);
                }, index * 90);
            });
        }

        initLevel() {
            this.levelMap = Array(this.levelWidth).fill(null).map(() => Array(10).fill(0));
            
            // Ground (row 9)
            for (let x = 0; x < this.levelWidth; x++) {
                // Pits (holes) at columns 24-25 and 50-51
                if ((x >= 24 && x <= 25) || (x >= 50 && x <= 51)) {
                    this.levelMap[x][9] = 0; // Pit
                } else {
                    this.levelMap[x][9] = 1; // Ground
                }
            }
            
            // Pipes (4)
            // Pipe 1: col 16, height 2 (rows 8, 7)
            this.levelMap[16][8] = 4;
            this.levelMap[16][7] = 4;
            
            // Pipe 2: col 29, height 3 (rows 8, 7, 6)
            this.levelMap[29][8] = 4;
            this.levelMap[29][7] = 4;
            this.levelMap[29][6] = 4;

            // Pipe 3: col 45, height 2 (rows 8, 7)
            this.levelMap[45][8] = 4;
            this.levelMap[45][7] = 4;

            // Bricks (2) and Question blocks (3)
            // Structure 1: rows 5, cols 8-12
            this.levelMap[8][5] = 2; // Brick
            this.levelMap[9][5] = 3; // Question
            this.levelMap[10][5] = 2; // Brick
            this.levelMap[11][5] = 3; // Question
            this.levelMap[12][5] = 2; // Brick


            // Structure 2: rows 5, cols 35-40
            this.levelMap[35][5] = 2;
            this.levelMap[36][5] = 3; // Question
            this.levelMap[37][5] = 3;
            this.levelMap[38][5] = 2;
            this.levelMap[39][5] = 3; // Question
            this.levelMap[40][5] = 2;

            // Structure 3: rows 5, cols 56-59
            this.levelMap[56][5] = 2;
            this.levelMap[57][5] = 3;
            this.levelMap[58][5] = 3;
            this.levelMap[59][5] = 2;
            
            // Flagpole (7) at col 72
            for (let y = 1; y <= 8; y++) {
                this.levelMap[72][y] = 7;
            }
            
            // Castle (8) at cols 76-78
            for (let x = 76; x <= 78; x++) {
                this.levelMap[x][8] = 8;
                this.levelMap[x][7] = 8;
            }
            this.levelMap[77][6] = 8; // Middle tower

            // Spawn Goombas
            this.goombas = [
                { x: 14.5, y: 9.0, alive: true, dir: -1 },
                { x: 21.0, y: 9.0, alive: true, dir: -1 },
                { x: 33.5, y: 9.0, alive: true, dir: -1 },
                { x: 41.0, y: 9.0, alive: true, dir: -1 },
                { x: 54.0, y: 9.0, alive: true, dir: -1 },
                { x: 63.5, y: 9.0, alive: true, dir: -1 }
            ];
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
            this.score = 0;
            this.marioX = 2.0;
            this.marioY = 8.0;
            this.marioVy = 0.0;
            this.isGrounded = true;
            this.scrollX = 0;
            
            this.keys = { left: false, right: false, up: false };
            this.initLevel();

            // Disable cell pointer events and format styling
            this.cells.forEach(cell => {
                cell.style.pointerEvents = 'none';
                cell.style.opacity = '1';
                cell.classList.remove('spacer-cell');
                cell.innerHTML = '';
                cell.style.transition = 'none';
                cell.style.border = '1px solid rgba(255, 255, 255, 0.05)';
            });

            this.panelEl.style.boxShadow = this.originalGlow;

            this.handleKeyDown = this.handleKeyDown.bind(this);
            this.handleKeyUp = this.handleKeyUp.bind(this);
            this.handleClickOutside = this.handleClickOutside.bind(this);
            this.handlePanelClick = this.handlePanelClick.bind(this);
            
            window.addEventListener('keydown', this.handleKeyDown, true);
            window.addEventListener('keyup', this.handleKeyUp, true);
            window.addEventListener('mousedown', this.handleClickOutside, true);
            this.panelEl.addEventListener('mousedown', this.handlePanelClick, true);

            this.render();
            this.gameInterval = setInterval(() => this.tick(), this.speed);
        }

        isSolid(col, row) {
            if (row < 0) return false;
            if (row >= 10) return true; // Pit bottom is solid
            if (col < 0 || col >= this.levelWidth) return true; // Level boundaries are solid
            
            const val = this.levelMap[col][row];
            // Solid blocks: Ground (1), Brick (2), Question (3), Pipe (4), Castle (8), Used block (9)
            return (val === 1 || val === 2 || val === 3 || val === 4 || val === 8 || val === 9);
        }

        isWallSolid(x, y) {
            const col = Math.floor(x);
            const rowBottom = Math.floor(y - 0.05);
            const rowTop = Math.floor(y - 0.95);
            return this.isSolid(col, rowBottom) || this.isSolid(col, rowTop);
        }

        isGroundSolid(x, y) {
            const row = Math.floor(y);
            return this.isSolid(Math.floor(x), row);
        }

        isCeilingSolid(x, y) {
            const row = Math.floor(y - 1.0);
            return this.isSolid(Math.floor(x), row);
        }

        tick() {
            if (!this.isRunning || this.isPaused) return;

            // 1. Pit check
            if (this.marioY >= 9.5) {
                this.gameOver();
                return;
            }

            // 2. Horizontal movement
            if (this.keys.left) {
                const newX = this.marioX - 0.35;
                if (newX >= 0 && !this.isWallSolid(newX, this.marioY)) {
                    this.marioX = newX;
                }
            }
            if (this.keys.right) {
                const newX = this.marioX + 0.35;
                if (newX < this.levelWidth && !this.isWallSolid(newX, this.marioY)) {
                    this.marioX = newX;
                }
            }

            // 3. Vertical gravity & landing
            this.marioVy += 0.14;
            if (this.marioVy > 1.2) this.marioVy = 1.2;
            const wasFallingInAir = !this.isGrounded && (this.marioVy >= 0);
            const newY = this.marioY + this.marioVy;

            if (this.marioVy >= 0) { // falling
                // Check all rows from Math.floor(this.marioY) to Math.floor(newY) for ground
                let landedRow = -1;
                for (let r = Math.floor(this.marioY); r <= Math.floor(newY); r++) {
                    if (this.isSolid(Math.floor(this.marioX), r)) {
                        landedRow = r;
                        break;
                    }
                }

                if (landedRow !== -1) {
                    this.marioY = landedRow;
                    this.marioVy = 0;
                    this.isGrounded = true;
                } else {
                    this.marioY = newY;
                    this.isGrounded = false;
                }
            } else { // jumping up
                // Check all rows from Math.floor(this.marioY - 1.0) down to Math.floor(newY - 1.0) for ceiling
                let hitCeilingRow = -1;
                for (let r = Math.floor(this.marioY - 1.0); r >= Math.floor(newY - 1.0); r--) {
                    if (this.isSolid(Math.floor(this.marioX), r)) {
                        hitCeilingRow = r;
                        break;
                    }
                }

                if (hitCeilingRow !== -1) {
                    // Hit ceiling block from below!
                    const colL = Math.floor(this.marioX - 0.25);
                    const colR = Math.floor(this.marioX + 0.25);
                    
                    // Prioritize hit column
                    const colToHit = this.isSolid(colL, hitCeilingRow) ? colL : colR;
                    const blockVal = this.levelMap[colToHit][hitCeilingRow];
                    
                    if (blockVal === 3) { // Question block
                        this.levelMap[colToHit][hitCeilingRow] = 9; // Used block
                        this.playStompSound(); // Bump sound instead of coin sound
                        
                        // Spawn coin above the block (stays there for Mario to collect)
                        const coinRow = hitCeilingRow - 1;
                        if (coinRow >= 0 && this.levelMap[colToHit][coinRow] === 0) {
                            this.levelMap[colToHit][coinRow] = 6; // Show coin
                        }
                    } else if (blockVal === 2) { // Brick block
                        this.levelMap[colToHit][hitCeilingRow] = 0; // Destroy brick
                        this.score += 50;
                        this.playStompSound();
                    } else {
                        this.playStompSound();
                    }
                    
                    this.marioVy = 0;
                } else {
                    this.marioY = newY;
                    this.isGrounded = false;
                }
            }

            // Jump trigger
            if (this.keys.up && this.isGrounded) {
                this.marioVy = -1.15;
                this.isGrounded = false;
                this.playJumpSound();
            }

            // 4. Coin Collection Check
            const marioCol = Math.floor(this.marioX);
            const marioRow = Math.floor(this.marioY - 0.5);
            if (marioCol >= 0 && marioCol < this.levelWidth && marioRow >= 0 && marioRow < 10) {
                if (this.levelMap[marioCol][marioRow] === 6) {
                    this.levelMap[marioCol][marioRow] = 0; // Collect
                    this.score += 200;
                    this.playCoinSound();
                }
            }

            // 5. Update Goombas
            this.goombas.forEach(goomba => {
                if (!goomba.alive) return;

                // Move Goomba
                goomba.x += 0.15 * goomba.dir;

                // Reverse on walls
                const colAhead = Math.floor(goomba.x + goomba.dir * 0.4);
                if (this.isSolid(colAhead, 8)) {
                    goomba.dir *= -1;
                }

                // Collision with Mario
                const distX = Math.abs(this.marioX - goomba.x);
                const distY = Math.abs(this.marioY - goomba.y);

                if (distX < 0.75 && distY < 0.75) {
                    if (wasFallingInAir) {
                        // Squish Goomba!
                        goomba.alive = false;
                        this.marioVy = -0.75; // bounce Mario Y
                        this.score += 500;
                        this.playStompSound();
                    } else {
                        // Mario dies!
                        this.gameOver();
                    }
                }
            });

            // 6. Win check (Flagpole is at col 72)
            if (Math.floor(this.marioX) === 72) {
                this.gameWin();
                return;
            }

            this.render();
        }

        render() {
            // Center camera scroll position
            this.scrollX = Math.max(0, Math.floor(this.marioX - 3));
            if (this.scrollX + 10 > this.levelWidth) {
                this.scrollX = this.levelWidth - 10;
            }

            const gridColors = Array(100).fill(null);
            const gridIsCoin = Array(100).fill(false);

            // Draw level elements
            for (let screenX = 0; screenX < 10; screenX++) {
                const levelX = this.scrollX + screenX;
                if (levelX < 0 || levelX >= this.levelWidth) continue;

                for (let y = 0; y < 10; y++) {
                    const idx = y * 10 + screenX;
                    const block = this.levelMap[levelX][y];

                    if (block === 1) {
                        gridColors[idx] = '#78350F'; // Ground (Brown)
                    } else if (block === 2) {
                        gridColors[idx] = '#B45309'; // Brick (Orange)
                    } else if (block === 3) {
                        gridColors[idx] = '#EAB308'; // Question block (Gold)
                    } else if (block === 4) {
                        gridColors[idx] = '#10B981'; // Pipe (Green)
                    } else if (block === 6) {
                        gridColors[idx] = '#FBBF24'; // Coin (Yellow)
                        gridIsCoin[idx] = true;
                    } else if (block === 7) {
                        gridColors[idx] = '#9CA3AF'; // Flagpole (Gray)
                    } else if (block === 8) {
                        gridColors[idx] = '#4B5563'; // Castle (Dark gray)
                    } else if (block === 9) {
                        gridColors[idx] = '#6B7280'; // Used Question block
                    }
                }
            }

            // Draw Goombas
            this.goombas.forEach(goomba => {
                if (!goomba.alive) return;
                const scrX = Math.floor(goomba.x - this.scrollX);
                const scrY = Math.floor(goomba.y - 0.5);
                if (scrX >= 0 && scrX < 10 && scrY >= 0 && scrY < 10) {
                    const idx = scrY * 10 + scrX;
                    gridColors[idx] = '#991B1B'; // Maroon enemy Goomba
                }
            });

            // Draw Mario
            const marioScrX = Math.floor(this.marioX - this.scrollX);
            const marioScrY = Math.floor(this.marioY - 0.5);
            if (marioScrX >= 0 && marioScrX < 10 && marioScrY >= 0 && marioScrY < 10) {
                const idx = marioScrY * 10 + marioScrX;
                gridColors[idx] = '#EF4444'; // Red Mario
            }

            // Paint elements to DOM
            for (let i = 0; i < 100; i++) {
                const cell = this.cells[i];
                if (!cell) continue;

                cell.style.opacity = '1';

                const color = gridColors[i];
                if (color) {
                    cell.style.backgroundColor = color;
                    cell.style.color = '#FFFFFF';
                    cell.innerText = '';
                } else {
                    cell.style.backgroundColor = 'rgba(0, 0, 0, 0.2)';
                    cell.innerText = '';
                }

                if (gridIsCoin[i]) {
                    cell.style.borderRadius = '50%';
                    cell.style.transform = 'scale(0.6)';
                } else {
                    cell.style.borderRadius = '';
                    cell.style.transform = '';
                }
            }
        }

        focus() {
            if (this.isFocused) return;
            this.isFocused = true;
            this.panelEl.style.zIndex = '1000';
            window.addEventListener('keydown', this.handleKeyDown, true);
            window.addEventListener('keyup', this.handleKeyUp, true);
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
            window.removeEventListener('keyup', this.handleKeyUp, true);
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

            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', ' ', 'Escape'].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
            }

            if (key === 'arrowleft' || key === 'a') {
                this.keys.left = true;
            } else if (key === 'arrowright' || key === 'd') {
                this.keys.right = true;
            } else if (key === 'arrowup' || key === 'w' || e.key === ' ') {
                this.keys.up = true;
            }
        }

        handleKeyUp(e) {
            if (this.isPaused) {
                return;
            }
            const key = e.key.toLowerCase();
            if (key === 'arrowleft' || key === 'a') {
                this.keys.left = false;
            } else if (key === 'arrowright' || key === 'd') {
                this.keys.right = false;
            } else if (key === 'arrowup' || key === 'w' || e.key === ' ') {
                this.keys.up = false;
            }
        }

        handleClickOutside(e) {
            if (!this.isRunning) return;
            if (!this.panelEl.contains(e.target)) {
                this.defocus();
            }
        }

        gameWin() {
            this.isRunning = false;
            clearInterval(this.gameInterval);
            this.playWinSound();

            // Slide down flag and walk to castle animation
            let animCount = 0;
            const animInterval = setInterval(() => {
                animCount++;
                if (this.marioY < 8.0) {
                    this.marioY += 0.5; // Slide down
                } else if (this.marioX < 76.5) {
                    this.marioX += 0.25; // Walk right
                } else {
                    clearInterval(animInterval);
                    this.showVictoryDialog();
                    return;
                }
                this.render();
            }, 100);
        }

        showVictoryDialog() {
            const message = `Вы прошли Уровень 1! \nИтоговый счет: ${this.score}`;
            if (window.PCMC_UI && window.PCMC_UI.showDialog) {
                window.PCMC_UI.showDialog("Победа!", message, [
                    { label: "OK", primary: true, action: () => this.stop() }
                ]);
            } else {
                alert(message);
                this.stop();
            }
        }

        gameOver() {
            this.isRunning = false;
            clearInterval(this.gameInterval);
            this.playDeathSound();

            this.cells.forEach(cell => {
                cell.style.backgroundColor = '#EF4444'; // Red flash
            });

            setTimeout(() => {
                const message = `Вы погибли! \nСчет: ${this.score}`;
                if (window.PCMC_UI && window.PCMC_UI.showDialog) {
                    window.PCMC_UI.showDialog("Игра окончена", message, [
                        { label: "OK", primary: true, action: () => this.stop() }
                    ]);
                } else {
                    alert(message);
                    this.stop();
                }
            }, 200);
        }

        stop() {
            this.isRunning = false;
            clearInterval(this.gameInterval);

            window.removeEventListener('keydown', this.handleKeyDown, true);
            window.removeEventListener('keyup', this.handleKeyUp, true);
            window.removeEventListener('mousedown', this.handleClickOutside, true);
            this.panelEl.removeEventListener('mousedown', this.handlePanelClick, true);

            if (this.panelEl._gameInstance === this) {
                this.panelEl._gameInstance = null;
            }

            if (this.restoreCallback) {
                this.restoreCallback(this.panelEl, this.panelData);
            }
        }
    }

    return {
        start(panelEl, panelData, restoreCallback) {
            const game = new MarioGame(panelEl, panelData, restoreCallback);
            game.start();
        }
    };
})();
