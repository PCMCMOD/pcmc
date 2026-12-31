window.PCMC_CustomToolbars_Tetris = (function() {
    let activeGame = null;

    class TetrisGame {
        constructor(panelEl, panelData, restoreCallback) {
            this.panelEl = panelEl;
            this.panelData = panelData;
            this.restoreCallback = restoreCallback;
            this.gridEl = panelEl.querySelector('.custom-toolbar-grid');
            this.cells = Array.from(this.gridEl.children); // 100 elements
            this.score = 0;
            this.linesCleared = 0;
            
            // 10x10 board filled with null (empty) or color strings
            this.board = Array(100).fill(null);
            
            this.currentPiece = null;
            this.isRunning = false;
            this.isFocused = true;
            this.isPaused = false;
            this.wasManuallyPaused = false;
            this.originalGlow = '0 0 15px rgba(168, 85, 247, 0.4)';
            this.gameInterval = null;
            this.speed = 500; // Starting speed (ms per tick)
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

        playMoveSound() {
            this.playBeep(150, 'sine', 0.05);
        }

        playRotateSound() {
            this.playBeep(240, 'sine', 0.05);
        }

        playLandSound() {
            this.playBeep(100, 'triangle', 0.08);
        }

        playLineClearSound() {
            // Happy double beep
            setTimeout(() => this.playBeep(600, 'sine', 0.1), 0);
            setTimeout(() => this.playBeep(800, 'sine', 0.15), 100);
        }

        playGameOverSound() {
            this.playBeep(180, 'sawtooth', 0.5, 60);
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
            this.linesCleared = 0;
            this.speed = 500;
            this.board = Array(100).fill(null);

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

            this.spawnPiece();
            this.gameInterval = setInterval(() => this.tick(), this.speed);
        }

        spawnPiece() {
            const types = [
                { matrix: [[1,1,1,1]], color: '#06B6D4' }, // I (Cyan)
                { matrix: [[1,1],[1,1]], color: '#EAB308' }, // O (Yellow)
                { matrix: [[0,1,0],[1,1,1]], color: '#A855F7' }, // T (Purple)
                { matrix: [[0,1,1],[1,1,0]], color: '#22C55E' }, // S (Green)
                { matrix: [[1,1,0],[0,1,1]], color: '#EF4444' }, // Z (Red)
                { matrix: [[1,0,0],[1,1,1]], color: '#3B82F6' }, // J (Blue)
                { matrix: [[0,0,1],[1,1,1]], color: '#F97316' }  // L (Orange)
            ];
            
            const rand = types[Math.floor(Math.random() * types.length)];
            this.currentPiece = {
                matrix: rand.matrix,
                color: rand.color,
                x: Math.floor((10 - rand.matrix[0].length) / 2),
                y: 0
            };

            // Game over check if newly spawned piece is instantly in collision
            if (!this.isValid(this.currentPiece.matrix, this.currentPiece.x, this.currentPiece.y)) {
                this.gameOver();
            } else {
                this.render();
            }
        }

        isValid(matrix, px, py) {
            for (let r = 0; r < matrix.length; r++) {
                for (let c = 0; c < matrix[r].length; c++) {
                    if (matrix[r][c]) {
                        const boardX = px + c;
                        const boardY = py + r;
                        
                        if (boardX < 0 || boardX >= 10 || boardY >= 10) {
                            return false;
                        }
                        if (boardY >= 0 && this.board[boardY * 10 + boardX] !== null) {
                            return false;
                        }
                    }
                }
            }
            return true;
        }

        rotateMatrix(matrix) {
            const n = matrix.length;
            const m = matrix[0].length;
            const rotated = Array(m).fill(null).map(() => Array(n).fill(0));
            for (let r = 0; r < n; r++) {
                for (let c = 0; c < m; c++) {
                    rotated[c][n - 1 - r] = matrix[r][c];
                }
            }
            return rotated;
        }

        rotate() {
            if (!this.isRunning) return;
            const rotated = this.rotateMatrix(this.currentPiece.matrix);
            const originalX = this.currentPiece.x;
            
            // Standard Wall-Kick attempts
            const kicks = [0, -1, 1, -2, 2];
            for (const kick of kicks) {
                if (this.isValid(rotated, this.currentPiece.x + kick, this.currentPiece.y)) {
                    this.currentPiece.matrix = rotated;
                    this.currentPiece.x += kick;
                    this.playRotateSound();
                    this.render();
                    return;
                }
            }
        }

        move(dir) {
            if (!this.isRunning) return;
            if (this.isValid(this.currentPiece.matrix, this.currentPiece.x + dir, this.currentPiece.y)) {
                this.currentPiece.x += dir;
                this.playMoveSound();
                this.render();
            }
        }

        softDrop() {
            if (!this.isRunning) return;
            if (this.isValid(this.currentPiece.matrix, this.currentPiece.x, this.currentPiece.y + 1)) {
                this.currentPiece.y++;
                this.render();
            } else {
                this.lockPiece();
            }
        }

        tick() {
            if (!this.isRunning || this.isPaused) return;
            this.softDrop();
        }

        lockPiece() {
            for (let r = 0; r < this.currentPiece.matrix.length; r++) {
                for (let c = 0; c < this.currentPiece.matrix[r].length; c++) {
                    if (this.currentPiece.matrix[r][c]) {
                        const boardX = this.currentPiece.x + c;
                        const boardY = this.currentPiece.y + r;
                        if (boardY >= 0) {
                            this.board[boardY * 10 + boardX] = this.currentPiece.color;
                        }
                    }
                }
            }
            
            this.playLandSound();
            this.checkLineClears();
            this.spawnPiece();
        }

        checkLineClears() {
            let cleared = 0;
            for (let r = 9; r >= 0; r--) {
                let rowFull = true;
                for (let c = 0; c < 10; c++) {
                    if (this.board[r * 10 + c] === null) {
                        rowFull = false;
                        break;
                    }
                }
                if (rowFull) {
                    cleared++;
                    // Move rows above down
                    for (let y = r; y > 0; y--) {
                        for (let x = 0; x < 10; x++) {
                            this.board[y * 10 + x] = this.board[(y - 1) * 10 + x];
                        }
                    }
                    // Clear topmost row
                    for (let x = 0; x < 10; x++) {
                        this.board[x] = null;
                    }
                    r++; // Check same row index again as it shifted down
                }
            }

            if (cleared > 0) {
                this.linesCleared += cleared;
                const points = [0, 100, 300, 500, 800];
                this.score += points[cleared] || 1000;
                this.playLineClearSound();
                
                // Speed up slightly based on rows cleared
                if (this.speed > 180) {
                    this.speed = Math.max(180, this.speed - 25 * cleared);
                    clearInterval(this.gameInterval);
                    this.gameInterval = setInterval(() => this.tick(), this.speed);
                }
            }
        }

        render() {
            // Build temporary rendering board to merge board and active piece
            const renderBoard = [...this.board];
            if (this.currentPiece) {
                for (let r = 0; r < this.currentPiece.matrix.length; r++) {
                    for (let c = 0; c < this.currentPiece.matrix[r].length; c++) {
                        if (this.currentPiece.matrix[r][c]) {
                            const boardX = this.currentPiece.x + c;
                            const boardY = this.currentPiece.y + r;
                            if (boardY >= 0 && boardY < 10 && boardX >= 0 && boardX < 10) {
                                renderBoard[boardY * 10 + boardX] = this.currentPiece.color;
                            }
                        }
                    }
                }
            }

            // Draw to cells
            for (let i = 0; i < 100; i++) {
                const cell = this.cells[i];
                if (!cell) continue;

                cell.style.opacity = '1';
                cell.innerHTML = '';

                const color = renderBoard[i];
                if (color) {
                    cell.style.backgroundColor = color;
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

            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd'].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
            }

            if (key === 'arrowleft' || key === 'a') {
                this.move(-1);
            } else if (key === 'arrowright' || key === 'd') {
                this.move(1);
            } else if (key === 'arrowup' || key === 'w') {
                this.rotate();
            } else if (key === 'arrowdown' || key === 's') {
                this.softDrop();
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
            this.playGameOverSound();

            this.cells.forEach(cell => {
                cell.style.backgroundColor = '#EF4444'; // Red flash
            });

            setTimeout(() => {
                const message = `Игра окончена! \nСчёт: ${this.score} \nЛиний очищено: ${this.linesCleared}`;
                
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
                this.restoreCallback(this.panelEl, this.board && this.panelData);
            }
        }
    }

    return {
        start(panelEl, panelData, restoreCallback) {
            const game = new TetrisGame(panelEl, panelData, restoreCallback);
            game.start();
        }
    };
})();
