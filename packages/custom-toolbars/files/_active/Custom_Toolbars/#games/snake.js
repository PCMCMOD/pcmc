window.PCMC_CustomToolbars_Snake = (function() {
    let activeGame = null;

    class SnakeGame {
        constructor(panelEl, panelData, restoreCallback) {
            this.panelEl = panelEl;
            this.panelData = panelData;
            this.restoreCallback = restoreCallback;
            this.gridEl = panelEl.querySelector('.custom-toolbar-grid');
            this.cells = Array.from(this.gridEl.children); // 100 elements
            this.score = 0;
            this.direction = { x: 1, y: 0 }; // Start moving right
            this.nextDirection = { x: 1, y: 0 };
            this.snake = [
                { x: 3, y: 4 },
                { x: 2, y: 4 },
                { x: 1, y: 4 }
            ];
            this.apple = { x: 7, y: 4 };
            this.isRunning = false;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.originalGlow = '0 0 15px rgba(16, 185, 129, 0.4)';
            this.gameInterval = null;
            this.speed = 250; // ms per tick
            this.audioCtx = null;
        }

        initAudio() {
            if (!this.audioCtx) {
                this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
        }

        playBeep(freq, type, duration) {
            try {
                this.initAudio();
                if (!this.audioCtx) return;
                
                const osc = this.audioCtx.createOscillator();
                const gain = this.audioCtx.createGain();
                
                osc.type = type || 'sine';
                osc.frequency.value = freq;
                
                gain.gain.setValueAtTime(0.1, this.audioCtx.currentTime);
                // Linear decay
                gain.gain.exponentialRampToValueAtTime(0.0001, this.audioCtx.currentTime + duration);
                
                osc.connect(gain);
                gain.connect(this.audioCtx.destination);
                
                osc.start();
                osc.stop(this.audioCtx.currentTime + duration);
            } catch (e) {
                console.warn("Audio Context beep error:", e);
            }
        }

        playEatSound() {
            // High pitch short beep
            this.playBeep(880, 'sine', 0.12);
        }

        playCrashSound() {
            // Low pitch buzz
            this.playBeep(150, 'sawtooth', 0.5);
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
            this.direction = { x: 1, y: 0 };
            this.nextDirection = { x: 1, y: 0 };
            this.snake = [
                { x: 3, y: 4 },
                { x: 2, y: 4 },
                { x: 1, y: 4 }
            ];
            this.placeApple();

            // Disable pointer events on cells so that hover and clicks don't interfere
            this.cells.forEach(cell => {
                cell.style.pointerEvents = 'none';
                cell.style.opacity = '1'; // Reset opacity so spacers are visible!
                cell.classList.remove('spacer-cell'); // Remove CSS spacer-cell to bypass background: transparent !important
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

        placeApple() {
            const emptyCells = [];
            for (let y = 0; y < 10; y++) {
                for (let x = 0; x < 10; x++) {
                    const isSnake = this.snake.some(segment => segment.x === x && segment.y === y);
                    if (!isSnake) {
                        emptyCells.push({ x, y });
                    }
                }
            }
            if (emptyCells.length > 0) {
                const randIdx = Math.floor(Math.random() * emptyCells.length);
                this.apple = emptyCells[randIdx];
            } else {
                this.gameOver(true);
            }
        }

        tick() {
            if (!this.isRunning || this.isPaused) return;

            this.direction = this.nextDirection;
            const head = this.snake[0];
            const newHead = {
                x: head.x + this.direction.x,
                y: head.y + this.direction.y
            };

            // Wall collision
            if (newHead.x < 0 || newHead.x >= 10 || newHead.y < 0 || newHead.y >= 10) {
                this.gameOver();
                return;
            }

            // Self collision
            const selfCollision = this.snake.some(segment => segment.x === newHead.x && segment.y === newHead.y);
            if (selfCollision) {
                this.gameOver();
                return;
            }

            this.snake.unshift(newHead);

            // Apple collision
            if (newHead.x === this.apple.x && newHead.y === this.apple.y) {
                this.score += 10;
                this.playEatSound();
                this.placeApple();
                // Speed up slightly
                if (this.speed > 80) {
                    this.speed = Math.max(80, this.speed - 5);
                    clearInterval(this.gameInterval);
                    this.gameInterval = setInterval(() => this.tick(), this.speed);
                }
            } else {
                this.snake.pop();
            }

            this.render();
        }

        render() {
            for (let i = 0; i < 100; i++) {
                const cell = this.cells[i];
                if (!cell) continue;

                cell.style.opacity = '1';
                cell.innerHTML = '';

                const x = i % 10;
                const y = Math.floor(i / 10);

                const isHead = this.snake[0].x === x && this.snake[0].y === y;
                const isBody = !isHead && this.snake.some(seg => seg.x === x && seg.y === y);
                const isApple = this.apple.x === x && this.apple.y === y;

                if (isHead) {
                    cell.style.backgroundColor = '#059669';
                    cell.style.borderRadius = '50%';
                } else if (isBody) {
                    cell.style.backgroundColor = '#10B981';
                    cell.style.borderRadius = '4px';
                } else if (isApple) {
                    cell.style.backgroundColor = '#EF4444';
                    cell.style.borderRadius = '50%';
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

            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
            }

            if ((key === 'arrowup' || key === 'w') && this.direction.y !== 1) {
                this.nextDirection = { x: 0, y: -1 };
            } else if ((key === 'arrowdown' || key === 's') && this.direction.y !== -1) {
                this.nextDirection = { x: 0, y: 1 };
            } else if ((key === 'arrowleft' || key === 'a') && this.direction.x !== 1) {
                this.nextDirection = { x: -1, y: 0 };
            } else if ((key === 'arrowright' || key === 'd') && this.direction.x !== -1) {
                this.nextDirection = { x: 1, y: 0 };
            }
        }

        handleClickOutside(e) {
            if (!this.isRunning) return;
            if (!this.panelEl.contains(e.target)) {
                this.defocus();
            }
        }

        gameOver(won = false) {
            this.playCrashSound();
            this.isRunning = false;
            clearInterval(this.gameInterval);

            this.cells.forEach(cell => {
                cell.style.backgroundColor = won ? '#10B981' : '#EF4444';
            });

            setTimeout(() => {
                const message = won 
                    ? `Поздравляем! Вы прошли змейку! \nСчёт: ${this.score}` 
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
            const game = new SnakeGame(panelEl, panelData, restoreCallback);
            game.start();
        }
    };
})();
