export interface ProgressSnapshot {
  secretsFound: string[];
  kancheWins: number;
  gilliBestDanda: number;
  mangoesPlucked: number;
  kitesCut: number;
  cycleBestSec: number;
  handpumpCooled: number;
  radioTuned: boolean;
  outfitColorIndex: number;
  muted: boolean;
}

const STORAGE_KEY = 'garmi-ki-chhutti-v1-progress';

const DEFAULT_SNAPSHOT: ProgressSnapshot = {
  secretsFound: [],
  kancheWins: 0,
  gilliBestDanda: 0,
  mangoesPlucked: 0,
  kitesCut: 0,
  cycleBestSec: 0,
  handpumpCooled: 0,
  radioTuned: false,
  outfitColorIndex: 0,
  muted: true
};

export class ProgressionStore {
  private state: ProgressSnapshot;
  private readonly listeners = new Set<(snap: ProgressSnapshot) => void>();

  constructor() {
    this.state = this.load();
  }

  public getSnapshot(): ProgressSnapshot {
    return {
      ...this.state,
      secretsFound: [...this.state.secretsFound]
    };
  }

  public subscribe(fn: (snap: ProgressSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => this.listeners.delete(fn);
  }

  public markSecretFound(id: string): boolean {
    if (this.state.secretsFound.includes(id)) return false;
    this.state.secretsFound.push(id);
    this.persist();
    return true;
  }

  public recordKancheWin(): void {
    this.state.kancheWins += 1;
    this.persist();
  }

  public recordGilliScore(dandaLengths: number): boolean {
    if (dandaLengths > this.state.gilliBestDanda) {
      this.state.gilliBestDanda = Number(dandaLengths.toFixed(1));
      this.persist();
      return true;
    }
    return false;
  }

  public addPluckedMango(count = 1): void {
    this.state.mangoesPlucked += count;
    this.persist();
  }

  public recordKiteCut(): void {
    this.state.kitesCut += 1;
    this.persist();
  }

  public recordCycleLap(seconds: number): boolean {
    const rounded = Number(seconds.toFixed(1));
    if (this.state.cycleBestSec === 0 || rounded < this.state.cycleBestSec) {
      this.state.cycleBestSec = rounded;
      this.persist();
      return true;
    }
    return false;
  }

  public recordHandpumpCooled(): void {
    this.state.handpumpCooled += 1;
    this.persist();
  }

  public markRadioTuned(): boolean {
    if (this.state.radioTuned) return false;
    this.state.radioTuned = true;
    this.persist();
    return true;
  }

  public setOutfitColorIndex(index: number): void {
    this.state.outfitColorIndex = index;
    this.persist();
  }

  public setMuted(muted: boolean): void {
    this.state.muted = muted;
    this.persist();
  }

  private load(): ProgressSnapshot {
    try {
      if (typeof localStorage === 'undefined') return { ...DEFAULT_SNAPSHOT };
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SNAPSHOT };
      const parsed = JSON.parse(raw) as Partial<ProgressSnapshot>;
      return {
        secretsFound: Array.isArray(parsed.secretsFound) ? parsed.secretsFound : [],
        kancheWins: typeof parsed.kancheWins === 'number' ? parsed.kancheWins : 0,
        gilliBestDanda: typeof parsed.gilliBestDanda === 'number' ? parsed.gilliBestDanda : 0,
        mangoesPlucked: typeof parsed.mangoesPlucked === 'number' ? parsed.mangoesPlucked : 0,
        kitesCut: typeof parsed.kitesCut === 'number' ? parsed.kitesCut : 0,
        cycleBestSec: typeof parsed.cycleBestSec === 'number' ? parsed.cycleBestSec : 0,
        handpumpCooled: typeof parsed.handpumpCooled === 'number' ? parsed.handpumpCooled : 0,
        radioTuned: typeof parsed.radioTuned === 'boolean' ? parsed.radioTuned : false,
        outfitColorIndex: typeof parsed.outfitColorIndex === 'number' ? parsed.outfitColorIndex : 0,
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : true
      };
    } catch {
      return { ...DEFAULT_SNAPSHOT };
    }
  }

  private persist(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // Ignore storage quota errors
    }
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }
}
