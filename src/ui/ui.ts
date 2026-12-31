import { CAR_MAP, CARS, CarId, getNextLockedCar } from '../data/cars';
import { LESSONS, LessonSpec } from '../data/lessons';
import { STAGES, StageSpec, TOTAL_SPRINT_KM } from '../data/stages';
import {
  DEFAULT_SEAT,
  Difficulty,
  GraphicsPreset,
  Language,
  SaveData,
} from '../data/storage';
import { GameAudioEngine } from '../audio/engineAudio';
import { PhysicsState } from '../sim/physics';
import { PaceNote } from '../sim/track';
import { ICONS, paceArrowSvg } from './icons';

export type ScreenMode =
  | 'loading'
  | 'splash'
  | 'tutorial'
  | 'story'
  | 'menu'
  | 'driving';

export type ModalType =
  | null
  | 'sprint'
  | 'pause'
  | 'settings'
  | 'seat'
  | 'school'
  | 'leaderboard'
  | 'pioneer'
  | 'about'
  | 'profile'
  | 'steerwith'
  | 'crash'
  | 'finish';

export interface UIActions {
  dismissSplash: () => void;
  skipTutorial: () => void;
  acceptStoryE34: () => void;
  startEndless: () => void;
  startSprint: (stage: StageSpec) => void;
  startLesson: (lesson: LessonSpec) => void;
  selectCar: (id: CarId) => void;
  cycleDifficulty: () => void;
  cycleGearbox: () => void;
  cycleControls: () => void;
  toggleFullscreen: () => void;
  toggleMute: () => void;
  toggleWindows: (up: boolean) => void;
  toggleRecord: () => void;
  togglePause: () => void;
  returnToMenu: () => void;
  restartRun: () => void;
  retryCorner: () => void;
  nextStage: () => void;
  saveChanged: () => void;
  openModal: (m: ModalType, tab?: string) => void;
  closeModal: () => void;
  addLocalMusic: (files: FileList) => void;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const frac = Math.floor((rem - whole) * 100);
  return `${mins}:${String(whole).padStart(2, '0')}.${String(frac).padStart(2, '0')}`;
}

