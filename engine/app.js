        import Engine from './engine.js';
        import { getCanvasDisplaySize } from './rendering/canvasViewport.js';
        import { isFullscreen, isFullscreenSupported, toggleFullscreen } from './platform/fullscreen.js';
        import TouchInput from './platform/touchInput.js';
        import { getSampleProjectData } from '../shared/sampleGameData.js';

        const canvas = document.getElementById('game-canvas');
        const gameSurface = document.getElementById('game-surface');
        const canvasFrame = gameSurface.querySelector('.canvas-frame');
        const touchControls = document.getElementById('touch-controls');
        const gameMenu = document.getElementById('game-menu');
        const gameMenuContent = document.getElementById('game-menu-content');
        const menuToggle = document.getElementById('game-menu-toggle');
        const closeMenuButton = document.getElementById('close-game-menu');
        const enterFullscreenButton = document.getElementById('enter-fullscreen');
        const exitFullscreenButton = document.getElementById('exit-fullscreen');
        const status = document.getElementById('status');
        const fileInput = document.getElementById('game-file');
        const sampleButton = document.getElementById('load-sample');
        const pauseButton = document.getElementById('pause-game');
        const restartButton = document.getElementById('restart-game');
        const mapButton = document.getElementById('toggle-map');
        const progressionButton = document.getElementById('toggle-progression');
        const settingsButton = document.getElementById('toggle-settings');
        const statusToggleButton = document.getElementById('toggle-status');
        const settingsPanel = document.getElementById('settings-panel');
        const saveButton = document.getElementById('save-progress');
        const loadProgressButton = document.getElementById('load-progress');
        const jsonTextButton = document.getElementById('load-json-text');
        const jsonTextInput = document.getElementById('json-input');
        const jsonInputPanel = document.getElementById('json-input-panel');
        const keyBindingGrid = document.getElementById('key-binding-grid');
        const accessibilityOptions = {
            reducedMotion: document.getElementById('setting-reduced-motion'),
            reduceFlashes: document.getElementById('setting-reduce-flashes'),
            highContrast: document.getElementById('setting-high-contrast'),
            screenShake: document.getElementById('setting-screen-shake')
        };
        const audioOptions = {
            master: {
                volume: document.getElementById('setting-audio-master-volume'),
                muted: document.getElementById('setting-audio-master-muted')
            },
            music: {
                volume: document.getElementById('setting-audio-music-volume'),
                muted: document.getElementById('setting-audio-music-muted')
            },
            sfx: {
                volume: document.getElementById('setting-audio-sfx-volume'),
                muted: document.getElementById('setting-audio-sfx-muted')
            }
        };
        const aimAssistOption = document.getElementById('setting-aim-assist');
        const difficultyOption = document.getElementById('setting-difficulty');
        const localeOption = document.getElementById('setting-locale');
        const engine = new Engine(canvas);
        const touchInput = new TouchInput(document.getElementById('touch-controls'));
        engine.setTouchInput(touchInput);
        gameMenuContent.append(
            document.querySelector('.engine-header .controls'),
            settingsPanel,
            jsonInputPanel
        );
        const metricsPanel = document.createElement('details');
        metricsPanel.className = 'metrics-panel';
        metricsPanel.open = true;
        metricsPanel.innerHTML = `
            <summary>Performance metrics</summary>
            <div class="runtime-metrics">
                <span>FPS <strong id="runtime-metric-fps">0</strong></span>
                <span>Frame <strong id="runtime-metric-frame">0 ms</strong></span>
                <span>Entities <strong id="runtime-metric-entities">0</strong></span>
                <span>Scene <strong id="runtime-metric-scene">-</strong></span>
            </div>`;
        gameMenuContent.append(metricsPanel);
        canvasFrame.append(status);
        let statusVisible = false;
        status.hidden = true;
        const touchCapable = window.matchMedia?.('(pointer: coarse)').matches
            || window.matchMedia?.('(max-width: 760px)').matches;
        gameSurface.dataset.touchCapable = String(Boolean(touchCapable));

        function fitCanvasToSurface() {
            if (!canvas.width || !canvas.height) return;
            const fullscreen = gameSurface.matches(':fullscreen');
            const landscapeTouchLayout = touchCapable
                && window.matchMedia?.('(orientation: landscape) and (max-width: 900px)').matches;
            const controlsHeight = fullscreen && touchCapable && !landscapeTouchLayout
                ? (touchControls?.getBoundingClientRect().height || 0)
                : 0;
            const statusHeight = statusVisible
                ? (status.getBoundingClientRect().height || 0) + 12
                : 0;
            const bounds = canvasFrame
                ? {
                    width: canvasFrame.clientWidth,
                    height: Math.max(0, canvasFrame.clientHeight - controlsHeight - statusHeight)
                }
                : {
                    width: gameSurface.clientWidth,
                    height: fullscreen
                        ? Math.max(0, window.innerHeight - controlsHeight)
                        : Math.max(0, window.innerHeight - gameSurface.getBoundingClientRect().top - 24)
                };
            const size = getCanvasDisplaySize(canvas, bounds);
            canvas.style.width = `${size.width}px`;
            canvas.style.height = `${size.height}px`;
        }

        function syncFullscreenControls() {
            const fullscreen = isFullscreen(gameSurface);
            enterFullscreenButton.hidden = fullscreen;
            exitFullscreenButton.hidden = !fullscreen;
            enterFullscreenButton.disabled = !isFullscreenSupported(gameSurface);
            enterFullscreenButton.title = enterFullscreenButton.disabled
                ? 'Fullscreen is not supported in this browser'
                : 'Enter fullscreen';
            fitCanvasToSurface();
        }

        async function changeFullscreen() {
            try {
                await toggleFullscreen(gameSurface);
            } catch (error) {
                showStatus(`Could not change fullscreen mode: ${error.message}`);
            }
        }

        enterFullscreenButton.addEventListener('click', changeFullscreen);
        exitFullscreenButton.addEventListener('click', changeFullscreen);
        document.addEventListener('fullscreenchange', () => {
            touchInput.reset();
            syncFullscreenControls();
        });
        document.addEventListener('fullscreenerror', () => showStatus('Fullscreen mode is unavailable.'));
        window.addEventListener('resize', fitCanvasToSurface);
        window.addEventListener('orientationchange', fitCanvasToSurface);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) touchInput.reset();
        });

        function showStatus(message) {
            status.textContent = message;
        }

        function syncStatusVisibility() {
            status.hidden = !statusVisible;
            statusToggleButton.setAttribute('aria-pressed', String(statusVisible));
            statusToggleButton.textContent = statusVisible ? 'Hide Log' : 'Show Log';
            canvasFrame.classList.toggle('has-status', statusVisible);
            fitCanvasToSurface();
        }

        statusToggleButton.addEventListener('click', () => {
            statusVisible = !statusVisible;
            syncStatusVisibility();
        });

        function setMenuOpen(open) {
            gameMenu.hidden = !open;
            menuToggle.setAttribute('aria-expanded', String(open));
            if (open) closeMenuButton.focus();
            else menuToggle.focus();
        }

        menuToggle.addEventListener('click', () => setMenuOpen(gameMenu.hidden));
        closeMenuButton.addEventListener('click', () => setMenuOpen(false));

        function updateRuntimeMetrics() {
            const metrics = engine.getPerformanceMetrics();
            document.getElementById('runtime-metric-fps').textContent = metrics.fps.toFixed(0);
            document.getElementById('runtime-metric-frame').textContent = `${metrics.frameMs.toFixed(1)} ms`;
            document.getElementById('runtime-metric-entities').textContent = String(metrics.entities || 0);
            document.getElementById('runtime-metric-scene').textContent = metrics.sceneId || '-';
        }

        window.setInterval(updateRuntimeMetrics, 500);

        function renderKeyBindings() {
            keyBindingGrid.replaceChildren();
            Object.entries(engine.controller.bindings).forEach(([action, key]) => {
                const label = document.createElement('label');
                label.textContent = action.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
                const input = document.createElement('input');
                input.type = 'text';
                input.readOnly = true;
                input.value = key;
                input.setAttribute('aria-label', `${action} key binding`);
                input.title = 'Focus and press a key to rebind';
                input.addEventListener('focus', () => {
                    input.dataset.capturing = 'true';
                    input.value = 'Press a key';
                });
                input.addEventListener('blur', () => {
                    if (input.dataset.capturing) input.value = engine.controller.bindings[action];
                    delete input.dataset.capturing;
                });
                input.addEventListener('keydown', (event) => {
                    if (!input.dataset.capturing) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (['Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
                        input.blur();
                        return;
                    }
                    const result = engine.rebindControl(action, event.key);
                    if (result.ok) {
                        renderKeyBindings();
                        showStatus(`${action} bound to ${engine.controller.bindings[action]}. Save progress to keep this mapping.`);
                    } else {
                        input.blur();
                        showStatus(`Could not rebind ${action}: ${result.error}`);
                    }
                });
                label.append(input);
                keyBindingGrid.append(label);
            });
        }

        function syncAccessibilityOptions() {
            Object.entries(accessibilityOptions).forEach(([option, input]) => {
                input.checked = Boolean(engine.runtimeSaveData?.settings?.accessibility?.[option]);
            });
        }

        function syncAimAssistOption() {
            aimAssistOption.checked = Boolean(engine.runtimeSaveData?.settings?.aimAssist?.enabled);
        }

        function syncDifficultyOption() {
            difficultyOption.value = engine.runtimeSaveData?.settings?.gameplay?.difficulty || 'normal';
        }

        function syncLocaleOption() {
            const locales = engine.getAvailableLocales();
            localeOption.replaceChildren();
            locales.forEach((locale) => {
                const option = document.createElement('option');
                option.value = locale;
                option.textContent = locale;
                localeOption.append(option);
            });
            localeOption.value = engine.runtimeSaveData?.settings?.localization?.locale
                || engine.getAvailableLocales()[0]
                || 'en';
        }

        function syncAudioOptions() {
            Object.entries(audioOptions).forEach(([bus, controls]) => {
                controls.volume.value = engine.runtimeSaveData?.settings?.audio?.[bus]?.volume ?? 1;
                controls.muted.checked = Boolean(engine.runtimeSaveData?.settings?.audio?.[bus]?.muted);
            });
        }

        function syncTouchControls() {
            const abilities = engine.runtimeSaveData?.abilities || {};
            document.querySelectorAll('[data-touch-requires]').forEach((button) => {
                const available = Boolean(abilities[button.dataset.touchRequires]);
                button.hidden = !available;
                button.disabled = !available;
            });
        }

        aimAssistOption.addEventListener('change', () => {
            engine.setAimAssist(aimAssistOption.checked);
            showStatus(`Aim assist ${aimAssistOption.checked ? 'enabled' : 'disabled'}. Save progress to keep this setting.`);
        });
        difficultyOption.addEventListener('change', () => {
            engine.setDifficulty(difficultyOption.value);
            showStatus(`Difficulty set to ${difficultyOption.value}. Save progress to keep this setting.`);
        });
        localeOption.addEventListener('change', () => {
            engine.setLocale(localeOption.value);
            showStatus(`Language set to ${localeOption.value}. Save progress to keep this setting.`);
        });

        Object.entries(accessibilityOptions).forEach(([option, input]) => {
            input.addEventListener('change', () => {
                engine.setAccessibilityOption(option, input.checked);
                showStatus(`${option.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)} updated. Save progress to keep this setting.`);
            });
        });
        Object.entries(audioOptions).forEach(([bus, controls]) => {
            controls.volume.addEventListener('input', () => {
                engine.setAudioBus(bus, { volume: Number(controls.volume.value) });
                showStatus(`${bus.toUpperCase()} volume updated. Save progress to keep this setting.`);
            });
            controls.muted.addEventListener('change', () => {
                engine.setAudioBus(bus, { muted: controls.muted.checked });
                showStatus(`${bus.toUpperCase()} ${controls.muted.checked ? 'muted' : 'unmuted'}. Save progress to keep this setting.`);
            });
        });

        function loadScene(data, label) {
            try {
                engine.loadGameData(data);
                renderKeyBindings();
                syncAccessibilityOptions();
                syncAimAssistOption();
                syncDifficultyOption();
                syncLocaleOption();
                syncAudioOptions();
                syncTouchControls();
                fitCanvasToSurface();
                engine.start();
                pauseButton.textContent = 'Pause';
                settingsPanel.style.display = 'none';
                settingsButton.setAttribute('aria-pressed', 'false');
                setMenuOpen(false);
                showStatus(label);
                return true;
            } catch (error) {
                showStatus(`Could not load project or level: ${error.message}`);
                return false;
            }
        }

        pauseButton.addEventListener('click', () => {
            const state = engine.togglePause();
            if (state === 'paused') {
                touchInput.reset();
                pauseButton.textContent = 'Resume';
                showStatus('Game paused.');
            } else if (state === 'running') {
                pauseButton.textContent = 'Pause';
                showStatus('Game resumed.');
            }
        });

        window.addEventListener('keydown', (event) => {
            const target = event.target;
            const textInputTypes = ['text', 'search', 'email', 'url', 'tel', 'password', 'number'];
            const isEditable = target instanceof HTMLElement
                && (target.isContentEditable
                    || ['TEXTAREA', 'SELECT'].includes(target.tagName)
                    || (target.tagName === 'INPUT' && textInputTypes.includes(target.type)));
            if (event.key !== 'Escape' || event.defaultPrevented || isEditable) return;
            event.preventDefault();
            if (!gameMenu.hidden) {
                setMenuOpen(false);
            } else {
                pauseButton.click();
            }
        });

        restartButton.addEventListener('click', () => {
            engine.restart();
            pauseButton.textContent = 'Pause';
            setMenuOpen(false);
            showStatus('Level restarted.');
        });

        mapButton.addEventListener('click', () => {
            const isVisible = engine.toggleMap();
            mapButton.setAttribute('aria-pressed', String(isVisible));
            progressionButton.setAttribute('aria-pressed', 'false');
            setMenuOpen(false);
            showStatus(isVisible ? 'Map opened. Showing explored rooms.' : 'Map closed.');
        });

        progressionButton.addEventListener('click', () => {
            const isVisible = engine.toggleProgression();
            progressionButton.setAttribute('aria-pressed', String(isVisible));
            mapButton.setAttribute('aria-pressed', 'false');
            setMenuOpen(false);
            showStatus(isVisible ? 'Progression opened.' : 'Progression closed.');
        });
        settingsButton.addEventListener('click', () => {
            if (gameMenu.hidden) setMenuOpen(true);
            const opened = engine.toggleSettingsMenu();
            settingsPanel.style.display = engine.settingsMenuVisible ? 'block' : 'none';
            settingsButton.setAttribute('aria-pressed', String(engine.settingsMenuVisible));
            pauseButton.textContent = engine.state === 'paused' ? 'Resume' : 'Pause';
            showStatus(engine.settingsMenuVisible
                ? 'Settings opened. Gameplay paused.'
                : opened
                    ? 'Settings closed.'
                    : 'Settings already closed.');
        });

        saveButton.addEventListener('click', () => {
            try {
                const save = engine.saveToStorage();
                setMenuOpen(false);
                showStatus(`Progress saved in "${save.currentSceneId}".`);
            } catch (error) {
                showStatus(`Could not save progress: ${error.message}`);
            }
        });

        loadProgressButton.addEventListener('click', () => {
            try {
                const save = engine.loadFromStorage();
                renderKeyBindings();
                syncAccessibilityOptions();
                syncAimAssistOption();
                syncDifficultyOption();
                syncLocaleOption();
                syncAudioOptions();
                syncTouchControls();
                fitCanvasToSurface();
                engine.start();
                pauseButton.textContent = 'Pause';
                settingsPanel.style.display = 'none';
                settingsButton.setAttribute('aria-pressed', 'false');
                setMenuOpen(false);
                showStatus(`Restored progress in "${save.currentSceneId}".`);
            } catch (error) {
                showStatus(`Could not restore progress: ${error.message}`);
            }
        });

        fileInput.addEventListener('change', async (event) => {
            const file = event.target.files?.[0];
            if (!file) {
                showStatus('No file selected.');
                return;
            }

            if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
                showStatus('Please select a valid .json file.');
                return;
            }

            try {
                const text = await file.text();
                const data = JSON.parse(text);
                loadScene(data, `Loaded ${file.name} and started the engine.`);
            } catch (error) {
                showStatus(`Failed to load project data: ${error.message}`);
            }
        });

        sampleButton.addEventListener('click', () => {
            const sample = getSampleProjectData();
            loadScene(sample, `Loaded sample project "${sample.name}".`);
        });

        jsonTextButton.addEventListener('click', () => {
            const raw = jsonTextInput.value.trim();
            if (!raw) {
                showStatus('No JSON text provided.');
                return;
            }

            try {
                const data = JSON.parse(raw);
                loadScene(data, 'Loaded level JSON from text input.');
            } catch (error) {
                showStatus(`Failed to parse project JSON: ${error.message}`);
            }
        });

        const playtestRequested = new URLSearchParams(window.location.search).has('playtest');
        let playtestData = null;
        let playtestSaveData = null;
        if (playtestRequested) {
            try {
                const raw = window.localStorage.getItem('editor-playtest-level');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object' && parsed.projectData) {
                        playtestData = parsed.projectData;
                        playtestSaveData = parsed.runtimeSaveData || null;
                    } else {
                        playtestData = parsed;
                    }
                    window.localStorage.removeItem('editor-playtest-level');
                }
            } catch (error) {
                showStatus(`Could not read editor playtest: ${error.message}`);
            }
        }
        const initialData = playtestData || getSampleProjectData();
        const playtestName = initialData.name
            || initialData.meta?.name
            || initialData.scenes?.find((scene) => scene.id === initialData.startSceneId)?.name
            || 'Untitled Project';
        loadScene(initialData, playtestData
            ? `Playtesting "${playtestName}".`
            : `Loaded sample project "${initialData.name}".`);
        if (playtestSaveData) {
            try {
                engine.loadSaveData(playtestSaveData);
                syncTouchControls();
                fitCanvasToSurface();
                showStatus(`Playtesting "${playtestName}" from a checkpoint.`);
            } catch (error) {
                showStatus(`Playtest save could not be restored: ${error.message}`);
            }
        }
        window.addEventListener('beforeunload', () => {
            try {
                engine.saveToStorage();
            } catch {
                // Ignore unavailable storage while closing the page.
            }
            engine.destroy();
            touchInput.destroy();
        });

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('../sw.js').catch(() => {
                showStatus('Offline app caching is unavailable in this browser.');
            });
        }
        syncFullscreenControls();
