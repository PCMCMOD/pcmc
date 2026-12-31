window.PCMC_CustomToolbars_Flappy = (function() {
    let activeGame = null;

    class FlappyGame {
        constructor(panelEl, panelData, restoreCallback) {
            this.panelEl = panelEl;
            this.panelData = panelData;
            this.restoreCallback = restoreCallback;
            this.gridEl = panelEl.querySelector('.custom-toolbar-grid');
            this.cells = Array.from(this.gridEl.children); // 100 elements
            this.score = 0;
            
            // Bird state
            this.birdY = 4;
            
            // Pipes: list of { x, gapY }
            this.pipes = [];
            this.tickCount = 0;
            
            this.isRunning = false;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.originalGlow = '0 0 15px rgba(234, 179, 8, 0.4)';
            this.gameInterval = null;
            this.speed = 170; // ms per tick
            this.audioCtx = null;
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
            this.playBeep(350, 'sine', 0.08, 550);
        }

        playScoreSound() {
            this.playBeep(880, 'sine', 0.12);
        }

        playCrashSound() {
            this.playBeep(120, 'sawtooth', 0.4);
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
            this.birdY = 4;
            this.pipes = [];
            this.tickCount = 0;

            // Spawn first pipe at right edge (start with gap size 5)
            this.pipes.push({ x: 9, gapY: 4, gapSize: 5 });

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
            if (!this.isRunning || this.isPaused) return;

            this.tickCount++;

            // 1. Out of bounds collision check
            if (this.birdY < 0 || this.birdY >= 10) {
                this.gameOver();
                return;
            }

            // 2. Move pipes and check score
            this.pipes.forEach(pipe => {
                pipe.x--;
                
                // Score point when passing column 2 (bird x)
                if (pipe.x === 1) {
                    this.score += 1;
                    this.playScoreSound();
                }
            });

            // Filter out pipes that moved off-screen
            this.pipes = this.pipes.filter(p => p.x >= 0);

            // 3. Pipe Collision Check (Bird X is 2)
            const activePipe = this.pipes.find(p => p.x === 2);
            if (activePipe) {
                const gapSize = activePipe.gapSize || 3;
                const halfLower = Math.floor(gapSize / 2);
                const halfUpper = gapSize % 2 === 0 ? halfLower - 1 : halfLower;
                const inGap = (this.birdY >= activePipe.gapY - halfLower && this.birdY <= activePipe.gapY + halfUpper);
                if (!inGap) {
                    this.gameOver();
                    return;
                }
            }

            // 5. Spawn new pipe every 4 ticks
            if (this.tickCount % 4 === 0) {
                // Gap size decreases by 1 cell every 30 points, down to minimum of 1 cell
                const gapSize = Math.max(1, 5 - Math.floor(this.score / 30));
                const halfLower = Math.floor(gapSize / 2);
                const halfUpper = gapSize % 2 === 0 ? halfLower - 1 : halfLower;
                const minGapY = halfLower;
                const maxGapY = 9 - halfUpper;
                const randomGapY = minGapY + Math.floor(Math.random() * (maxGapY - minGapY + 1));
                this.pipes.push({ x: 9, gapY: randomGapY, gapSize: gapSize });
            }

            this.render();
        }

        render() {
            // Build rendering grid
            const gridColors = Array(100).fill(null);

            // Draw Pipes (Green)
            this.pipes.forEach(pipe => {
                const gapSize = pipe.gapSize || 3;
                const halfLower = Math.floor(gapSize / 2);
                const halfUpper = gapSize % 2 === 0 ? halfLower - 1 : halfLower;
                for (let y = 0; y < 10; y++) {
                    const inGap = (y >= pipe.gapY - halfLower && y <= pipe.gapY + halfUpper);
                    if (!inGap && pipe.x >= 0 && pipe.x < 10) {
                        gridColors[y * 10 + pipe.x] = '#22C55E'; // Green pipe
                    }
                }
            });

            // Draw Bird (Yellow)
            if (this.birdY >= 0 && this.birdY < 10) {
                gridColors[this.birdY * 10 + 2] = '#EAB308'; // Yellow bird
            }

            // Paint to DOM cells
            for (let i = 0; i < 100; i++) {
                const cell = this.cells[i];
                if (!cell) continue;

                cell.style.opacity = '1';
                cell.innerHTML = '';

                const color = gridColors[i];
                if (color) {
                    cell.style.backgroundColor = color;
                    cell.style.borderRadius = (i === this.birdY * 10 + 2) ? '50%' : '2px'; // Circle bird, square pipes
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

            if (['ArrowUp', 'ArrowDown', 'w', 's', ' '].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
            }

            if (key === 'arrowup' || key === 'w' || e.key === ' ') {
                this.birdY = Math.max(0, this.birdY - 1);
                this.playJumpSound();
                this.render();
            } else if (key === 'arrowdown' || key === 's') {
                this.birdY = Math.min(9, this.birdY + 1);
                this.playJumpSound();
                this.render();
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
            this.playCrashSound();

            this.cells.forEach(cell => {
                cell.style.backgroundColor = '#EF4444'; // Red flash
            });

            setTimeout(() => {
                const message = `Игра окончена! \nПрепятствий пройдено: ${this.score}`;
                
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
            const game = new FlappyGame(panelEl, panelData, restoreCallback);
            game.start();
        }
    };
})();
