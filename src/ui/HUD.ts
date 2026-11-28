import type { GraphicsQuality } from '../engine/RenderPipeline';
import { OUTFIT_PALETTES } from '../entities/PlayerCharacter';
import type { ProgressSnapshot } from '../state/ProgressionStore';

export class HUD {
  private readonly loader = document.getElementById('loader')!;
  private readonly loaderArc = document.getElementById('loader-arc') as unknown as SVGCircleElement;
  private readonly loaderStatus = document.getElementById('loader-status')!;
  private readonly wipe = document.getElementById('wipe')!;
  private readonly hudRoot = document.getElementById('hud')!;

  private readonly btnSound = document.getElementById('btn-sound')!;
  private readonly iconSoundOff = document.getElementById('icon-sound-off')!;
  private readonly iconSoundOn = document.getElementById('icon-sound-on')!;
  private readonly btnColor = document.getElementById('btn-color')!;
  private readonly colorSwatch = document.getElementById('color-swatch')!;
  private readonly btnQuality = document.getElementById('btn-quality')!;
  private readonly qualityLabel = document.getElementById('quality-label')!;
  private readonly btnInfo = document.getElementById('btn-info')!;
  private readonly btnCloseInfo = document.getElementById('btn-close-info')!;
  private readonly infoModal = document.getElementById('info-modal')!;
  private readonly infoProgress = document.getElementById('info-progress')!;
  private readonly secretsCounter = document.getElementById('secrets-counter')!;
  private readonly zonePill = document.getElementById('zone-pill')!;

  private readonly interactPrompt = document.getElementById('interact-prompt')!;
  private readonly interactLabel = document.getElementById('interact-label')!;

  private readonly playableHud = document.getElementById('playable-hud')!;
  private readonly playableTitle = document.getElementById('playable-title')!;
  private readonly playableHint = document.getElementById('playable-hint')!;
  private readonly playableStats = document.getElementById('playable-stats')!;
  private readonly btnExitPlayable = document.getElementById('btn-exit-playable')!;
  private readonly meterWrap = document.getElementById('playable-meter-wrap')!;
  private readonly meterBar = document.getElementById('playable-meter-bar')!;
  private readonly meterZone = document.getElementById('playable-meter-zone')!;
  private readonly meterCursor = document.getElementById('playable-meter-cursor')!;
  private readonly btnPlayableAction = document.getElementById('btn-playable-action')!;
  private readonly gulelCrosshair = document.getElementById('gulel-crosshair')!;

  private readonly toast = document.getElementById('toast')!;
  private readonly touchControls = document.getElementById('touch-controls')!;
  private readonly touchJump = document.getElementById('touch-jump')!;
  private readonly touchAction = document.getElementById('touch-action')!;

  private toastTimer: number | null = null;

