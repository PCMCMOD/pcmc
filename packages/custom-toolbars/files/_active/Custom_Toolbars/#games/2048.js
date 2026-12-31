window.PCMC_CustomToolbars_2048 = (function() {
    let activeGame = null;

    class Game2048 {
        constructor(panelEl, panelData, restoreCallback) {
            this.panelEl = panelEl;
            this.panelData = panelData;
            this.restoreCallback = restoreCallback;
            this.gridEl = panelEl.querySelector('.custom-toolbar-grid');
            this.cells = Array.from(this.gridEl.children); // 100 elements
            this.score = 0;
            
            // 10x10 Grid state
            this.grid = Array(10).fill(null).map(() => Array(10).fill(0));
            
            this.isRunning = false;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.originalGlow = '0 0 15px rgba(217, 70, 239, 0.4)';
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

        playSlideSound() {
            // Short high-pass whistle/click
            this.playBeep(180, 'triangle', 0.05, 90);
        }

        playMergeSound() {
            // Quick happy double beep
            this.playBeep(523.25, 'sine', 0.08); // C5
            setTimeout(() => {
                if (this.isRunning) {
                    this.playBeep(659.25, 'sine', 0.1); // E5
                }
            }, 50);
        }

        playGameOverSound() {
            // Sad descending tones
            this.playBeep(300, 'sawtooth', 0.3, 100);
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
            this.grid = Array(10).fill(null).map(() => Array(10).fill(0));

            // Reset cells and styles
            this.cells.forEach(cell => {
                cell.style.pointerEvents = 'none';
                cell.style.opacity = '1';
                cell.classList.remove('spacer-cell');
                cell.innerHTML = '';
                cell.style.transition = 'none';
                cell.style.border = '1px solid rgba(255, 255, 255, 0.05)';
                cell.style.display = 'flex';
                cell.style.alignItems = 'center';
                cell.style.justifyContent = 'center';
                cell.style.color = '#FFFFFF';
                cell.style.fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
                cell.style.fontWeight = 'bold';
                cell.style.textShadow = '0 1px 2px rgba(0, 0, 0, 0.6)';
            });

            this.panelEl.style.boxShadow = this.originalGlow;

            // Spawn first 2 tiles
            this.spawnRandomTile();
            this.spawnRandomTile();

            this.handleKeyDown = this.handleKeyDown.bind(this);
            this.handleClickOutside = this.handleClickOutside.bind(this);
            this.handlePanelClick = this.handlePanelClick.bind(this);
            
            window.addEventListener('keydown', this.handleKeyDown, true);
            window.addEventListener('mousedown', this.handleClickOutside, true);
            this.panelEl.addEventListener('mousedown', this.handlePanelClick, true);

            this.render();
        }

        spawnRandomTile() {
            const emptyCells = [];
            for (let r = 0; r < 10; r++) {
                for (let c = 0; c < 10; c++) {
                    if (this.grid[r][c] === 0) {
                        emptyCells.push({ r, c });
                    }
                }
            }

            if (emptyCells.length > 0) {
                const randCell = emptyCells[Math.floor(Math.random() * emptyCells.length)];
                // 90% chance of 2, 10% chance of 4
                this.grid[randCell.r][randCell.c] = Math.random() < 0.9 ? 2 : 4;
            }
        }

        slideArray(arr) {
            // 1. Filter out zeros
            let filtered = arr.filter(x => x > 0);
            let merged = [];
            let i = 0;
            let scoreGain = 0;
            let didMerge = false;

            while (i < filtered.length) {
                if (i + 1 < filtered.length && filtered[i] === filtered[i + 1]) {
                    const newVal = filtered[i] * 2;
                    merged.push(newVal);
                    scoreGain += newVal;
                    i += 2;
                    didMerge = true;
                } else {
                    merged.push(filtered[i]);
                    i++;
                }
            }

            // Pad with zeros to size 10
            while (merged.length < 10) {
                merged.push(0);
            }

            return { result: merged, scoreGain, didMerge };
        }

        moveLeft() {
            let moved = false;
            let totalScoreGain = 0;
            let totalMerge = false;

            for (let r = 0; r < 10; r++) {
                const originalRow = this.grid[r].slice();
                const { result, scoreGain, didMerge } = this.slideArray(originalRow);
                
                if (didMerge) totalMerge = true;
                totalScoreGain += scoreGain;

                // Check if values actually shifted or changed
                for (let c = 0; c < 10; c++) {
                    if (this.grid[r][c] !== result[c]) {
                        moved = true;
                    }
                }
                this.grid[r] = result;
            }

            return { moved, scoreGain: totalScoreGain, didMerge: totalMerge };
        }

        moveRight() {
            let moved = false;
            let totalScoreGain = 0;
            let totalMerge = false;

            for (let r = 0; r < 10; r++) {
                // Reverse the row to slide left, then reverse back
                const reversedRow = this.grid[r].slice().reverse();
                const { result, scoreGain, didMerge } = this.slideArray(reversedRow);

                if (didMerge) totalMerge = true;
                totalScoreGain += scoreGain;

                const finalRow = result.reverse();
                for (let c = 0; c < 10; c++) {
                    if (this.grid[r][c] !== finalRow[c]) {
                        moved = true;
                    }
                }
                this.grid[r] = finalRow;
            }

            return { moved, scoreGain: totalScoreGain, didMerge: totalMerge };
        }

        moveUp() {
            let moved = false;
            let totalScoreGain = 0;
            let totalMerge = false;

            for (let c = 0; c < 10; c++) {
                // Extract column
                const col = [];
                for (let r = 0; r < 10; r++) {
                    col.push(this.grid[r][c]);
                }

                const { result, scoreGain, didMerge } = this.slideArray(col);
                if (didMerge) totalMerge = true;
                totalScoreGain += scoreGain;

                // Write back column
                for (let r = 0; r < 10; r++) {
                    if (this.grid[r][c] !== result[r]) {
                        moved = true;
                    }
                    this.grid[r][c] = result[r];
                }
            }

            return { moved, scoreGain: totalScoreGain, didMerge: totalMerge };
        }

        moveDown() {
            let moved = false;
            let totalScoreGain = 0;
            let totalMerge = false;

            for (let c = 0; c < 10; c++) {
                // Extract and reverse column
                const col = [];
                for (let r = 9; r >= 0; r--) {
                    col.push(this.grid[r][c]);
                }

                const { result, scoreGain, didMerge } = this.slideArray(col);
                if (didMerge) totalMerge = true;
                totalScoreGain += scoreGain;

                // Write back column (reversed result)
                const finalCol = result.reverse();
                for (let r = 0; r < 10; r++) {
                    if (this.grid[r][c] !== finalCol[r]) {
                        moved = true;
                    }
                    this.grid[r][c] = finalCol[r];
                }
            }

            return { moved, scoreGain: totalScoreGain, didMerge: totalMerge };
        }

        checkGameOver() {
            // 1. Check empty cells
            for (let r = 0; r < 10; r++) {
                for (let c = 0; c < 10; c++) {
                    if (this.grid[r][c] === 0) return false;
                }
            }
            // 2. Check horizontal merges
            for (let r = 0; r < 10; r++) {
                for (let c = 0; c < 9; c++) {
                    if (this.grid[r][c] === this.grid[r][c + 1]) return false;
                }
            }
            // 3. Check vertical merges
            for (let r = 0; r < 9; r++) {
                for (let c = 0; c < 10; c++) {
                    if (this.grid[r][c] === this.grid[r + 1][c]) return false;
                }
            }
            return true;
        }

        getTileColor(val) {
            // Premium tailormade palette for 2048
            switch (val) {
                case 2: return 'rgba(59, 130, 246, 0.9)';   // Blue
                case 4: return 'rgba(99, 102, 241, 0.9)';   // Indigo
                case 8: return 'rgba(139, 92, 246, 0.9)';   // Purple
                case 16: return 'rgba(236, 72, 153, 0.9)';  // Pink
                case 32: return 'rgba(244, 63, 94, 0.9)';   // Rose
                case 64: return 'rgba(239, 68, 68, 0.9)';   // Red
                case 128: return 'rgba(245, 158, 11, 0.9)';  // Amber
                case 256: return 'rgba(16, 185, 129, 0.9)';  // Emerald
                case 512: return 'rgba(6, 182, 212, 0.9)';   // Cyan
                case 1024: return 'rgba(20, 184, 166, 0.9)'; // Teal
                case 2048: return 'rgba(217, 70, 239, 0.9)'; // Fuchsia
                default:
                    return val > 2048 ? 'rgba(234, 179, 8, 0.9)' : 'rgba(0, 0, 0, 0.2)'; // Gold fallback
            }
        }

        render() {
            for (let r = 0; r < 10; r++) {
                for (let c = 0; c < 10; c++) {
                    const idx = r * 10 + c;
                    const cell = this.cells[idx];
                    if (!cell) continue;

                    cell.style.opacity = '1';

                    const val = this.grid[r][c];
                    if (val > 0) {
                        cell.style.backgroundColor = this.getTileColor(val);
                        cell.innerText = val.toString();
                        
                        // Set font sizes depending on character length
                        let fontSize = '14px';
                        if (val >= 1024) {
                            fontSize = '8px';
                        } else if (val >= 100) {
                            fontSize = '10px';
                        } else if (val >= 10) {
                            fontSize = '12px';
                        }
                        cell.style.fontSize = fontSize;
                        cell.style.borderRadius = '4px';
                    } else {
                        cell.style.backgroundColor = 'rgba(255, 255, 255, 0.04)';
                        cell.innerText = '';
                        cell.style.borderRadius = '4px';
                    }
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

            if (!this.isRunning) return;

            let result = { moved: false, scoreGain: 0, didMerge: false };

            if (key === 'arrowleft' || key === 'a') {
                result = this.moveLeft();
            } else if (key === 'arrowright' || key === 'd') {
                result = this.moveRight();
            } else if (key === 'arrowup' || key === 'w') {
                result = this.moveUp();
            } else if (key === 'arrowdown' || key === 's') {
                result = this.moveDown();
            }

            if (result.moved) {
                this.score += result.scoreGain;
                
                // Spawn 2 new random tiles for the 10x10 board to keep it dynamic
                this.spawnRandomTile();
                this.spawnRandomTile();

                if (result.didMerge) {
                    this.playMergeSound();
                } else {
                    this.playSlideSound();
                }

                this.render();

                if (this.checkGameOver()) {
                    this.gameOver();
                }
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
            this.playGameOverSound();

            this.cells.forEach(cell => {
                cell.style.backgroundColor = 'rgba(239, 68, 68, 0.7)'; // Red tint
            });

            setTimeout(() => {
                const message = `Игра окончена! \nСчет: ${this.score}`;
                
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
            const game = new Game2048(panelEl, panelData, restoreCallback);
            game.start();
        }
    };
})();
