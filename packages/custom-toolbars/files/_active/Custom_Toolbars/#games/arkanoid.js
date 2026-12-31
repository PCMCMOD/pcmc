window.PCMC_CustomToolbars_Arkanoid = (function() {
    let activeGame = null;

    class ArkanoidGame {
        constructor(panelEl, panelData, restoreCallback) {
            this.panelEl = panelEl;
            this.panelData = panelData;
            this.restoreCallback = restoreCallback;
            this.gridEl = panelEl.querySelector('.custom-toolbar-grid');
            this.cells = Array.from(this.gridEl.children); // 100 elements
            this.score = 0;
            this.lives = 3;
            
            // Paddle at bottom row (row 9), 3 cells wide
            this.px = 4; // Columns 4, 5, 6
            
            // Ball position and velocity
            this.ball = { x: 5, y: 8 };
            this.ballVel = { vx: 1, vy: -1 };
            
            // Bricks: rows 0, 1, 2, 3
            this.bricks = Array(100).fill(false);
            for (let i = 0; i < 40; i++) {
                this.bricks[i] = true;
            }
            
            this.isRunning = false;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.originalGlow = '0 0 15px rgba(6, 182, 212, 0.4)';
            this.gameInterval = null;
            this.speed = 220; // ms per tick
            this.audioCtx = null;
            this.isResettingBall = false;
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
                
                gain.gain.setValueAtTime(0.08, this.audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + duration);
                
                osc.connect(gain);
                gain.connect(this.audioCtx.destination);
                
                osc.start();
                osc.stop(this.audioCtx.currentTime + duration);
            } catch (e) {
                console.warn("Audio Context beep error:", e);
            }
        }

        playPaddleHitSound() {
            this.playBeep(440, 'sine', 0.1);
        }

        playWallHitSound() {
            this.playBeep(330, 'sine', 0.08);
        }

        playBrickHitSound() {
            this.playBeep(700, 'sine', 0.12, 1000);
        }

        playLoseLifeSound() {
            this.playBeep(220, 'sawtooth', 0.3);
        }

        playGameOverSound() {
            this.playBeep(120, 'sawtooth', 0.6, 60);
        }

        playWinSound() {
            // Little win arpeggio
            setTimeout(() => this.playBeep(523.25, 'sine', 0.15), 0); // C5
            setTimeout(() => this.playBeep(659.25, 'sine', 0.15), 150); // E5
            setTimeout(() => this.playBeep(783.99, 'sine', 0.15), 300); // G5
            setTimeout(() => this.playBeep(1046.50, 'sine', 0.3), 450); // C6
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
            this.lives = 3;
            this.px = 4;
            this.ball = { x: 5, y: 8 };
            this.ballVel = { vx: 1, vy: -1 };
            this.isResettingBall = false;
            
            this.bricks = Array(100).fill(false);
            for (let i = 0; i < 40; i++) {
                this.bricks[i] = true;
            }

            // Disable pointer events on cells so that hover and clicks don't interfere
            this.cells.forEach(cell => {
                cell.style.pointerEvents = 'none';
                cell.style.opacity = '1'; // Reset opacity so spacers are visible!
                cell.classList.remove('spacer-cell'); // Remove CSS spacer-cell
                cell.innerHTML = '';
                cell.style.transition = 'none';
                cell.style.border = '1px solid rgba(255, 255, 255, 0.05)';
            });

            this.panelEl.style.boxShadow = this.originalGlow;
            
            this.handleKeyDown = this.handleKeyDown.bind(this);
            this.handleClickOutside = this.handleClickOutside.bind(this);
            this.handlePanelClick = this.handlePanelClick.bind(this);
            
            window.addEventListener('keydown', this.handleKeyDown, true);
            window.addEventListener('mousedown', this.handleClickOutside, true);
            this.panelEl.addEventListener('mousedown', this.handlePanelClick, true);

            this.render();
            this.gameInterval = setInterval(() => this.tick(), this.speed);
        }

        tick() {
            if (!this.isRunning || this.isResettingBall || this.isPaused) return;

            let newX = this.ball.x + this.ballVel.vx;
            let newY = this.ball.y + this.ballVel.vy;

            // 1. Wall Bounces (Left/Right)
            if (newX < 0) {
                newX = 0;
                this.ballVel.vx = -this.ballVel.vx;
                this.playWallHitSound();
            } else if (newX >= 10) {
                newX = 9;
                this.ballVel.vx = -this.ballVel.vx;
                this.playWallHitSound();
            }

            // 2. Wall Bounce (Top)
            if (newY < 0) {
                newY = 0;
                this.ballVel.vy = -this.ballVel.vy;
                this.playWallHitSound();
            }

            // 3. Brick Collision (Rows 0-3)
            if (newY < 4) {
                const brickIndex = newY * 10 + newX;
                if (this.bricks[brickIndex]) {
                    this.bricks[brickIndex] = false;
                    this.playBrickHitSound();
                    
                    // Row-based score: row 0: 40pts, row 1: 30pts, row 2: 20pts, row 3: 10pts
                    const rowPoints = (4 - newY) * 10;
                    this.score += rowPoints;
                    
                    this.ballVel.vy = -this.ballVel.vy;
                    newY = this.ball.y + this.ballVel.vy;
                    
                    // Check Victory
                    const anyBricksLeft = this.bricks.slice(0, 40).some(b => b);
                    if (!anyBricksLeft) {
                        this.gameOver(true);
                        return;
                    }
                }
            }

            // 4. Paddle Collision (Row 9)
            if (newY === 9) {
                if (newX >= this.px && newX <= this.px + 2) {
                    this.playPaddleHitSound();
                    this.ballVel.vy = -1; // Bounce up
                    
                    // Alter vx direction slightly based on which part of paddle is hit
                    if (newX === this.px) {
                        this.ballVel.vx = -1; // Hit left part -> move left
                    } else if (newX === this.px + 2) {
                        this.ballVel.vx = 1;  // Hit right part -> move right
                    }
                    
                    newY = 8;
                }
            }

            // 5. Ball Out (Bottom)
            if (newY > 9) {
                this.playLoseLifeSound();
                this.lives--;
                
                if (this.lives <= 0) {
                    this.gameOver(false);
                    return;
                } else {
                    this.resetBall();
                    return;
                }
            }

            this.ball.x = newX;
            this.ball.y = newY;
            this.render();
        }

        resetBall() {
            this.isResettingBall = true;
            this.ball = { x: this.px + 1, y: 8 };
            this.ballVel = { vx: 1, vy: -1 };
            this.render();
            
            setTimeout(() => {
                this.isResettingBall = false;
            }, 1000);
        }

        render() {
            for (let i = 0; i < 100; i++) {
                const cell = this.cells[i];
                if (!cell) continue;

                cell.style.opacity = '1';
                cell.innerHTML = '';

                const x = i % 10;
                const y = Math.floor(i / 10);

                const isPaddle = (y === 9 && x >= this.px && x <= this.px + 2);
                const isBall = (this.ball.x === x && this.ball.y === y);
                const isBrick = (y < 4 && this.bricks[i]);

                if (isBall) {
                    cell.style.backgroundColor = '#FFFFFF';
                    cell.style.borderRadius = '50%';
                } else if (isPaddle) {
                    cell.style.backgroundColor = '#06B6D4'; // Cyan paddle
                    cell.style.borderRadius = '4px';
                } else if (isBrick) {
                    // Row colors
                    if (y === 0) cell.style.backgroundColor = '#EF4444'; // Red
                    else if (y === 1) cell.style.backgroundColor = '#F97316'; // Orange
                    else if (y === 2) cell.style.backgroundColor = '#EAB308'; // Yellow
                    else cell.style.backgroundColor = '#3B82F6'; // Blue
                    cell.style.borderRadius = '2px';
                } else {
                    cell.style.backgroundColor = 'rgba(0, 0, 0, 0.2)';
                    cell.style.borderRadius = '4px';
                }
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

            if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
            }

            if (key === 'arrowleft' || key === 'a') {
                this.px = Math.max(0, this.px - 1);
                this.render();
            } else if (key === 'arrowright' || key === 'd') {
                this.px = Math.min(7, this.px + 1);
                this.render();
            }
        }

        handleClickOutside(e) {
            if (!this.isRunning) return;
            if (!this.panelEl.contains(e.target)) {
                this.defocus();
            }
        }

        gameOver(won = false) {
            this.isRunning = false;
            clearInterval(this.gameInterval);

            if (won) this.playWinSound();
            else this.playGameOverSound();

            this.cells.forEach(cell => {
                cell.style.backgroundColor = won ? '#10B981' : '#EF4444';
            });

            setTimeout(() => {
                const message = won 
                    ? `Поздравляем! Вы прошли Арканоид! \nСчёт: ${this.score}` 
                    : `Игра окончена! \nСчёт: ${this.score}`;
                
                if (window.PCMC_UI && window.PCMC_UI.showDialog) {
                    window.PCMC_UI.showDialog(won ? "Победа!" : "Игра окончена", message, [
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
            const game = new ArkanoidGame(panelEl, panelData, restoreCallback);
            game.start();
        }
    };
})();
