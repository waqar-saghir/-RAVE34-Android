import './style.css';
import * as THREE from 'three';
import { CAR_MAP, CARS, CarId } from './data/cars';
import { LESSONS, LessonSpec } from './data/lessons';
import { ENDLESS_SPEC, SCHOOL_SPEC, STAGES, StageSpec } from './data/stages';
import { Difficulty, loadSave, persistSave, SaveData } from './data/storage';
import { TrackGenerator } from './sim/track';
import { ControlInput, createInitialState, PhysicsState, stepPhysics } from './sim/physics';
import { WinterWorld } from './render/world';
import { CockpitRig } from './render/cockpit';
import { CinematicComposer } from './render/postprocess';
import { GameAudioEngine } from './audio/engineAudio';
import { GameUI, ModalType, ScreenMode } from './ui/ui';

class Rave34App {
  private save: SaveData;
  private audio = new GameAudioEngine();
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private frostFx: HTMLElement;
  private ui: GameUI;
  private touchControls: HTMLElement | null = null;

  private track: TrackGenerator;
  private world: WinterWorld;
  private cockpit: CockpitRig;
  private composer: CinematicComposer;
  private state: PhysicsState;

  private screen: ScreenMode = 'loading';
  private modal: ModalType = null;
  private playMode: 'endless' | 'sprint' | 'school' | 'tutorial' = 'endless';
  private activeStage: StageSpec | null = null;
  private activeLesson: LessonSpec | null = null;
  private activeCarId: CarId = 'e34';

  // Run telemetry
  private elapsedSec = 0;
  private lessonStepIdx = 0;
  private lessonProgress = 0;
  private lessonVisitedSnowbank = false;
  private lessonMaxSwitches = 0;
  private lessonPeakPts = 0;
  private tutorialTimer = 0;
  private tutorialDist = 0;
  private checkpointS = 8;

  // Input state
  private keys = new Set<string>();
  private shiftUpQueued = false;
  private shiftDownQueued = false;
  private highBeam = false;
  private wipersOn = true;
  private windowTargetOpen = 0;
  private mouseSteer = 0;
  private draggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private dragYaw = 0;
  private dragPitch = 0;

  // Recording state
  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private isRecording = false;

  // Loop & perf
  private lastFrameTs = 0;
  private frameCounter = 0;
  private fps = 60;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lastRenderTs = 0;
  private paused = false;
  private crashedHandled = false;
  private finishedHandled = false;

  constructor() {
    this.save = loadSave();
    this.activeCarId = this.save.selectedCar;
    this.audio.applySettings(this.save.audio);

    this.canvas = document.getElementById('gl') as HTMLCanvasElement;
    this.frostFx = document.getElementById('fx-frost')!;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    // ACES Filmic tone mapping runs once in HDR inside CinematicComposer (avoid double-tonemapping!)
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = this.save.graphics.features.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Initial live winter scene (E46 for opening first-night tutorial!)
    this.track = new TrackGenerator(ENDLESS_SPEC, 4634, 240);
    this.world = new WinterWorld(this.track);
    this.cockpit = new CockpitRig(CAR_MAP['e46'], 16 / 9);
    this.composer = new CinematicComposer(1280, 720);
    this.world.scene.add(this.cockpit.root);
    this.state = createInitialState(this.track, true);
    this.handleResize();

    this.ui = new GameUI(document.getElementById('ui-root')!, this.save, this.audio, {
      dismissSplash: () => this.onDismissSplash(),
      skipTutorial: () => this.onSkipTutorial(),
      acceptStoryE34: () => this.onAcceptStoryE34(),
      startEndless: () => this.startEndless(),
      startSprint: (stage) => this.startSprint(stage),
      startLesson: (lesson) => this.startLesson(lesson),
      selectCar: (id) => this.selectCar(id),
      cycleDifficulty: () => this.cycleDifficulty(),
      cycleGearbox: () => this.cycleGearbox(),
      cycleControls: () => this.cycleControls(),
      toggleFullscreen: () => this.toggleFullscreen(),
      toggleMute: () => this.toggleMute(),
      toggleWindows: (up) => this.setWindows(up),
      toggleRecord: () => this.toggleRecord(),
      togglePause: () => this.togglePause(),
      returnToMenu: () => this.returnToMenu(),
      restartRun: () => this.restartRun(),
      retryCorner: () => this.retryCorner(),
      nextStage: () => this.nextStage(),
      saveChanged: () => this.onSaveChanged(),
      openModal: (m, tab) => this.openModal(m, tab),
      closeModal: () => this.closeModal(),
      addLocalMusic: (files) => this.audio.addLocalFiles(files),
    });

    this.createTouchControls();
    this.bindEvents();
    this.runLoadingSequence();
    this.lastFrameTs = performance.now();
    requestAnimationFrame((ts) => this.loop(ts));
  }