export function formatNum(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

const KEY_BINDINGS: Array<[string, string]> = [
  ['Throttle', 'W / ↑'],
  ['Brake / Reverse', 'S / ↓'],
  ['Steer left / right', 'A / D / ← / →'],
  ['Handbrake', 'Space'],
  ['Clutch', 'Shift'],
  ['Shift up / down', 'C / V'],
  ['Ignition (hold)', 'E'],
  ['High beam', 'B'],
  ['Wipers', 'Z'],
  ['Windows up / down', 'T / G'],
  ['Pioneer stereo', 'O'],
  ['Play / pause music', 'K'],
  ['Prev / next track', '[ / ]'],
  ['Mute audio', 'M'],
  ['Record run (WebM)', 'U'],
  ['Toggle HUD', 'H'],
  ['Toggle points', 'X'],
  ['Full screen', 'L'],
  ['Retry corner', 'Backspace'],
  ['Instant restart', 'R'],
  ['Pause / menu', 'Esc / P'],
  ['Toggle keys / mouse', 'Y'],
];

const LANGUAGES: Array<{ code: Language; name: string }> = [
  { code: 'EN', name: 'English' },
  { code: 'RU', name: 'Русский' },
  { code: 'DE', name: 'Deutsch' },
  { code: 'FR', name: 'Français' },
  { code: 'ES', name: 'Español' },
  { code: 'PT', name: 'Português' },
  { code: 'AR', name: 'العربية' },
  { code: 'JA', name: '日本語' },
  { code: 'ZH', name: '中文' },
];

export class GameUI {
  private root: HTMLElement;
  private save: SaveData;
  private audio: GameAudioEngine;
  private actions: UIActions;

  private screen: ScreenMode = 'loading';
  private modal: ModalType = null;
  private settingsTab = 'controls';
  private seatSubTab: 'seat' | 'speed' | 'shake' = 'seat';
  private lbMode: 'endless' | 'sprint' = 'endless';
  private lbDiff: Difficulty = 'optimum';
  private lbCar: 'all' | CarId = 'all';
  private activeSprintIdx = 0;

  // Persistent DOM handles for 60fps HUD updates without rebuilding innerHTML!
  private hudEl!: HTMLElement;
  private elLoadBar!: HTMLElement;
  private elHudModeIcon!: HTMLElement;
  private elHudDist!: HTMLElement;
  private elHudTime!: HTMLElement;
  private elHudLineFill!: HTMLElement;
  private elHudLineTip!: HTMLElement;
  private elHudPts!: HTMLElement;
  private elHudDriftLive!: HTMLElement;
  private elHudTc!: HTMLElement;
  private elHudGear!: HTMLElement;
  private elHudRevArc!: SVGCircleElement;
  private elHudKmh!: HTMLElement;
  private elHudPrompt!: HTMLElement;
  private elHudStatus!: HTMLElement;
  private elHudSkip!: HTMLElement;
  private elHudFps!: HTMLElement;
  private elHudRecBtn!: HTMLButtonElement;
  private elHudMuteBtn!: HTMLButtonElement;
  private elModalHost!: HTMLElement;
  private elScreenHost!: HTMLElement;
  private elUnlockToast!: HTMLElement;
  private fileInput!: HTMLInputElement;
  private toastTimer = 0;

  constructor(root: HTMLElement, save: SaveData, audio: GameAudioEngine, actions: UIActions) {
    this.root = root;
    this.save = save;
    this.audio = audio;
    this.actions = actions;
    this.lbDiff = save.difficulty;
    this.buildShell();
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div id="screen-host"></div>
      <div id="hud" class="hud hidden">
        <div class="hud-tl">
          <div class="hud-tl-row">
            <span class="hud-dist-group"><span id="hud-mode-icon">${ICONS.infinitySm}</span><span id="hud-dist">0 m</span></span>
            <span class="hud-timer" id="hud-time">0:00.00</span>
          </div>
          <div class="hud-line"><i id="hud-line-fill"></i><b id="hud-line-tip"></b></div>
          <div class="hud-pts-line" id="hud-pts">0 points</div>
          <div class="hud-drift-live" id="hud-drift-live"></div>
        </div>
        <div class="hud-tc" id="hud-tc"></div>
        <div class="hud-tr">
          <button class="hud-icon-btn" id="btn-win-up" title="Windows up (T)">${ICONS.winUp}</button>
          <button class="hud-icon-btn" id="btn-win-dn" title="Windows down (G)">${ICONS.winDown}</button>
          <button class="hud-icon-btn" id="btn-hud-rec" title="Record run (U)">${ICONS.recDot}</button>
          <button class="hud-icon-btn" id="btn-hud-mute" title="Mute (M)">${ICONS.speaker}</button>
          <button class="hud-icon-btn" id="btn-hud-fs" title="Full screen (L)">${ICONS.fullscreen}</button>
          <button class="hud-icon-btn" id="btn-hud-pause" title="Pause (Esc)">${ICONS.pause}</button>
        </div>
        <div class="hud-fps" id="hud-fps"></div>
        <div class="hud-prompt hidden" id="hud-prompt"></div>
        <div class="hud-bl">
          <div class="gear-dial">
            <svg viewBox="0 0 44 44">
              <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2" />
              <circle id="hud-rev-arc" cx="22" cy="22" r="19" fill="none" stroke="#ff6656" stroke-width="2.4" stroke-dasharray="119.38" stroke-dashoffset="119.38" stroke-linecap="round" />
            </svg>
            <span class="gear-val" id="hud-gear">1</span>
          </div>
          <span class="kmh-val" id="hud-kmh">0</span>
          <span class="kmh-unit">KM/H</span>
        </div>
        <div class="hud-br">
          <div class="status-label" id="hud-status"></div>
          <button class="skip-pill hidden" id="hud-skip"><span class="kbd">N</span>Skip tutorial &raquo;</button>
        </div>
      </div>
      <div id="modal-host"></div>
      <div id="unlock-toast" class="unlock-toast"></div>
      <input type="file" id="audio-file-input" accept="audio/*" multiple style="display:none" />
    `;

    this.elScreenHost = this.root.querySelector('#screen-host')!;
    this.hudEl = this.root.querySelector('#hud')!;
    this.elHudModeIcon = this.root.querySelector('#hud-mode-icon')!;
    this.elHudDist = this.root.querySelector('#hud-dist')!;
    this.elHudTime = this.root.querySelector('#hud-time')!;
    this.elHudLineFill = this.root.querySelector('#hud-line-fill')!;
    this.elHudLineTip = this.root.querySelector('#hud-line-tip')!;
    this.elHudPts = this.root.querySelector('#hud-pts')!;
    this.elHudDriftLive = this.root.querySelector('#hud-drift-live')!;
    this.elHudTc = this.root.querySelector('#hud-tc')!;
    this.elHudGear = this.root.querySelector('#hud-gear')!;
    this.elHudRevArc = this.root.querySelector('#hud-rev-arc')!;
    this.elHudKmh = this.root.querySelector('#hud-kmh')!;
    this.elHudPrompt = this.root.querySelector('#hud-prompt')!;
    this.elHudStatus = this.root.querySelector('#hud-status')!;
    this.elHudSkip = this.root.querySelector('#hud-skip')!;
    this.elHudFps = this.root.querySelector('#hud-fps')!;
    this.elHudRecBtn = this.root.querySelector('#btn-hud-rec')!;
    this.elHudMuteBtn = this.root.querySelector('#btn-hud-mute')!;
    this.elModalHost = this.root.querySelector('#modal-host')!;
    this.elUnlockToast = this.root.querySelector('#unlock-toast')!;
    this.fileInput = this.root.querySelector('#audio-file-input')!;

    this.root.querySelector('#btn-win-up')!.addEventListener('click', () => this.actions.toggleWindows(true));
    this.root.querySelector('#btn-win-dn')!.addEventListener('click', () => this.actions.toggleWindows(false));
    this.elHudRecBtn.addEventListener('click', () => this.actions.toggleRecord());
    this.elHudMuteBtn.addEventListener('click', () => this.actions.toggleMute());
    this.root.querySelector('#btn-hud-fs')!.addEventListener('click', () => this.actions.toggleFullscreen());
    this.root.querySelector('#btn-hud-pause')!.addEventListener('click', () => this.actions.togglePause());
    this.elHudSkip.addEventListener('click', () => this.actions.skipTutorial());

    this.fileInput.addEventListener('change', () => {
      if (this.fileInput.files && this.fileInput.files.length > 0) {
        this.actions.addLocalMusic(this.fileInput.files);
        this.renderModal();
      }
      this.fileInput.value = '';
    });

    this.renderScreen();
  }

  setLoadingProgress(pct: number): void {
    if (this.elLoadBar) this.elLoadBar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
  }

  showToast(msg: string): void {
    this.elUnlockToast.textContent = msg;
    this.elUnlockToast.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.elUnlockToast.classList.remove('show'), 3200);
  }

  setScreen(mode: ScreenMode): void {
    this.screen = mode;
    this.renderScreen();
    const showHud = (mode === 'driving' || mode === 'tutorial') && this.save.showHud;
    this.hudEl.classList.toggle('hidden', !showHud);
  }

  setModal(m: ModalType, tab?: string, extra?: { crashSpeed?: number; crashReason?: string; finishTime?: number; finishBest?: number; finishStage?: StageSpec; finishPoints?: number }): void {
    this.modal = m;
    if (tab) this.settingsTab = tab;
    this.renderModal(extra);
  }

  refreshHudVisibility(): void {
    const showHud = (this.screen === 'driving' || this.screen === 'tutorial') && this.save.showHud;
    this.hudEl.classList.toggle('hidden', !showHud);
  }

  refreshMenu(): void {
    if (this.screen === 'menu') this.renderScreen();
  }

  private wordmarkHtml(size: 'lg' | 'md' = 'lg'): string {
    return `<div class="wordmark ${size}"><span class="wm-rave">RAVE</span><span class="wm-34">34</span></div>`;
  }

  private renderScreen(): void {
    if (this.screen === 'loading') {
      this.elScreenHost.innerHTML = `
        <div class="screen load-screen">
          <div class="brand-wrap">
            ${this.wordmarkHtml('lg')}
            ${ICONS.road}
          </div>
          <div class="load-label">PREPARING THE ROAD</div>
          <div class="load-bar"><i id="load-bar-fill"></i></div>
          <div class="load-car-tag">E46 · S54B32</div>
        </div>`;
      this.elLoadBar = this.elScreenHost.querySelector('#load-bar-fill')!;
      return;
    }

    if (this.screen === 'splash') {
      this.elScreenHost.innerHTML = `
        <div class="screen splash-screen" id="splash-tap">
          <div class="brand-wrap">
            ${this.wordmarkHtml('lg')}
            ${ICONS.road}
          </div>
          <div class="press-any">PRESS ANY KEY</div>
          <button class="pioneer-corner" id="splash-pio">
            ${ICONS.music}<span>Pioneer</span><span class="kbd-mini">O</span>
          </button>
        </div>`;
      this.elScreenHost.querySelector('#splash-tap')!.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('#splash-pio')) return;
        this.actions.dismissSplash();
      });
      this.elScreenHost.querySelector('#splash-pio')!.addEventListener('click', (e) => {
        e.stopPropagation();
        this.actions.openModal('pioneer');
      });
      return;
    }

    if (this.screen === 'story') {
      this.elScreenHost.innerHTML = `
        <div class="screen story-screen">
          <div class="story-line">Your car left on a tow truck.</div>
          <div class="story-line">Dad gave you the keys to his E34.</div>
          <div class="story-quote">“Try not to kill this one”</div>
          <button class="story-cta" id="btn-story-e34">Start the E34</button>
        </div>`;
      this.elScreenHost.querySelector('#btn-story-e34')!.addEventListener('click', () => {
        this.actions.acceptStoryE34();
      });
      return;
    }

    if (this.screen === 'menu') {
      const carTabs = CARS.map((car, idx) => {
        const unlocked = this.save.unlockedCars.includes(car.id);
        const active = this.save.selectedCar === car.id;
        let sub = `${car.engine}  ${car.hp} hp`;
        if (!unlocked) {
          const prev = car.unlockPrevCar ? this.save.unlockedCars.includes(car.unlockPrevCar) : true;
          sub = prev ? `${formatNum(this.save.driftPoints)} / ${formatNum(car.unlockPoints)}` : 'locked';
        }
        return `${idx > 0 ? '<div class="car-divider"></div>' : ''}
          <button class="car-tab ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-car="${car.id}" title="${unlocked ? car.bio : 'Earn drift points in Endless Rally to unlock'}">
            <span class="car-tab-title">${unlocked ? '' : ICONS.lock}${car.name}</span>
            <span class="car-tab-sub">${sub}</span>
          </button>`;
      }).join('');

      const track = this.audio.getCurrentTrack();
      this.elScreenHost.innerHTML = `
        <div class="screen menu-screen">
          <button class="menu-top-fs" id="menu-fs">${ICONS.fullscreen}<span>L</span></button>
          <div style="display:flex;flex-direction:column;align-items:center;width:100%">
            <div class="menu-cars">${carTabs}</div>
            <div class="menu-toggles">
              <button class="menu-toggle-btn" id="tgl-diff">Difficulty <strong>${this.save.difficulty}</strong></button>
              <span class="menu-sep"></span>
              <button class="menu-toggle-btn" id="tgl-gear">Gearbox <strong>${this.save.gearbox}</strong></button>
              <span class="menu-sep"></span>
              <button class="menu-toggle-btn" id="tgl-ctrl">Controls <strong>${this.save.steering}</strong></button>
            </div>
            <div class="menu-rec-row">
              <button class="rec-pill ${this.save.autoRecord ? 'on' : ''}" id="menu-rec">
                <span class="rec-dot"></span><span>Record run</span>
              </button>
            </div>
            <div class="menu-key-strip">
              <div class="key-legend">${ICONS.keyGas}<span>W</span></div>
              <div class="key-legend">${ICONS.keyBrake}<span>S</span></div>
              <div class="key-legend">${ICONS.keySteer}<span>A &nbsp; D</span></div>
              <div class="key-legend">${ICONS.keyHandbrake}<span>Space</span></div>
              <div class="key-legend">${ICONS.keyClutch}<span>Shift</span></div>
              <div class="key-legend">${ICONS.keyPower}<span>E</span></div>
              <button class="key-help-btn" id="menu-all-keys" title="All keys">?</button>
            </div>
          </div>

          <div class="menu-hero">
            <button class="hero-mode-btn" id="btn-endless">
              ${ICONS.infinity}
              <span class="hero-mode-label">Endless Rally</span>
            </button>
            <div class="menu-center-brand">
              ${this.wordmarkHtml('md')}
              <button class="lang-btn" id="menu-lang">${ICONS.globe}<span>${this.save.language}</span><span>▾</span></button>
            </div>
            <button class="hero-mode-btn" id="btn-sprint">
              ${ICONS.chevrons}
              <span class="hero-mode-label">Sprint</span>
            </button>
          </div>

          <div style="display:flex;flex-direction:column;align-items:center;width:100%">
            <div class="menu-hw-row">
              <button class="hw-btn" id="hw-wheel">${ICONS.wheelBig}<span>Wheel and pedals</span></button>
              <button class="hw-btn" id="hw-phone">${ICONS.phoneWheel}<span>Phone wheel</span></button>
              <button class="hw-btn" id="hw-cam">${ICONS.phoneCam}<span>Phone camera</span></button>
            </div>
            <div class="menu-links">
              <button class="menu-link-btn" id="btn-profile">${ICONS.user}<span>${this.save.profileName}</span></button>
              <span class="menu-sep"></span>
              <button class="menu-link-btn" id="btn-lb">${ICONS.trophy}<span>Leaderboard</span></button>
              <span class="menu-sep"></span>
              <button class="menu-link-btn" id="btn-school">${ICONS.school}<span>Driving school</span></button>
            </div>
            <div class="menu-footer">
              <div class="footer-left">
                <button class="hamburger-btn" id="btn-settings" title="Settings">${ICONS.menu}</button>
                <div class="music-stack">
                  <span class="music-now">Music: ${track.artist} — ${track.title}</span>
                  <button class="music-trigger" id="btn-menu-pio">${ICONS.music}<span>Pioneer</span></button>
                </div>
              </div>
              <div class="footer-right">
                <span>v0.75.1</span>
                <span class="menu-sep"></span>
                <button id="btn-about">${ICONS.info}<span>About</span></button>
                <span class="menu-sep"></span>
                <span>−34.0 °C Winter Rally</span>
              </div>
            </div>
          </div>
        </div>`;

      this.elScreenHost.querySelectorAll('[data-car]').forEach((el) => {
        el.addEventListener('click', () => this.actions.selectCar((el as HTMLElement).dataset.car as CarId));
      });
      this.elScreenHost.querySelector('#menu-fs')!.addEventListener('click', () => this.actions.toggleFullscreen());
      this.elScreenHost.querySelector('#tgl-diff')!.addEventListener('click', () => { this.actions.cycleDifficulty(); this.renderScreen(); });
      this.elScreenHost.querySelector('#tgl-gear')!.addEventListener('click', () => { this.actions.cycleGearbox(); this.renderScreen(); });
      this.elScreenHost.querySelector('#tgl-ctrl')!.addEventListener('click', () => { this.actions.cycleControls(); this.renderScreen(); });
      this.elScreenHost.querySelector('#menu-rec')!.addEventListener('click', () => {
        this.save.autoRecord = !this.save.autoRecord;
        this.actions.saveChanged();
        this.renderScreen();
      });
      this.elScreenHost.querySelector('#menu-all-keys')!.addEventListener('click', () => this.actions.openModal('settings', 'controls'));
      this.elScreenHost.querySelector('#btn-endless')!.addEventListener('click', () => this.actions.startEndless());
      this.elScreenHost.querySelector('#btn-sprint')!.addEventListener('click', () => this.actions.openModal('sprint'));
      this.elScreenHost.querySelector('#menu-lang')!.addEventListener('click', () => {
        const idx = LANGUAGES.findIndex((l) => l.code === this.save.language);
        this.save.language = LANGUAGES[(idx + 1) % LANGUAGES.length].code;
        this.actions.saveChanged();
        this.renderScreen();
      });
      this.elScreenHost.querySelector('#hw-wheel')!.addEventListener('click', () => this.actions.openModal('steerwith', 'wheel'));
      this.elScreenHost.querySelector('#hw-phone')!.addEventListener('click', () => this.actions.openModal('steerwith', 'phone'));
      this.elScreenHost.querySelector('#hw-cam')!.addEventListener('click', () => this.actions.openModal('steerwith', 'cam'));
      this.elScreenHost.querySelector('#btn-profile')!.addEventListener('click', () => this.actions.openModal('profile'));
      this.elScreenHost.querySelector('#btn-lb')!.addEventListener('click', () => this.actions.openModal('leaderboard'));
      this.elScreenHost.querySelector('#btn-school')!.addEventListener('click', () => this.actions.openModal('school'));
      this.elScreenHost.querySelector('#btn-settings')!.addEventListener('click', () => this.actions.openModal('settings', 'controls'));
      this.elScreenHost.querySelector('#btn-menu-pio')!.addEventListener('click', () => this.actions.openModal('pioneer'));
      this.elScreenHost.querySelector('#btn-about')!.addEventListener('click', () => this.actions.openModal('about'));
      return;
    }

    // Driving or tutorial clears center screen host
    this.elScreenHost.innerHTML = '';
  }

  /** Fast DOM update called per frame during active gameplay */
  updateHUD(
    st: PhysicsState,
    mode: 'endless' | 'sprint' | 'school' | 'tutorial',
    elapsedSec: number,
    stage: StageSpec | null,
    pace: PaceNote | null,
    lesson: LessonSpec | null,
    lessonStepIdx: number,
    lessonProgress: number,
    carId: CarId,
    isRecording: boolean,
    fps: number,
    tutorialLine: { sub: string; mainHtml: string } | null,
  ): void {
    const car = CAR_MAP[carId];
    this.elHudKmh.textContent = String(Math.round(st.speedKmh));
    this.elHudGear.textContent = st.gear === -1 ? 'R' : st.gear === 0 ? 'N' : String(st.gear);
    const rpmFrac = Math.max(0, Math.min(1, st.rpm / car.maxDialRpm));
    const circ = 119.38;
    this.elHudRevArc.setAttribute('stroke-dashoffset', String(circ * (1 - rpmFrac)));
    this.elHudRevArc.setAttribute('stroke', st.rpm >= car.redline ? '#ff3624' : '#ff9848');

    // Mode icon, distance, progress bar
    if (mode === 'sprint' && stage) {
      this.elHudModeIcon.innerHTML = ICONS.chevronsSm;
      this.elHudDist.textContent = `${Math.round(Math.min(stage.lengthM, st.s))} / ${stage.lengthM} m`;
      const pct = Math.min(100, Math.max(0, (st.s / stage.lengthM) * 100));
      this.elHudLineFill.style.width = `${pct}%`;
      this.elHudLineTip.style.left = `${pct}%`;
    } else {
      this.elHudModeIcon.innerHTML = ICONS.infinitySm;
      this.elHudDist.textContent = st.s >= 1000 ? `${(st.s / 1000).toFixed(3)} km` : `${Math.round(st.s)} m`;
      const pct = (st.s % 1000) / 10;
      this.elHudLineFill.style.width = `${pct}%`;
      this.elHudLineTip.style.left = `${pct}%`;
    }
    this.elHudTime.textContent = formatTime(elapsedSec);

    // Drift points & unlock goal
    if (this.save.showPoints) {
      const nextLock = getNextLockedCar(this.save.unlockedCars);
      const totalPts = this.save.driftPoints + st.bankedTotalPts;
      this.elHudPts.innerHTML = nextLock
        ? `<strong>${formatNum(totalPts)} points</strong> · to ${nextLock.name} ${formatNum(nextLock.unlockPoints)}`
        : `<strong>${formatNum(totalPts)} points</strong> · PB ${formatNum(this.save.bestEndless[carId] || 0)}`;
    } else {
      this.elHudPts.innerHTML = '';
    }

    if (st.driftActive && st.currentDriftPts >= 15) {
      this.elHudDriftLive.textContent = `+${formatNum(st.currentDriftPts)}  ×${st.driftCombo}  ·  ${Math.round(Math.abs(st.slipAngleDeg))}°`;
      this.elHudDriftLive.classList.add('show');
    } else {
      this.elHudDriftLive.classList.remove('show');
    }

    // Top-center pace note OR lesson card
    if (mode === 'school' && lesson) {
      const step = lesson.steps[Math.min(lesson.steps.length - 1, lessonStepIdx)];
      this.elHudTc.innerHTML = `
        <div class="lesson-card">
          <div class="lesson-card-kicker">Lesson ${lesson.num} · ${lesson.title} · ${lessonStepIdx + 1} / ${lesson.steps.length}</div>
          <div class="lesson-card-goal">${step.instruction}</div>
          <div class="lesson-card-hint">${step.hint}</div>
          <div class="lesson-card-bar"><i style="width:${Math.min(100, Math.round(lessonProgress * 100))}%"></i></div>
        </div>`;
    } else if (mode !== 'tutorial' && pace) {
      this.elHudTc.innerHTML = `
        <div class="pace-note">
          ${paceArrowSvg(pace.direction, pace.severity)}
          <div class="pace-meta">
            <span class="pace-dist">${pace.distanceM} m</span>
            <span class="pace-spd">≈ ${pace.suggestedKmh} km/h</span>
          </div>
        </div>`;
    } else {
      this.elHudTc.innerHTML = '';
    }

    // Center prompt (ignition OR tutorial)
    if (mode === 'tutorial' && tutorialLine) {
      this.elHudPrompt.innerHTML = `${tutorialLine.sub ? `<div class="prompt-sub">${tutorialLine.sub}</div>` : ''}<div class="prompt-main">${tutorialLine.mainHtml}</div>`;
      this.elHudPrompt.classList.remove('hidden');
      this.elHudSkip.classList.remove('hidden');
    } else if (st.ignitionState === 'off') {
      this.elHudPrompt.innerHTML = `<div class="prompt-main">Hold <span class="kbd">E</span> to start the engine</div>`;
      this.elHudPrompt.classList.remove('hidden');
      this.elHudSkip.classList.add('hidden');
    } else if (st.ignitionState === 'cranking') {
      this.elHudPrompt.innerHTML = `<div class="prompt-main">Cranking… ${Math.round(st.crankProgress * 100)}%</div>`;
      this.elHudPrompt.classList.remove('hidden');
      this.elHudSkip.classList.add('hidden');
    } else {
      this.elHudPrompt.classList.add('hidden');
      this.elHudSkip.classList.add('hidden');
    }

    // Bottom-right status hint
    if (mode === 'school') {
      this.elHudStatus.textContent = 'PRACTICE';
      this.elHudStatus.className = 'status-label accent';
    } else if (st.onSnowbank) {
      this.elHudStatus.textContent = 'DEEP SNOW · Ease throttle';
      this.elHudStatus.className = 'status-label accent';
    } else if (st.speedKmh < 12 && st.ignitionState === 'running' && mode !== 'tutorial') {
      this.elHudStatus.textContent = 'W · Accelerate';
      this.elHudStatus.className = 'status-label';
    } else if (st.ignitionState === 'off') {
      this.elHudStatus.textContent = 'ENGINE OFF';
      this.elHudStatus.className = 'status-label accent';
    } else {
      this.elHudStatus.textContent = '';
    }

    // Recording / Mute / FPS badges
    this.elHudRecBtn.classList.toggle('recording', isRecording);
    this.elHudMuteBtn.innerHTML = this.save.audio.muted ? ICONS.speakerMute : ICONS.speaker;
    this.elHudFps.textContent = this.save.graphics.showFps ? `${Math.round(fps)} FPS` : '';
  }

  private renderModal(extra?: { crashSpeed?: number; crashReason?: string; finishTime?: number; finishBest?: number; finishStage?: StageSpec; finishPoints?: number }): void {
    if (!this.modal) {
      this.elModalHost.innerHTML = '';
      return;
    }

    if (this.modal === 'sprint') {
      const car = CAR_MAP[this.save.selectedCar];
      const rows = STAGES.map((s, idx) => {
        const best = this.save.bestSprint[`${s.id}:${this.save.selectedCar}:${this.save.difficulty}`];
        return `<button class="stage-row ${idx === this.activeSprintIdx ? 'active' : ''}" data-stage-idx="${idx}">
          <span class="stage-num">${s.index}</span>
          <span class="stage-name">${s.name}</span>
          <span class="stage-km">${(s.lengthM / 1000).toFixed(1)} km</span>
          <span class="stage-best">${best ? formatTime(best) : '—'}</span>
        </button>`;
      }).join('');
      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="overlay-panel">
            <div class="ov-header">
              <div class="ov-title">Six stages</div>
              <button class="ov-close" id="ov-close">${ICONS.close}</button>
            </div>
            <div class="stage-list">${rows}</div>
            <div class="ov-subfoot">${car.name} · ${car.engine}, ${this.save.difficulty[0].toUpperCase() + this.save.difficulty.slice(1)} · ${TOTAL_SPRINT_KM.toFixed(1)} km total</div>
          </div>
        </div>`;
      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => this.actions.closeModal());
      this.elModalHost.querySelectorAll('[data-stage-idx]').forEach((el) => {
        const idx = Number((el as HTMLElement).dataset.stageIdx);
        el.addEventListener('mouseenter', () => { this.activeSprintIdx = idx; });
        el.addEventListener('click', () => {
          this.activeSprintIdx = idx;
          this.actions.startSprint(STAGES[idx]);
        });
      });
      return;
    }

    if (this.modal === 'seat') {
      const s = this.save.seat;
      const body =
        this.seatSubTab === 'seat'
          ? `
            <div class="slider-group">
              <div class="slider-head"><span>Focal length</span><span class="val" id="v-focal">${s.focalLengthMm} mm</span></div>
              <div class="setting-hint">Equivalent for a 36 mm wide frame</div>
              <input type="range" class="hairline" id="sl-focal" min="14" max="32" step="1" value="${s.focalLengthMm}" />
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Left / right</span><span class="val" id="v-sx">${s.offsetXCm} cm</span></div>
              <input type="range" class="hairline" id="sl-sx" min="-15" max="15" step="1" value="${s.offsetXCm}" />
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Lower / higher</span><span class="val" id="v-sy">${s.offsetYCm} cm</span></div>
              <input type="range" class="hairline" id="sl-sy" min="-12" max="12" step="1" value="${s.offsetYCm}" />
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Back / forward</span><span class="val" id="v-sz">${s.offsetZCm} cm</span></div>
              <input type="range" class="hairline" id="sl-sz" min="-18" max="18" step="1" value="${s.offsetZCm}" />
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>View tilt</span><span class="val" id="v-pitch">${s.pitchDeg >= 0 ? '+' : ''}${s.pitchDeg}°</span></div>
              <input type="range" class="hairline" id="sl-pitch" min="-10" max="14" step="1" value="${s.pitchDeg}" />
            </div>`
          : this.seatSubTab === 'speed'
          ? `
            <div class="slider-group">
              <div class="slider-head"><span>Speed FOV pull</span><span class="val" id="v-sfov">${Math.round(s.speedFov * 100)}%</span></div>
              <input type="range" class="hairline" id="sl-sfov" min="0" max="100" value="${Math.round(s.speedFov * 100)}" />
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>G-force head lean</span><span class="val" id="v-slean">${Math.round(s.speedLean * 100)}%</span></div>
              <input type="range" class="hairline" id="sl-slean" min="0" max="100" value="${Math.round(s.speedLean * 100)}" />
            </div>`
          : `
            <div class="slider-group">
              <div class="slider-head"><span>Road bump shake</span><span class="val" id="v-sbump">${Math.round(s.bumpShake * 100)}%</span></div>
              <input type="range" class="hairline" id="sl-sbump" min="0" max="200" value="${Math.round(s.bumpShake * 100)}" />
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Drift vibration</span><span class="val" id="v-sdrift">${Math.round(s.driftShake * 100)}%</span></div>
              <input type="range" class="hairline" id="sl-sdrift" min="0" max="200" value="${Math.round(s.driftShake * 100)}" />
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Engine idle shake</span><span class="val" id="v-seng">${Math.round(s.engineShake * 100)}%</span></div>
              <input type="range" class="hairline" id="sl-seng" min="0" max="200" value="${Math.round(s.engineShake * 100)}" />
            </div>`;

      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop dock-right">
          <div class="overlay-panel side-seat">
            <div class="ov-title" style="font-size:18px">Seat and lens</div>
            <div class="inline-tabs">
              <button class="inline-tab ${this.seatSubTab === 'seat' ? 'active' : ''}" data-st="seat">Seat</button>
              <button class="inline-tab ${this.seatSubTab === 'speed' ? 'active' : ''}" data-st="speed">At speed</button>
              <button class="inline-tab ${this.seatSubTab === 'shake' ? 'active' : ''}" data-st="shake">Shake</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:14px">${body}</div>
            <div class="pause-action-row" style="margin-top:6px">
              <button class="pause-cta primary" id="seat-done" style="font-size:12.5px">DONE <span style="opacity:.6;font-family:var(--mono)">ESC</span></button>
              <button class="pause-cta" id="seat-reset" style="font-size:12.5px">Reset</button>
            </div>
          </div>
        </div>`;

      this.elModalHost.querySelectorAll('[data-st]').forEach((b) => {
        b.addEventListener('click', () => {
          this.seatSubTab = (b as HTMLElement).dataset.st as 'seat' | 'speed' | 'shake';
          this.renderModal();
        });
      });
      const bindSlider = (id: string, valId: string, fn: (v: number) => string) => {
        const el = this.elModalHost.querySelector(id) as HTMLInputElement | null;
        if (!el) return;
        el.addEventListener('input', () => {
          this.elModalHost.querySelector(valId)!.textContent = fn(Number(el.value));
          this.actions.saveChanged();
        });
      };
      bindSlider('#sl-focal', '#v-focal', (v) => { s.focalLengthMm = v; return `${v} mm`; });
      bindSlider('#sl-sx', '#v-sx', (v) => { s.offsetXCm = v; return `${v} cm`; });
      bindSlider('#sl-sy', '#v-sy', (v) => { s.offsetYCm = v; return `${v} cm`; });
      bindSlider('#sl-sz', '#v-sz', (v) => { s.offsetZCm = v; return `${v} cm`; });
      bindSlider('#sl-pitch', '#v-pitch', (v) => { s.pitchDeg = v; return `${v >= 0 ? '+' : ''}${v}°`; });
      bindSlider('#sl-sfov', '#v-sfov', (v) => { s.speedFov = v / 100; return `${v}%`; });
      bindSlider('#sl-slean', '#v-slean', (v) => { s.speedLean = v / 100; return `${v}%`; });
      bindSlider('#sl-sbump', '#v-sbump', (v) => { s.bumpShake = v / 100; return `${v}%`; });
      bindSlider('#sl-sdrift', '#v-sdrift', (v) => { s.driftShake = v / 100; return `${v}%`; });
      bindSlider('#sl-seng', '#v-seng', (v) => { s.engineShake = v / 100; return `${v}%`; });
      this.elModalHost.querySelector('#seat-done')!.addEventListener('click', () => this.actions.openModal(this.screen === 'menu' ? 'settings' : 'pause', 'controls'));
      this.elModalHost.querySelector('#seat-reset')!.addEventListener('click', () => {
        this.save.seat = { ...DEFAULT_SEAT };
        this.actions.saveChanged();
        this.renderModal();
      });
      return;
    }

    if (this.modal === 'pause' || this.modal === 'settings') {
      const isPause = this.modal === 'pause';
      const tabContent = this.renderSettingsTabContent();
      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="overlay-panel wide">
            <div class="ov-header">
              <div class="ov-title">${isPause ? 'Pause' : 'Settings'}</div>
              <div class="ov-header-right">
                <span class="lang-btn">${ICONS.globe}<span>${this.save.language}</span></span>
                <button class="ov-close" id="ov-close">${ICONS.close}</button>
              </div>
            </div>
            <div class="tab-strip">
              <button class="tab-btn ${this.settingsTab === 'controls' ? 'active' : ''}" data-tab="controls">${ICONS.keyboard}<span>Controls</span></button>
              <button class="tab-btn ${this.settingsTab === 'audio' ? 'active' : ''}" data-tab="audio">${ICONS.audioWaves}<span>Audio</span></button>
              <button class="tab-btn" data-tab="seat">${ICONS.camera}<span>Seat and lens</span></button>
              <button class="tab-btn ${this.settingsTab === 'graphics' ? 'active' : ''}" data-tab="graphics">${ICONS.sliders}<span>Graphics</span></button>
              <button class="tab-btn ${this.settingsTab === 'steering' ? 'active' : ''}" data-tab="steering">${ICONS.wheel}<span>Steering · ${this.save.steering}</span></button>
            </div>
            <div style="display:flex;flex-direction:column;gap:14px">${tabContent}</div>
            <div class="pause-quick-row">
              <button class="menu-toggle-btn" id="p-hud">
                <span class="toggle-switch ${this.save.showHud ? 'on' : ''}"></span><span>HUD</span>
              </button>
              <span class="menu-sep"></span>
              <button class="menu-toggle-btn" id="p-gear">Gearbox <strong>${this.save.gearbox}</strong></button>
              <span class="menu-sep"></span>
              <button class="menu-toggle-btn" id="p-fs">Full screen ${ICONS.fullscreen} <span style="font-family:var(--mono)">L</span></button>
            </div>
            ${
              isPause
                ? `<div class="pause-quick-row" style="border-top:0;padding-top:0">
                    <button class="rec-pill" id="p-rec"><span class="rec-dot"></span><span>Record run</span><span style="opacity:.6;font-family:var(--mono)">U</span></button>
                    <button class="hud-icon-btn" id="p-cam-fpv" title="First person" style="${this.save.recordCamera === 'fpv' ? 'color:var(--ember)' : ''}">${ICONS.eye}</button>
                    <button class="hud-icon-btn" id="p-cam-phone" title="Her phone camera" style="${this.save.recordCamera === 'phone' ? 'color:var(--ember)' : ''}">${ICONS.phoneSm}</button>
                  </div>
                  <div class="pause-action-row">
                    <button class="pause-cta primary" id="p-resume">Resume</button>
                    <button class="pause-cta" id="p-restart">Restart</button>
                    <button class="pause-cta" id="p-menu">Menu</button>
                  </div>`
                : ''
            }
          </div>
          <button class="pioneer-corner" id="p-pio">${ICONS.music}<span>Pioneer</span><span class="kbd-mini">O</span></button>
        </div>`;

      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => (isPause ? this.actions.togglePause() : this.actions.closeModal()));
      this.elModalHost.querySelector('#p-pio')!.addEventListener('click', () => this.actions.openModal('pioneer'));
      this.elModalHost.querySelectorAll('[data-tab]').forEach((el) => {
        el.addEventListener('click', () => {
          const t = (el as HTMLElement).dataset.tab!;
          if (t === 'seat') {
            this.actions.openModal('seat');
          } else {
            this.settingsTab = t;
            this.renderModal();
          }
        });
      });
      this.elModalHost.querySelector('#p-hud')!.addEventListener('click', () => {
        this.save.showHud = !this.save.showHud;
        this.refreshHudVisibility();
        this.actions.saveChanged();
        this.renderModal();
      });
      this.elModalHost.querySelector('#p-gear')!.addEventListener('click', () => {
        this.actions.cycleGearbox();
        this.renderModal();
      });
      this.elModalHost.querySelector('#p-fs')!.addEventListener('click', () => this.actions.toggleFullscreen());
      if (isPause) {
        this.elModalHost.querySelector('#p-rec')!.addEventListener('click', () => this.actions.toggleRecord());
        this.elModalHost.querySelector('#p-cam-fpv')!.addEventListener('click', () => { this.save.recordCamera = 'fpv'; this.actions.saveChanged(); this.renderModal(); });
        this.elModalHost.querySelector('#p-cam-phone')!.addEventListener('click', () => { this.save.recordCamera = 'phone'; this.actions.saveChanged(); this.renderModal(); });
        this.elModalHost.querySelector('#p-resume')!.addEventListener('click', () => this.actions.togglePause());
        this.elModalHost.querySelector('#p-restart')!.addEventListener('click', () => this.actions.restartRun());
        this.elModalHost.querySelector('#p-menu')!.addEventListener('click', () => this.actions.returnToMenu());
      }
      this.wireSettingsTabInputs();
      return;
    }

    if (this.modal === 'school') {
      const doneSet = new Set(this.save.completedLessons);
      const groupHtml = (group: 'basics' | 'manual' | 'cars') =>
        LESSONS.filter((l) => l.group === group)
          .map((l) => {
            const locked = l.requireCarUnlock ? !this.save.unlockedCars.includes(l.requireCarUnlock) : false;
            const done = doneSet.has(l.id);
            return `<button class="lesson-item ${locked ? 'locked' : ''} ${done ? 'done' : ''}" data-lesson="${l.id}" ${locked ? 'disabled' : ''}>
              <span class="lesson-num">${locked ? ICONS.lock : l.num}</span>
              <div>
                <div class="lesson-name">${l.title}</div>
                <div class="lesson-desc">${locked ? `Unlock ${l.requireCarUnlock?.toUpperCase()} first` : l.subtitle}</div>
              </div>
            </button>`;
          })
          .join('');
      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="overlay-panel wide">
            <div class="ov-header">
              <div class="ov-title">Driving school</div>
              <button class="ov-close" id="ov-close">${ICONS.close}</button>
            </div>
            <div class="ov-subfoot">Short lessons at the wheel. The game watches the car and tells you what to do. Done: ${doneSet.size} of ${LESSONS.length}.</div>
            <div class="school-section-title">Basics</div>
            <div class="school-grid">${groupHtml('basics')}</div>
            <div class="school-section-title">Manual gearbox</div>
            <div class="school-grid">${groupHtml('manual')}</div>
            <div class="school-section-title">Know the car</div>
            <div class="school-grid">${groupHtml('cars')}</div>
          </div>
        </div>`;
      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => this.actions.closeModal());
      this.elModalHost.querySelectorAll('[data-lesson]').forEach((el) => {
        el.addEventListener('click', () => {
          const lesson = LESSONS.find((l) => l.id === (el as HTMLElement).dataset.lesson);
          if (lesson) this.actions.startLesson(lesson);
        });
      });
      return;
    }

    if (this.modal === 'leaderboard') {
      const entries = this.save.leaderboard
        .filter((e) => e.mode === this.lbMode && e.difficulty === this.lbDiff && (this.lbCar === 'all' || e.carId === this.lbCar))
        .sort((a, b) => (this.lbMode === 'endless' ? (b.points ?? 0) - (a.points ?? 0) : (a.timeSec ?? 9999) - (b.timeSec ?? 9999)))
        .slice(0, 12);

      const rowsHtml = entries.length
        ? entries
            .map(
              (e, i) => `<div class="lb-row">
                <span style="color:var(--muted-dim);font-family:var(--mono)">${i + 1}</span>
                <span>${e.name}</span>
                <span style="color:var(--hud-muted)">${e.carId.toUpperCase()}</span>
                <span class="lb-val">${this.lbMode === 'endless' ? formatNum(e.points ?? 0) : formatTime(e.timeSec ?? 0)}</span>
              </div>`,
            )
            .join('')
        : `<div class="lb-empty">No runs saved on this device yet for ${this.lbMode === 'endless' ? 'Endless Rally' : 'Sprint'} (${this.lbDiff}).</div>`;

      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="overlay-panel">
            <div class="ov-header">
              <div class="ov-title">Leaderboard</div>
              <button class="ov-close" id="ov-close">${ICONS.close}</button>
            </div>
            <div class="inline-tabs">
              <button class="inline-tab ${this.lbMode === 'endless' ? 'active' : ''}" data-lbm="endless">${ICONS.infinitySm} Endless rally</button>
              <button class="inline-tab ${this.lbMode === 'sprint' ? 'active' : ''}" data-lbm="sprint">${ICONS.chevronsSm} Sprint</button>
            </div>
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px">
              <div class="inline-tabs">
                ${(['arcade', 'optimum', 'realistic'] as Difficulty[]).map((d) => `<button class="inline-tab ${this.lbDiff === d ? 'active' : ''}" data-lbd="${d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}
              </div>
              <div class="inline-tabs">
                ${(['all', 'e34', 'e30', 'e46', 'e36', 'e92'] as Array<'all' | CarId>).map((c) => `<button class="inline-tab ${this.lbCar === c ? 'active' : ''}" data-lbc="${c}">${c === 'all' ? 'All' : c.toUpperCase()}</button>`).join('')}
              </div>
            </div>
            <div class="lb-table">
              <div class="lb-head"><span>#</span><span>Name</span><span>Car</span><span class="lb-val">${this.lbMode === 'endless' ? 'Drift points' : 'Best time'}</span></div>
              ${rowsHtml}
            </div>
            <div class="ov-subfoot">Personal records stored locally on this device.</div>
          </div>
        </div>`;
      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => this.actions.closeModal());
      this.elModalHost.querySelectorAll('[data-lbm]').forEach((el) => el.addEventListener('click', () => { this.lbMode = (el as HTMLElement).dataset.lbm as 'endless' | 'sprint'; this.renderModal(); }));
      this.elModalHost.querySelectorAll('[data-lbd]').forEach((el) => el.addEventListener('click', () => { this.lbDiff = (el as HTMLElement).dataset.lbd as Difficulty; this.renderModal(); }));
      this.elModalHost.querySelectorAll('[data-lbc]').forEach((el) => el.addEventListener('click', () => { this.lbCar = (el as HTMLElement).dataset.lbc as 'all' | CarId; this.renderModal(); }));
      return;
    }

    if (this.modal === 'pioneer') {
      const track = this.audio.getCurrentTrack();
      const list = this.audio.tracks
        .map((t, i) => `<button class="pio-item ${i === this.audio.currentTrackIndex ? 'active' : ''}" data-tr="${i}"><span>${String(i + 1).padStart(2, '0')} · ${t.artist} — ${t.title}</span><span style="font-family:var(--mono)">${formatTime(t.durationSec).replace(/\.\d+$/, '')}</span></button>`)
        .join('');
      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="pioneer-card">
            <div class="ov-header">
              <div class="ov-title" style="font-size:16px">Pioneer MVH-150UB Sound</div>
              <button class="ov-close" id="ov-close">${ICONS.close}</button>
            </div>
            <div class="pio-faceplate">
              <button class="pio-dial" id="pio-play" title="Play / pause (K)">${this.audio.radioPlaying ? '❚❚' : '▶'}</button>
              <div class="pio-lcd">
                <div class="pio-track-title">${track.artist} — ${track.title}</div>
                <div class="pio-track-meta">Now playing ${String(this.audio.currentTrackIndex + 1).padStart(2, '0')} / ${String(this.audio.tracks.length).padStart(2, '0')} · ${formatTime(this.audio.radioElapsed).replace(/\.\d+$/, '')} / ${formatTime(track.durationSec).replace(/\.\d+$/, '')}</div>
              </div>
            </div>
            <div class="slider-group">
              <div class="slider-head"><span>Volume</span><span class="val" id="v-pio">${Math.round(this.save.audio.radio * 100)}%</span></div>
              <input type="range" class="hairline" id="sl-pio" min="0" max="100" value="${Math.round(this.save.audio.radio * 100)}" />
            </div>
            <div class="pio-controls">
              <div class="pio-btns">
                <button class="pio-btn" id="pio-prev">Prev [</button>
                <button class="pio-btn" id="pio-next">Next ]</button>
              </div>
              <button class="pio-btn" id="pio-add">+ Add music (MP3/WAV)</button>
            </div>
            <div class="pio-tracklist">${list}</div>
            <div class="ov-subfoot">K Play / pause · [ ] Tracks · O Close stereo · Built-in procedural winter-drive synth tracks + local files</div>
          </div>
        </div>`;
      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => this.actions.closeModal());
      this.elModalHost.querySelector('#pio-play')!.addEventListener('click', () => { this.audio.unlock(); this.audio.toggleRadioPlay(); this.renderModal(); });
      this.elModalHost.querySelector('#pio-prev')!.addEventListener('click', () => { this.audio.unlock(); this.audio.prevTrack(); this.renderModal(); });
      this.elModalHost.querySelector('#pio-next')!.addEventListener('click', () => { this.audio.unlock(); this.audio.nextTrack(); this.renderModal(); });
      this.elModalHost.querySelector('#pio-add')!.addEventListener('click', () => this.fileInput.click());
      const sl = this.elModalHost.querySelector('#sl-pio') as HTMLInputElement;
      sl.addEventListener('input', () => {
        this.save.audio.radio = Number(sl.value) / 100;
        this.elModalHost.querySelector('#v-pio')!.textContent = `${sl.value}%`;
        this.actions.saveChanged();
      });
      this.elModalHost.querySelectorAll('[data-tr]').forEach((el) => {
        el.addEventListener('click', () => {
          this.audio.unlock();
          this.audio.selectTrack(Number((el as HTMLElement).dataset.tr));
          this.audio.radioPlaying = true;
          this.renderModal();
        });
      });
      return;
    }

    if (this.modal === 'profile') {
      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="pioneer-card">
            <div class="ov-header">
              <div class="ov-title" style="font-size:16px">Driver Profile</div>
              <button class="ov-close" id="ov-close">${ICONS.close}</button>
            </div>
            <div class="setting-hint">What should we call you on this device's records?</div>
            <input type="text" id="prof-input" maxlength="20" value="${this.save.profileName}" style="padding:10px 12px;border-radius:6px;background:rgba(255,255,255,0.06);border:1px solid var(--hairline);color:var(--frost);outline:none" />
            <div class="pio-controls">
              <button class="story-cta" id="prof-save" style="margin:0;padding:8px 22px">Save name</button>
              <button class="pio-btn" id="prof-guest">Drive as Guest</button>
            </div>
          </div>
        </div>`;
      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => this.actions.closeModal());
      this.elModalHost.querySelector('#prof-save')!.addEventListener('click', () => {
        const v = (this.elModalHost.querySelector('#prof-input') as HTMLInputElement).value.trim();
        this.save.profileName = v || 'Guest';
        this.save.isGuest = !v || v === 'Guest';
        this.actions.saveChanged();
        this.renderScreen();
        this.actions.closeModal();
      });
      this.elModalHost.querySelector('#prof-guest')!.addEventListener('click', () => {
        this.save.profileName = 'Guest';
        this.save.isGuest = true;
        this.actions.saveChanged();
        this.renderScreen();
        this.actions.closeModal();
      });
      return;
    }

    if (this.modal === 'about') {
      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="overlay-panel">
            <div class="ov-header">
              <div class="ov-title">RAVE34 · v0.75.1</div>
              <button class="ov-close" id="ov-close">${ICONS.close}</button>
            </div>
            <div style="color:var(--hud-muted);font-size:13.5px;line-height:1.6">
              <p>A winter night rally and drift simulator built with Three.js, procedural PBR winter textures, custom rear-wheel-drive snow physics, real-time cockpit mirrors, and procedural Web Audio engines &amp; stereo synthesis.</p>
              <p style="margin-top:12px"><strong style="color:var(--frost)">Cars:</strong> E34 (M50B25 192 hp), E30 (S14B25 238 hp), E46 (S54B32 343 hp), E92 (S65B40 420 hp), E36 (S54B32 Tuned 450 hp).</p>
              <p style="margin-top:10px"><strong style="color:var(--frost)">Modes:</strong> Endless Rally with drift combos &amp; car unlocks, 6 timed Sprint stages (30.9 km total), and 15 interactive Driving School lessons.</p>
              <p style="margin-top:10px"><strong style="color:var(--frost)">Cabin features:</strong> Hold E for cold-start cranking at −34.0°C, working windshield wipers (Z), lowerable door window (T/G), high beams (B), swinging pine air freshener, live rear-view &amp; side mirrors, built-in WebM clip recorder (U), and Pioneer-style radio (O) with local MP3/WAV support.</p>
            </div>
          </div>
        </div>`;
      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => this.actions.closeModal());
      return;
    }

    if (this.modal === 'steerwith') {
      this.elModalHost.innerHTML = `
        <div class="overlay-backdrop">
          <div class="pioneer-card">
            <div class="ov-header">
              <div class="ov-title" style="font-size:16px">Steer with</div>
              <button class="ov-close" id="ov-close">${ICONS.close}</button>
            </div>
            <div style="display:flex;gap:12px;flex-wrap:wrap">
              ${(['keys', 'mouse', 'controller'] as const).map((m) => `<button class="pio-btn" style="${this.save.steering === m ? 'border-color:var(--ember);color:var(--ember)' : ''}" data-sm="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
            </div>
            <div class="ov-subfoot" style="line-height:1.5">
              • <strong>Keys:</strong> A/D or Arrow keys with speed-sensitive countersteer smoothing.<br>
              • <strong>Mouse:</strong> Move cursor horizontally while driving (press Y anytime to toggle).<br>
              • <strong>Controller / Wheel:</strong> Connect any USB/Bluetooth gamepad; axis 0 steers, triggers accelerate &amp; brake.<br>
              • <strong>Phone wheel / camera:</strong> Local Wi-Fi pairing requires a companion host server; desktop browser play works out of the box.
            </div>
          </div>
        </div>`;
      this.elModalHost.querySelector('#ov-close')!.addEventListener('click', () => this.actions.closeModal());
      this.elModalHost.querySelectorAll('[data-sm]').forEach((el) => {
        el.addEventListener('click', () => {
          this.save.steering = (el as HTMLElement).dataset.sm as 'keys' | 'mouse' | 'controller';
          this.actions.saveChanged();
          this.renderScreen();
          this.renderModal();
        });
      });
      return;
    }

    if (this.modal === 'crash') {
      this.elModalHost.innerHTML = `
        <div class="screen end-screen">
          <div class="end-title">Impact</div>
          <div style="color:var(--hud-muted);font-size:13.5px">${extra?.crashReason ?? 'Hit pine trees off the snowbank'}</div>
          <div class="end-stats">
            <div><strong>${extra?.crashSpeed ?? 0}</strong>km/h</div>
            <div><strong>${formatNum(extra?.finishPoints ?? 0)}</strong>points banked</div>
          </div>
          <div class="end-actions">
            <button class="pause-cta primary" id="cr-retry">Retry corner <span style="opacity:.6;font-family:var(--mono)">⌫</span></button>
            <button class="pause-cta" id="cr-restart">Restart <span style="opacity:.6;font-family:var(--mono)">R</span></button>
            <button class="pause-cta" id="cr-menu">Menu</button>
          </div>
        </div>`;
      this.elModalHost.querySelector('#cr-retry')!.addEventListener('click', () => this.actions.retryCorner());
      this.elModalHost.querySelector('#cr-restart')!.addEventListener('click', () => this.actions.restartRun());
      this.elModalHost.querySelector('#cr-menu')!.addEventListener('click', () => this.actions.returnToMenu());
      return;
    }

    if (this.modal === 'finish') {
      const stage = extra?.finishStage;
      const isNewBest = extra?.finishBest === undefined || (extra?.finishTime ?? 9999) < extra.finishBest;
      this.elModalHost.innerHTML = `
        <div class="screen end-screen finish">
          <div class="end-title">Stage finish</div>
          <div style="color:var(--accent);font-size:14px">${stage ? `${stage.index} · ${stage.name} (${(stage.lengthM / 1000).toFixed(1)} km)` : ''}</div>
          <div class="end-stats">
            <div><strong>${formatTime(extra?.finishTime ?? 0)}</strong>${isNewBest ? 'new personal best' : 'stage time'}</div>
            <div><strong>${formatNum(extra?.finishPoints ?? 0)}</strong>drift points</div>
          </div>
          <div class="end-actions">
            ${stage && stage.index < STAGES.length ? '<button class="pause-cta primary" id="fn-next">Next stage</button>' : ''}
            <button class="pause-cta ${stage && stage.index < STAGES.length ? '' : 'primary'}" id="fn-restart">Restart</button>
            <button class="pause-cta" id="fn-menu">Menu</button>
          </div>
        </div>`;
      this.elModalHost.querySelector('#fn-next')?.addEventListener('click', () => this.actions.nextStage());
      this.elModalHost.querySelector('#fn-restart')!.addEventListener('click', () => this.actions.restartRun());
      this.elModalHost.querySelector('#fn-menu')!.addEventListener('click', () => this.actions.returnToMenu());
    }
  }

  private renderSettingsTabContent(): string {
    if (this.settingsTab === 'audio') {
      const a = this.save.audio;
      return `
        <div class="slider-group">
          <div class="slider-head"><span>Master volume</span><span class="val" id="v-am">${Math.round(a.master * 100)}%</span></div>
          <input type="range" class="hairline" id="sl-am" min="0" max="100" value="${Math.round(a.master * 100)}" />
        </div>
        <div class="slider-group">
          <div class="slider-head"><span>Tyres and snow</span><span class="val" id="v-at">${Math.round(a.tyres * 100)}%</span></div>
          <input type="range" class="hairline" id="sl-at" min="0" max="100" value="${Math.round(a.tyres * 100)}" />
        </div>
        <div class="slider-group">
          <div class="slider-head"><span>Engine</span><span class="val" id="v-ae">${Math.round(a.engine * 100)}%</span></div>
          <input type="range" class="hairline" id="sl-ae" min="0" max="100" value="${Math.round(a.engine * 100)}" />
        </div>
        <div class="slider-group">
          <div class="slider-head"><span>Exhaust</span><span class="val" id="v-ax">${Math.round(a.exhaust * 100)}%</span></div>
          <input type="range" class="hairline" id="sl-ax" min="0" max="100" value="${Math.round(a.exhaust * 100)}" />
        </div>`;
    }

    if (this.settingsTab === 'graphics') {
      const g = this.save.graphics;
      const f = g.features;
      const modeDesc: Record<GraphicsPreset, string> = {
        smooth: 'FPS first. Simpler mirror updates & render scale.',
        balanced: 'Balanced crispness and frame pacing.',
        beautiful: 'Full resolution with crisp headlights & reflections.',
        manual: 'I keep what you set yourself.',
      };
      const fxChip = (key: keyof typeof f, label: string) =>
        `<button class="menu-toggle-btn" data-fx="${key}" style="gap:7px">
          <span class="toggle-switch ${f[key] ? 'on' : ''}"></span><span>${label}</span>
        </button>`;
      return `
        <div class="setting-row">
          <span class="setting-label">Graphics mode</span>
          <div class="inline-tabs">
            ${(['smooth', 'balanced', 'beautiful', 'manual'] as GraphicsPreset[]).map((m) => `<button class="inline-tab ${g.mode === m ? 'active' : ''}" data-gm="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
          </div>
        </div>
        <div class="setting-hint" style="text-align:right">${modeDesc[g.mode]}</div>
        ${
          g.mode === 'manual'
            ? `<div class="slider-group">
                <div class="slider-head"><span>Render scale</span><span class="val" id="v-rs">${Math.round(g.renderScale * 100)}%</span></div>
                <input type="range" class="hairline" id="sl-rs" min="50" max="100" value="${Math.round(g.renderScale * 100)}" />
              </div>
              <div class="setting-row">
                <span class="setting-label">FPS limit</span>
                <div class="inline-tabs">
                  ${([30, 60, 120, 0] as const).map((fpsOpt) => `<button class="inline-tab ${g.fpsLimit === fpsOpt ? 'active' : ''}" data-fps="${fpsOpt}">${fpsOpt === 0 ? 'Unlimited' : fpsOpt}</button>`).join('')}
                </div>
              </div>`
            : ''
        }
        <div class="setting-row">
          <span class="setting-label">Show FPS</span>
          <div class="inline-tabs">
            <button class="inline-tab ${!g.showFps ? 'active' : ''}" data-sf="0">Off</button>
            <button class="inline-tab ${g.showFps ? 'active' : ''}" data-sf="1">On</button>
          </div>
        </div>
        <div style="border-top:1px solid var(--hairline);padding-top:8px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px 16px;font-size:12px">
          ${fxChip('volumetricFog', 'Volumetric fog')}
          ${fxChip('planarReflection', 'Planar reflection')}
          ${fxChip('sss', 'Snow SSS')}
          ${fxChip('ssao', 'Ambient occlusion')}
          ${fxChip('shadows', 'Soft shadows')}
          ${fxChip('motionBlur', 'Motion blur')}
        </div>`;
    }

    if (this.settingsTab === 'steering') {
      return `
        <div class="setting-row">
          <span class="setting-label">Input method</span>
          <div class="inline-tabs">
            ${(['keys', 'mouse', 'controller'] as const).map((m) => `<button class="inline-tab ${this.save.steering === m ? 'active' : ''}" data-stmode="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}
          </div>
        </div>
        <div class="slider-group">
          <div class="slider-head"><span>Steering speed</span><span class="val" id="v-stsp">×${this.save.steeringSpeed.toFixed(2)}</span></div>
          <input type="range" class="hairline" id="sl-stsp" min="40" max="180" value="${Math.round(this.save.steeringSpeed * 100)}" />
        </div>`;
    }

    // Default: Controls keybind list
    return `
      <div class="keybind-grid">
        ${KEY_BINDINGS.map(([label, key]) => `<div class="keybind-item"><span style="color:var(--hud-muted)">${label}</span><span class="kbd">${key}</span></div>`).join('')}
      </div>`;
  }

  private wireSettingsTabInputs(): void {
    const a = this.save.audio;
    const wire = (id: string, vid: string, fn: (v: number) => string) => {
      const el = this.elModalHost.querySelector(id) as HTMLInputElement | null;
      if (!el) return;
      el.addEventListener('input', () => {
        this.elModalHost.querySelector(vid)!.textContent = fn(Number(el.value));
        this.actions.saveChanged();
      });
    };
    wire('#sl-am', '#v-am', (v) => { a.master = v / 100; return `${v}%`; });
    wire('#sl-at', '#v-at', (v) => { a.tyres = v / 100; return `${v}%`; });
    wire('#sl-ae', '#v-ae', (v) => { a.engine = v / 100; return `${v}%`; });
    wire('#sl-ax', '#v-ax', (v) => { a.exhaust = v / 100; return `${v}%`; });
    wire('#sl-rs', '#v-rs', (v) => { this.save.graphics.renderScale = v / 100; return `${v}%`; });
    wire('#sl-stsp', '#v-stsp', (v) => { this.save.steeringSpeed = v / 100; return `×${(v / 100).toFixed(2)}`; });

    this.elModalHost.querySelectorAll('[data-gm]').forEach((el) => {
      el.addEventListener('click', () => {
        const mode = (el as HTMLElement).dataset.gm as GraphicsPreset;
        this.save.graphics.mode = mode;
        if (mode === 'smooth') this.save.graphics.renderScale = 0.72;
        if (mode === 'balanced') this.save.graphics.renderScale = 0.9;
        if (mode === 'beautiful') this.save.graphics.renderScale = 1.0;
        this.actions.saveChanged();
        this.renderModal();
      });
    });
    this.elModalHost.querySelectorAll('[data-fps]').forEach((el) => {
      el.addEventListener('click', () => {
        this.save.graphics.fpsLimit = Number((el as HTMLElement).dataset.fps) as 0 | 30 | 60 | 120;
        this.actions.saveChanged();
        this.renderModal();
      });
    });
    this.elModalHost.querySelectorAll('[data-sf]').forEach((el) => {
      el.addEventListener('click', () => {
        this.save.graphics.showFps = (el as HTMLElement).dataset.sf === '1';
        this.actions.saveChanged();
        this.renderModal();
      });
    });
    this.elModalHost.querySelectorAll('[data-fx]').forEach((el) => {
      el.addEventListener('click', () => {
        const key = (el as HTMLElement).dataset.fx as keyof typeof this.save.graphics.features;
        this.save.graphics.features[key] = !this.save.graphics.features[key];
        this.save.graphics.mode = 'manual';
        this.actions.saveChanged();
        this.renderModal();
      });
    });
    this.elModalHost.querySelectorAll('[data-stmode]').forEach((el) => {
      el.addEventListener('click', () => {
        this.save.steering = (el as HTMLElement).dataset.stmode as 'keys' | 'mouse' | 'controller';
        this.actions.saveChanged();
        this.renderModal();
      });
    });
  }
}