  constructor(handlers: {
    onToggleSound: () => void;
    onCycleColor: () => void;
    onToggleQuality: () => void;
    onInteract: () => void;
    onExitPlayable: () => void;
    onPlayableAction: () => void;
    onTouchJump: () => void;
  }) {
    this.btnSound.addEventListener('click', handlers.onToggleSound);
    this.btnColor.addEventListener('click', handlers.onCycleColor);
    this.btnQuality.addEventListener('click', handlers.onToggleQuality);
    this.interactPrompt.addEventListener('click', handlers.onInteract);
    this.touchAction.addEventListener('click', handlers.onInteract);
    this.btnExitPlayable.addEventListener('click', handlers.onExitPlayable);
    this.btnPlayableAction.addEventListener('click', handlers.onPlayableAction);
    this.touchJump.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handlers.onTouchJump();
    });

    this.btnInfo.addEventListener('click', () => this.infoModal.classList.remove('hidden'));
    this.btnCloseInfo.addEventListener('click', () => this.infoModal.classList.add('hidden'));
    this.infoModal.addEventListener('click', (e) => {
      if (e.target === this.infoModal) this.infoModal.classList.add('hidden');
    });

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (isTouch) {
      this.touchControls.classList.remove('hidden');
    }
  }

  public setLoadingProgress(fraction: number, label: string): void {
    const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    const circumference = 119.38;
    this.loaderArc.style.strokeDashoffset = String(circumference * (1 - fraction));
    this.loaderStatus.textContent = `${label} ${pct}%`;
  }

  public revealScene(): void {
    this.loader.classList.add('fade-out');
    setTimeout(() => {
      this.wipe.classList.add('revealed');
      this.hudRoot.classList.remove('hud-hidden');
    }, 280);
    setTimeout(() => {
      this.loader.classList.add('hidden');
      this.wipe.classList.add('hidden');
    }, 1500);
  }

  public syncProgress(snap: ProgressSnapshot): void {
    this.secretsCounter.textContent = `${snap.secretsFound.length}/5`;
    const palette = OUTFIT_PALETTES[snap.outfitColorIndex % OUTFIT_PALETTES.length];
    this.colorSwatch.style.background = palette.cssHex;
    this.iconSoundOff.classList.toggle('hidden', !snap.muted);
    this.iconSoundOn.classList.toggle('hidden', snap.muted);

    const cycleTxt = snap.cycleBestSec > 0 ? `${snap.cycleBestSec}s` : '—';
    this.infoProgress.textContent =
      `Secrets: ${snap.secretsFound.length}/5  ·  ` +
      `Kanche Wins: ${snap.kancheWins}  ·  ` +
      `Best Gilli: ${snap.gilliBestDanda} dandas  ·  ` +
      `Mangoes: ${snap.mangoesPlucked}  ·  ` +
      `Kites Cut: ${snap.kitesCut}  ·  ` +
      `Cycle Lap: ${cycleTxt}  ·  ` +
      `Cool-downs: ${snap.handpumpCooled}  ·  ` +
      `Radio: ${snap.radioTuned ? 'Tuned' : '—'}`;
  }

  public setQuality(quality: GraphicsQuality): void {
    this.qualityLabel.textContent = quality === 'high' ? 'HD' : '60P';
  }

  public setZone(zone: string): void {
    if (this.zonePill.textContent !== zone) {
      this.zonePill.textContent = zone;
    }
  }

  public setInteractPrompt(label: string | null): void {
    if (label) {
      this.interactLabel.textContent = label;
      this.interactPrompt.classList.remove('hidden');
      this.touchAction.classList.remove('hidden');
    } else {
      this.interactPrompt.classList.add('hidden');
      this.touchAction.classList.add('hidden');
    }
  }

  public showPlayableOverlay(options: {
    title: string;
    hint: string;
    stats: string;
    showMeter?: boolean;
    meterProgress?: number;
    sweetZoneStart?: number;
    sweetZoneWidth?: number;
    actionLabel?: string | null;
    showCrosshair?: boolean;
  }): void {
    this.playableHud.classList.remove('hidden');
    this.playableTitle.textContent = options.title;
    this.playableHint.textContent = options.hint;
    this.playableStats.textContent = options.stats;

    if (options.showMeter) {
      this.meterWrap.classList.remove('hidden');
      const pct = Math.max(0, Math.min(100, (options.meterProgress ?? 0) * 100));
      this.meterBar.style.width = `${pct}%`;
      this.meterCursor.style.left = `calc(${pct}% - 2px)`;
      if (options.sweetZoneStart !== undefined && options.sweetZoneWidth !== undefined) {
        this.meterZone.classList.remove('hidden');
        this.meterZone.style.left = `${options.sweetZoneStart * 100}%`;
        this.meterZone.style.width = `${options.sweetZoneWidth * 100}%`;
      } else {
        this.meterZone.classList.add('hidden');
      }
    } else {
      this.meterWrap.classList.add('hidden');
    }

    if (options.actionLabel) {
      this.btnPlayableAction.classList.remove('hidden');
      this.btnPlayableAction.textContent = options.actionLabel;
    } else {
      this.btnPlayableAction.classList.add('hidden');
    }

    this.gulelCrosshair.classList.toggle('hidden', !options.showCrosshair);
  }

  public hidePlayableOverlay(): void {
    this.playableHud.classList.add('hidden');
    this.gulelCrosshair.classList.add('hidden');
  }

  public showToast(msg: string, durationMs = 2600): void {
    this.toast.textContent = msg;
    this.toast.classList.remove('hidden');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.add('hidden');
      this.toastTimer = null;
    }, durationMs);
  }
}