  private runLoadingSequence(): void {
    let pct = 12;
    this.ui.setLoadingProgress(pct);
    const id = window.setInterval(() => {
      pct += 26 + Math.random() * 14;
      this.ui.setLoadingProgress(Math.min(100, pct));
      if (pct >= 100) {
        window.clearInterval(id);
        this.screen = 'splash';
        this.ui.setScreen('splash');
      }
    }, 110);
  }

  private handleResize(): void {
    const stage = document.getElementById('stage')!;
    const rect = stage.getBoundingClientRect();
    const w = Math.max(320, rect.width);
    const h = Math.max(200, rect.height);
    const scale = this.save.graphics.renderScale;
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w * dpr, h * dpr);
    this.renderer.shadowMap.enabled = this.save.graphics.features.shadows;
    if (this.cockpit) {
      this.cockpit.camera.aspect = w / h;
      this.cockpit.camera.updateProjectionMatrix();
    }
  }

  private createTouchControls(): void {
    const root = document.createElement('div');
    root.id = 'touch-controls';
    root.setAttribute('aria-label', 'Mobile driving controls');
    root.innerHTML = `
      <div class="touch-steering" aria-label="Steering">
        <button class="touch-btn touch-steer" type="button" data-key="KeyA" aria-label="Steer left">◀</button>
        <button class="touch-btn touch-steer" type="button" data-key="KeyD" aria-label="Steer right">▶</button>
      </div>
      <div class="touch-actions" aria-label="Driving">
        <button class="touch-btn touch-small" type="button" data-key="KeyE" aria-label="Hold to start engine">START</button>
        <button class="touch-btn touch-small" type="button" data-action="shift-down" aria-label="Shift down">−</button>
        <button class="touch-btn touch-small" type="button" data-action="shift-up" aria-label="Shift up">+</button>
        <button class="touch-btn touch-brake" type="button" data-key="KeyS" aria-label="Brake">BRAKE</button>
        <button class="touch-btn touch-gas" type="button" data-key="KeyW" aria-label="Accelerate">GAS</button>
        <button class="touch-btn touch-handbrake" type="button" data-key="Space" aria-label="Handbrake">HANDBRAKE</button>
      </div>`;

    const release = (button: HTMLElement): void => {
      const key = button.dataset.key;
      if (key) this.keys.delete(key);
      button.classList.remove('pressed');
    };

    root.querySelectorAll<HTMLButtonElement>('.touch-btn').forEach((button) => {
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.audio.unlock();
        button.classList.add('pressed');
        const key = button.dataset.key;
        if (key) this.keys.add(key);
        if (button.dataset.action === 'shift-up') this.shiftUpQueued = true;
        if (button.dataset.action === 'shift-down') this.shiftDownQueued = true;
        try { button.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional. */ }
      });
      button.addEventListener('pointerup', (event) => {
        event.preventDefault();
        release(button);
      });
      button.addEventListener('pointercancel', () => release(button));
      button.addEventListener('lostpointercapture', () => release(button));
      button.addEventListener('contextmenu', (event) => event.preventDefault());
    });

    document.getElementById('stage')!.appendChild(root);
    this.touchControls = root;
  }

  private updateTouchControlsVisibility(): void {
    if (!this.touchControls) return;
    const active = (this.screen === 'driving' || this.screen === 'tutorial') && !this.paused && this.modal === null;
    this.touchControls.classList.toggle('visible', active);
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.keys.clear(); });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (this.screen === 'splash' && this.modal === null) {
        e.preventDefault();
        this.onDismissSplash();
        return;
      }

      this.audio.unlock();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }

      const wasDown = this.keys.has(code);
      this.keys.add(code);
      if (wasDown) return;

      // Global shortcuts
      if (code === 'KeyO') {
        if (this.modal === 'pioneer') this.closeModal();
        else this.openModal('pioneer');
        return;
      }
      if (code === 'KeyK') {
        this.audio.toggleRadioPlay();
        if (this.modal === 'pioneer') this.ui.setModal('pioneer');
        this.ui.refreshMenu();
        return;
      }
      if (code === 'BracketLeft') {
        this.audio.prevTrack();
        if (this.modal === 'pioneer') this.ui.setModal('pioneer');
        this.ui.refreshMenu();
        return;
      }
      if (code === 'BracketRight') {
        this.audio.nextTrack();
        if (this.modal === 'pioneer') this.ui.setModal('pioneer');
        this.ui.refreshMenu();
        return;
      }
      if (code === 'KeyM') { this.toggleMute(); return; }
      if (code === 'KeyL') { this.toggleFullscreen(); return; }
      if (code === 'KeyH') {
        this.save.showHud = !this.save.showHud;
        this.ui.refreshHudVisibility();
        this.onSaveChanged();
        return;
      }
      if (code === 'KeyX') {
        this.save.showPoints = !this.save.showPoints;
        this.onSaveChanged();
        return;
      }
      if (code === 'KeyU' && (this.screen === 'driving' || this.screen === 'tutorial')) {
        this.toggleRecord();
        return;
      }

      if (code === 'KeyN' && this.screen === 'tutorial') {
        this.onSkipTutorial();
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (this.modal === 'seat') {
          this.openModal(this.screen === 'menu' ? 'settings' : 'pause', 'controls');
        } else if (this.modal && this.modal !== 'pause' && this.modal !== 'crash' && this.modal !== 'finish') {
          this.closeModal();
        } else if (this.screen === 'driving' || this.screen === 'tutorial') {
          this.togglePause();
        }
        return;
      }

      if (this.screen === 'driving' || this.screen === 'tutorial') {
        if (code === 'KeyC') this.shiftUpQueued = true;
        if (code === 'KeyV') this.shiftDownQueued = true;
        if (code === 'KeyB') { this.highBeam = !this.highBeam; this.ui.showToast(this.highBeam ? 'High beams on' : 'Low beams'); }
        if (code === 'KeyZ') { this.wipersOn = !this.wipersOn; this.ui.showToast(this.wipersOn ? 'Wipers on' : 'Wipers off'); }
        if (code === 'KeyT') this.setWindows(true);
        if (code === 'KeyG') this.setWindows(false);
        if (code === 'KeyY') {
          this.save.steering = this.save.steering === 'mouse' ? 'keys' : 'mouse';
          this.ui.showToast(`Steering: ${this.save.steering}`);
          this.onSaveChanged();
        }
        if (code === 'KeyR') this.restartRun();
        if (code === 'Backspace') this.retryCorner();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.save.steering === 'mouse' && (this.screen === 'driving' || this.screen === 'tutorial') && !this.paused) {
        const norm = (e.clientX / window.innerWidth) * 2 - 1;
        this.mouseSteer = Math.max(-1, Math.min(1, norm * 1.45));
      }
      if (this.draggingLook) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.dragYaw -= dx * 0.0045;
        this.dragPitch -= dy * 0.0035;
        this.cockpit.setLookOffset(this.dragYaw, this.dragPitch);
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      this.audio.unlock();
      if (e.button === 0 && (this.screen === 'driving' || this.screen === 'tutorial') && !this.paused) {
        this.draggingLook = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }
    });
    window.addEventListener('mouseup', () => {
      if (this.draggingLook) {
        this.draggingLook = false;
        this.dragYaw = 0;
        this.dragPitch = 0;
        this.cockpit.resetLook();
      }
    });
  }

  // ====== FLOW ACTIONS ======
  private onDismissSplash(): void {
    this.audio.unlock();
    if (!this.save.tutorialSeen) {
      this.startTutorial();
    } else {
      this.returnToMenu();
    }
  }

  private startTutorial(): void {
    this.playMode = 'tutorial';
    this.activeCarId = 'e46';
    this.cockpit.applyCar(CAR_MAP['e46']);
    this.track = new TrackGenerator(ENDLESS_SPEC, 4634, 240);
    this.world.setTrack(this.track);
    this.state = createInitialState(this.track, true);
    this.elapsedSec = 0;
    this.tutorialTimer = 0;
    this.tutorialDist = 0;
    this.paused = false;
    this.crashedHandled = false;
    this.finishedHandled = false;
    this.screen = 'tutorial';
    this.modal = null;
    this.ui.setModal(null);
    this.ui.setScreen('tutorial');
  }

  private onSkipTutorial(): void {
    this.save.tutorialSeen = true;
    persistSave(this.save);
    this.screen = 'story';
    this.modal = null;
    this.ui.setModal(null);
    this.ui.setScreen('story');
  }

  private onAcceptStoryE34(): void {
    this.save.selectedCar = 'e34';
    persistSave(this.save);
    this.startEndless();
  }

  private returnToMenu(): void {
    if (this.isRecording) this.stopRecording();
    this.commitRunPoints();
    this.paused = false;
    this.modal = null;
    this.screen = 'menu';
    this.activeCarId = this.save.selectedCar;
    this.cockpit.applyCar(CAR_MAP[this.activeCarId]);
    this.ui.setModal(null);
    this.ui.setScreen('menu');
  }

  private startEndless(): void {
    this.commitRunPoints();
    this.playMode = 'endless';
    this.activeStage = ENDLESS_SPEC;
    this.activeLesson = null;
    this.activeCarId = this.save.selectedCar;
    this.cockpit.applyCar(CAR_MAP[this.activeCarId]);
    this.track = new TrackGenerator(ENDLESS_SPEC, 34034 + Math.floor(Math.random() * 50), 170);
    this.world.setTrack(this.track);
    this.state = createInitialState(this.track, false);
    this.resetRunCounters();
    this.screen = 'driving';
    this.modal = null;
    this.ui.setModal(null);
    this.ui.setScreen('driving');
    if (this.save.autoRecord) this.startRecording();
  }

  private startSprint(stage: StageSpec): void {
    this.commitRunPoints();
    this.playMode = 'sprint';
    this.activeStage = stage;
    this.activeLesson = null;
    this.activeCarId = this.save.selectedCar;
    this.cockpit.applyCar(CAR_MAP[this.activeCarId]);
    this.track = new TrackGenerator(stage, stage.seed, 160);
    this.world.setTrack(this.track);
    this.state = createInitialState(this.track, false);
    this.resetRunCounters();
    this.screen = 'driving';
    this.modal = null;
    this.ui.setModal(null);
    this.ui.setScreen('driving');
    if (this.save.autoRecord) this.startRecording();
  }

  private startLesson(lesson: LessonSpec): void {
    this.commitRunPoints();
    this.playMode = 'school';
    this.activeLesson = lesson;
    this.activeStage = SCHOOL_SPEC;
    this.activeCarId = lesson.carId;
    this.cockpit.applyCar(CAR_MAP[lesson.carId]);
    const spec = {
      ...SCHOOL_SPEC,
      curveIntensity: lesson.curveScale,
      jumpFrequency: lesson.jumpBoost ? 1.15 : 0.08,
    };
    this.track = new TrackGenerator(spec, SCHOOL_SPEC.seed + lesson.seedOffset, 150);
    this.world.setTrack(this.track);
    this.state = createInitialState(this.track, Boolean(lesson.startRunning));
    if (lesson.forceManual) {
      this.save.gearbox = 'manual';
      persistSave(this.save);
    }
    this.resetRunCounters();
    this.screen = 'driving';
    this.modal = null;
    this.ui.setModal(null);
    this.ui.setScreen('driving');
  }

  private resetRunCounters(): void {
    this.elapsedSec = 0;
    this.lessonStepIdx = 0;
    this.lessonProgress = 0;
    this.lessonVisitedSnowbank = false;
    this.lessonMaxSwitches = 0;
    this.lessonPeakPts = 0;
    this.checkpointS = 8;
    this.paused = false;
    this.crashedHandled = false;
    this.finishedHandled = false;
  }

  private restartRun(): void {
    if (this.playMode === 'sprint' && this.activeStage) this.startSprint(this.activeStage);
    else if (this.playMode === 'school' && this.activeLesson) this.startLesson(this.activeLesson);
    else if (this.playMode === 'tutorial') this.startTutorial();
    else this.startEndless();
  }

  private retryCorner(): void {
    const targetS = Math.max(8, this.checkpointS - 60);
    const sample = this.track.sampleAt(targetS);
    this.state.x = sample.x;
    this.state.y = sample.y;
    this.state.z = sample.z;
    this.state.yaw = sample.heading;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.vz = 0;
    this.state.speedMs = 0;
    this.state.speedKmh = 0;
    this.state.s = sample.s;
    this.state.crashed = false;
    this.state.ignitionState = 'running';
    this.state.rpm = CAR_MAP[this.activeCarId].idleRpm;
    this.state.gear = 1;
    this.crashedHandled = false;
    this.paused = false;
    this.modal = null;
    this.ui.setModal(null);
  }

  private nextStage(): void {
    if (!this.activeStage) return;
    const next = STAGES.find((s) => s.index === this.activeStage!.index + 1);
    if (next) this.startSprint(next);
    else this.returnToMenu();
  }

  private selectCar(id: CarId): void {
    if (!this.save.unlockedCars.includes(id)) {
      const car = CAR_MAP[id];
      this.ui.showToast(`Earn ${car.unlockPoints.toLocaleString()} drift points to unlock ${car.name}`);
      return;
    }
    this.save.selectedCar = id;
    this.activeCarId = id;
    this.cockpit.applyCar(CAR_MAP[id]);
    this.onSaveChanged();
    this.ui.refreshMenu();
  }

  private cycleDifficulty(): void {
    const order: Difficulty[] = ['optimum', 'realistic', 'arcade'];
    this.save.difficulty = order[(order.indexOf(this.save.difficulty) + 1) % order.length];
    this.onSaveChanged();
  }

  private cycleGearbox(): void {
    this.save.gearbox = this.save.gearbox === 'automatic' ? 'manual' : 'automatic';
    this.onSaveChanged();
  }

  private cycleControls(): void {
    const order = ['keys', 'mouse', 'controller'] as const;
    this.save.steering = order[(order.indexOf(this.save.steering) + 1) % order.length];
    this.onSaveChanged();
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      document.getElementById('stage')?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  private toggleMute(): void {
    this.save.audio.muted = !this.save.audio.muted;
    this.onSaveChanged();
  }

  private setWindows(up: boolean): void {
    this.windowTargetOpen = up ? 0 : 1;
    this.ui.showToast(up ? 'Window closed' : 'Window open');
  }

  private togglePause(): void {
    if (this.modal === 'pause') {
      this.paused = false;
      this.modal = null;
      this.ui.setModal(null);
    } else {
      this.paused = true;
      this.modal = 'pause';
      this.ui.setModal('pause', 'controls');
    }
  }

  private openModal(m: ModalType, tab?: string): void {
    this.modal = m;
    if (this.screen === 'driving' && (m === 'pause' || m === 'seat' || m === 'pioneer')) {
      this.paused = true;
    }
    this.ui.setModal(m, tab);
  }

  private closeModal(): void {
    const wasPauseLike = this.modal === 'pause' || this.modal === 'seat' || this.modal === 'pioneer';
    this.modal = null;
    this.ui.setModal(null);
    if (wasPauseLike && (this.screen === 'driving' || this.screen === 'tutorial')) {
      this.paused = false;
    }
  }

  private onSaveChanged(): void {
    persistSave(this.save);
    this.audio.applySettings(this.save.audio);
    this.handleResize();
  }

  private commitRunPoints(): void {
    const pts = Math.round(this.state.bankedTotalPts + this.state.currentDriftPts);
    if (pts <= 0) return;
    this.save.driftPoints += pts;
    this.save.carPoints[this.activeCarId] = (this.save.carPoints[this.activeCarId] || 0) + pts;
    if (this.playMode === 'endless' && pts > (this.save.bestEndless[this.activeCarId] || 0)) {
      this.save.bestEndless[this.activeCarId] = pts;
      this.save.leaderboard.push({
        id: `lb-${Date.now()}`,
        name: this.save.profileName,
        carId: this.activeCarId,
        mode: 'endless',
        difficulty: this.save.difficulty,
        points: pts,
        date: new Date().toISOString(),
      });
    }
    this.checkCarUnlocks();
    this.state.bankedTotalPts = 0;
    this.state.currentDriftPts = 0;
    persistSave(this.save);
  }

  private checkCarUnlocks(): void {
    for (const car of CARS) {
      if (!this.save.unlockedCars.includes(car.id) && this.save.driftPoints >= car.unlockPoints) {
        this.save.unlockedCars.push(car.id);
        this.ui.showToast(`Unlocked ${car.name} · ${car.engine} (${car.hp} hp)`);
        this.audio.playChime(987, 0.35);
      }
    }
  }

  // ====== WEBM CLIP RECORDER ======
  private toggleRecord(): void {
    if (this.isRecording) this.stopRecording();
    else this.startRecording();
  }

  private startRecording(): void {
    try {
      const stream = this.canvas.captureStream(60);
      const audioStream = this.audio.getAudioStream();
      if (audioStream) {
        audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
      this.recordedChunks = [];
      this.recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
      this.recorder.ondataavailable = (e) => { if (e.data.size > 0) this.recordedChunks.push(e.data); };
      this.recorder.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rave34-${this.activeCarId}-${Date.now()}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        this.ui.showToast('Clip saved (.webm)');
      };
      this.recorder.start();
      this.isRecording = true;
      this.ui.showToast('Recording run (U to stop)');
    } catch {
      this.ui.showToast('Recording not supported in this browser');
    }
  }

  private stopRecording(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
    this.isRecording = false;
  }

  // ====== INPUT READING ======
  private readInput(): ControlInput {
    let throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    let brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    let steer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    let handbrake = this.keys.has('Space') ? 1 : 0;
    let clutch = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1 : 0;
    const ignitionHeld = this.keys.has('KeyE');

    if (this.save.steering === 'mouse' && Math.abs(this.mouseSteer) > 0.04) {
      steer = this.mouseSteer;
    }

    // Native Gamepad API support
    const pads = navigator.getGamepads?.() ?? [];
    for (const gp of pads) {
      if (!gp) continue;
      if (Math.abs(gp.axes[0]) > 0.05) steer = gp.axes[0];
      if (gp.buttons[7]?.value > 0.05) throttle = Math.max(throttle, gp.buttons[7].value);
      if (gp.buttons[6]?.value > 0.05) brake = Math.max(brake, gp.buttons[6].value);
      if (gp.buttons[0]?.pressed) handbrake = 1;
      if (gp.buttons[4]?.pressed) clutch = 1;
    }

    const input: ControlInput = {
      throttle,
      brake,
      steer,
      handbrake,
      clutch,
      ignitionHeld,
      shiftUpPressed: this.shiftUpQueued,
      shiftDownPressed: this.shiftDownQueued,
      highBeam: this.highBeam,
      wipersOn: this.wipersOn,
    };
    this.shiftUpQueued = false;
    this.shiftDownQueued = false;
    return input;
  }

  private evaluateLesson(dt: number): void {
    if (!this.activeLesson) return;
    const step = this.activeLesson.steps[this.lessonStepIdx];
    if (!step) return;
    const st = this.state;
    let done = false;

    if (step.goalType === 'engine_on') {
      this.lessonProgress = st.ignitionState === 'running' ? 1 : st.crankProgress;
      done = st.ignitionState === 'running';
    } else if (step.goalType === 'speed_reach') {
      this.lessonProgress = Math.max(this.lessonProgress, st.speedKmh / step.target);
      done = st.speedKmh >= step.target;
    } else if (step.goalType === 'brake_stop') {
      this.lessonProgress = st.speedKmh <= step.target ? 1 : Math.max(0.15, 1 - (st.speedKmh - step.target) / 60);
      done = st.speedKmh <= step.target;
    } else if (step.goalType === 'handbrake_drift') {
      if (st.handbrakeUsedRecently > 0) this.lessonProgress = Math.max(this.lessonProgress, Math.abs(st.slipAngleDeg) / step.target);
      done = st.handbrakeUsedRecently > 0 && Math.abs(st.slipAngleDeg) >= step.target;
    } else if (step.goalType === 'power_drift' || step.goalType === 'car_angle') {
      this.lessonProgress = Math.max(this.lessonProgress, Math.abs(st.slipAngleDeg) / step.target);
      done = Math.abs(st.slipAngleDeg) >= step.target && st.speedKmh > 25;
    } else if (step.goalType === 'switch_drift') {
      this.lessonMaxSwitches = Math.max(this.lessonMaxSwitches, st.driftSwitches);
      this.lessonProgress = this.lessonMaxSwitches / step.target;
      done = this.lessonMaxSwitches >= step.target;
    } else if (step.goalType === 'bank_points') {
      this.lessonPeakPts = Math.max(this.lessonPeakPts, st.bankedTotalPts);
      this.lessonProgress = this.lessonPeakPts / step.target;
      done = this.lessonPeakPts >= step.target;
    } else if (step.goalType === 'snowbank_exit') {
      if (st.onSnowbank) this.lessonVisitedSnowbank = true;
      this.lessonProgress = this.lessonVisitedSnowbank ? 1 : 0;
      done = this.lessonVisitedSnowbank;
    } else if (step.goalType === 'jump') {
      if (st.airborne && st.airTime > 0.15) this.lessonProgress = Math.min(1, st.airTime / 0.35);
      done = st.lastJumpLanded;
    } else if (step.goalType === 'manual_shift') {
      this.lessonProgress = Math.max(0, st.gear - 1) / Math.max(1, step.target - 1);
      done = st.gear >= step.target;
    } else if (step.goalType === 'clutch_kick') {
      if (st.clutchKicked) this.lessonProgress = 1;
      done = st.clutchKicked;
    }

    if (done) {
      this.audio.playChime(880, 0.22);
      if (this.lessonStepIdx + 1 < this.activeLesson.steps.length) {
        this.lessonStepIdx += 1;
        this.lessonProgress = 0;
      } else {
        if (!this.save.completedLessons.includes(this.activeLesson.id)) {
          this.save.completedLessons.push(this.activeLesson.id);
          persistSave(this.save);
        }
        this.ui.showToast(`Lesson ${this.activeLesson.num} complete!`);
        window.setTimeout(() => {
          if (this.playMode === 'school') {
            this.returnToMenu();
            this.openModal('school');
          }
        }, 1200);
        this.lessonStepIdx = this.activeLesson.steps.length; // prevent re-trigger
      }
    }
    void dt;
  }

  // ====== MAIN LOOP ======
  private loop(ts: number): void {
    requestAnimationFrame((nextTs) => this.loop(nextTs));
    this.updateTouchControlsVisibility();

    // FPS limiting option
    const limit = this.save.graphics.fpsLimit;
    if (limit > 0 && ts - this.lastRenderTs < 1000 / limit - 1) return;
    this.lastRenderTs = ts;

    const rawDt = (ts - this.lastFrameTs) / 1000;
    this.lastFrameTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.4) {
      this.fps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const car = CAR_MAP[this.activeCarId];
    const inMenu = this.screen === 'loading' || this.screen === 'splash' || this.screen === 'menu' || this.screen === 'story';
    const input = inMenu || this.paused
      ? {
          throttle: 0,
          brake: 0,
          steer: 0,
          handbrake: 0,
          clutch: 0,
          ignitionHeld: false,
          shiftUpPressed: false,
          shiftDownPressed: false,
          highBeam: this.highBeam,
          wipersOn: true,
        }
      : this.readInput();

    if (inMenu) {
      // Gentle atmospheric rolling snow backdrop on menu & splash!
      this.state.ignitionState = 'running';
      this.state.rpm = car.idleRpm + Math.sin(ts * 0.0015) * 40;
      this.state.s += dt * 4.5;
      const sample = this.track.sampleAt(this.state.s);
      this.state.x = sample.x;
      this.state.y = sample.y;
      this.state.z = sample.z;
      this.state.yaw = sample.heading;
      this.state.vx = Math.sin(sample.heading) * 6;
      this.state.vz = -Math.cos(sample.heading) * 6;
      this.state.wiperPhase = (this.state.wiperPhase + dt * 0.35) % 1;
    } else if (!this.paused) {
      // Sub-stepped physics for stability
      const subSteps = 2;
      const subDt = dt / subSteps;
      for (let i = 0; i < subSteps; i++) {
        stepPhysics(
          this.state,
          car,
          this.track,
          input,
          this.save.difficulty,
          this.save.gearbox,
          this.save.steeringSpeed,
          this.windowTargetOpen,
          subDt,
          this.playMode === 'tutorial' || this.playMode === 'school',
        );
      }

      if (this.state.ignitionState === 'running' || this.state.speedKmh > 1) {
        this.elapsedSec += dt;
      }
      if (this.state.s > this.checkpointS + 140) {
        this.checkpointS = this.state.s;
      }
      if (this.state.driftBankedEvent > 0) {
        this.audio.playChime(740, 0.14);
        const total = this.save.driftPoints + this.state.bankedTotalPts;
        for (const c of CARS) {
          if (!this.save.unlockedCars.includes(c.id) && total >= c.unlockPoints) {
            this.ui.showToast(`${c.name} ready — return to menu to drive`);
          }
        }
      }
      if (this.playMode === 'school') {
        this.evaluateLesson(dt);
      }
      if (this.playMode === 'tutorial') {
        this.tutorialTimer += dt;
        this.tutorialDist = Math.max(this.tutorialDist, this.state.s);
        if (this.tutorialDist >= 260) {
          this.onSkipTutorial();
        }
      }

      // Crash modal trigger
      if (this.state.crashed && !this.crashedHandled) {
        this.crashedHandled = true;
        this.audio.playCrash(1.0);
        this.commitRunPoints();
        this.ui.setModal('crash', undefined, {
          crashSpeed: this.state.crashSpeedKmh,
          crashReason: this.state.crashReason,
          finishPoints: this.save.driftPoints,
        });
      }

      // Sprint finish check
      if (
        this.playMode === 'sprint' &&
        this.activeStage &&
        this.state.s >= this.activeStage.lengthM &&
        !this.finishedHandled
      ) {
        this.finishedHandled = true;
        const pts = Math.round(this.state.bankedTotalPts + this.state.currentDriftPts);
        const key = `${this.activeStage.id}:${this.activeCarId}:${this.save.difficulty}`;
        const prevBest = this.save.bestSprint[key];
        if (prevBest === undefined || this.elapsedSec < prevBest) {
          this.save.bestSprint[key] = this.elapsedSec;
        }
        this.save.leaderboard.push({
          id: `sp-${Date.now()}`,
          name: this.save.profileName,
          carId: this.activeCarId,
          mode: 'sprint',
          stageId: this.activeStage.id,
          difficulty: this.save.difficulty,
          timeSec: this.elapsedSec,
          points: pts,
          date: new Date().toISOString(),
        });
        this.commitRunPoints();
        this.paused = true;
        this.audio.playChime(1046, 0.45);
        this.ui.setModal('finish', undefined, {
          finishStage: this.activeStage,
          finishTime: this.elapsedSec,
          finishBest: prevBest,
          finishPoints: pts,
        });
      }
    }

    // Visual hit crimson edge pulse
    this.frostFx.classList.toggle('hit', this.state.crashImpact > 0.25);

    // Stream road chunks ahead
    this.world.updateChunks(this.state.s);

    const carPos = new THREE.Vector3(this.state.x, this.state.y, this.state.z);
    this.world.updateLightsAndWeather(
      carPos,
      this.state.yaw,
      this.state.vx,
      this.state.vz,
      this.state.slipAngleDeg,
      this.state.speedMs,
      this.state.onSnowbank,
      dt,
    );

    const trackInfo = this.audio.getCurrentTrack();
    this.cockpit.update(
      this.state,
      this.highBeam,
      input.handbrake > 0.2,
      this.save.seat,
      this.save.recordCamera,
      this.world.nearbyLampColor,
      this.world.nearbyLampStrength,
      `${trackInfo.artist} — ${trackInfo.title}`,
      this.audio.radioElapsed,
      this.audio.radioPlaying,
      inMenu,
      dt,
    );

    // Sync snow/road custom shader uniforms (SSS, Fresnel, planar reflection, procedural sparkle)
    const fx = this.save.graphics.features;
    const su = this.world.snowUniforms;
    su.uTime.value = ts * 0.001;
    su.uCarPos.value.copy(carPos);
    su.uCarFwd.value.set(Math.sin(this.state.yaw), 0, -Math.cos(this.state.yaw));
    su.uHeadlightColor.value.setHex(car.headlightColor);
    su.uLampColor.value.copy(this.world.nearbyLampColor);
    su.uLampStrength.value = this.world.nearbyLampStrength;
    su.uEnableSSS.value = fx.sss ? 1 : 0;
    su.uEnablePlanarRefl.value = fx.planarReflection ? 1 : 0;

    // Render live planar reflection & mirrors
    this.frameCounter++;
    const renderAuxThisFrame = this.save.graphics.mode !== 'smooth' || this.frameCounter % 2 === 0;
    if (renderAuxThisFrame) {
      if (fx.planarReflection) {
        this.world.renderPlanarReflection(this.renderer, this.cockpit.camera, this.state.y, this.cockpit.root);
      }
      this.cockpit.renderMirrors(this.renderer, this.world.scene);
    }

    // Render full HDR scene through CinematicComposer (Bloom + SSAO + Volumetric Fog + Motion Blur + ACES Filmic)
    this.composer.render(
      this.renderer,
      this.world.scene,
      this.cockpit.camera,
      {
        volumetricFog: fx.volumetricFog,
        ssao: fx.ssao,
        motionBlur: fx.motionBlur && !inMenu && !this.paused,
        bloom: true,
        exposure: 1.24,
      },
      {
        time: ts * 0.001,
        speedKmh: this.state.speedKmh,
        yawRate: this.state.yawRate,
        highBeam: this.highBeam,
        headlightColor: car.headlightColor,
        lampColor: this.world.nearbyLampColor,
        lampStrength: this.world.nearbyLampStrength,
        fogColor: this.world.fog.color,
        fogDensity: this.world.fog.density,
      },
    );

    // Update procedural audio
    this.audio.update(this.state, car, input.throttle, inMenu || this.paused, this.modal === 'pioneer', dt);

    // Fast HUD update during active driving / tutorial
    if (!inMenu) {
      const pace = this.track.getNextPaceNote(this.state.s);
      const tutLine =
        this.playMode === 'tutorial'
          ? this.tutorialTimer < 3.4
            ? { sub: '— Key’s in. Let’s go for a ride', mainHtml: '' }
            : { sub: '— Empty road, fresh snow', mainHtml: `Gas <span class="kbd">W</span>, steer <span class="kbd">A and D</span>` }
          : null;
      this.ui.updateHUD(
        this.state,
        this.playMode,
        this.elapsedSec,
        this.activeStage,
        pace,
        this.activeLesson,
        this.lessonStepIdx,
        this.lessonProgress,
        this.activeCarId,
        this.isRecording,
        this.fps,
        tutLine,
      );
    }
  }
}

new Rave34App();
