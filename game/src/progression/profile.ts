export interface Profile {
  version: 1;
  exp: number;
  coins: number;
  wins: number;
  losses: number;
  draws: number;
  rewardedMatchIds: string[];
  unlockedSpells: string[];
}

export interface Settlement {
  matchId: string;
  winner: 'red' | 'blue' | 'draw';
  profileId: 'red' | 'blue';
}

const STORAGE_KEY = 'magicduel.profile.v1';
const BASE_REWARD = { exp: 20, coins: 20 };

function emptyProfile(): Profile {
  return { version: 1, exp: 0, coins: 0, wins: 0, losses: 0, draws: 0, rewardedMatchIds: [], unlockedSpells: [] };
}

function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<Profile>;
  return profile.version === 1
    && ['exp', 'coins', 'wins', 'losses', 'draws'].every((key) => Number.isInteger(profile[key as keyof Profile]) && Number(profile[key as keyof Profile]) >= 0)
    && Array.isArray(profile.rewardedMatchIds) && profile.rewardedMatchIds.every((id) => typeof id === 'string')
    && Array.isArray(profile.unlockedSpells) && profile.unlockedSpells.every((id) => typeof id === 'string');
}

/** Versioned local profile. No account, network, payment, or stat progression. */
export class ProfileStore {
  private profile: Profile;
  private readonly storage: Storage | null;

  constructor(storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage) {
    this.storage = storage;
    this.profile = this.load();
  }

  private load(): Profile {
    if (!this.storage) return emptyProfile();
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return emptyProfile();
      const parsed: unknown = JSON.parse(raw);
      return isProfile(parsed) ? parsed : emptyProfile();
    } catch {
      return emptyProfile();
    }
  }

  private save(): void {
    this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.profile));
  }

  snapshot(): Profile {
    return structuredClone(this.profile);
  }

  /** Rewards are settled once per matchId. Development demos simply do not call this. */
  settle(result: Settlement): { applied: boolean; profile: Profile } {
    const key = `${result.matchId}:${result.profileId}`;
    if (this.profile.rewardedMatchIds.includes(key)) return { applied: false, profile: this.snapshot() };
    const won = result.winner === result.profileId;
    const draw = result.winner === 'draw';
    this.profile.exp += BASE_REWARD.exp + (won ? 20 : 0);
    this.profile.coins += BASE_REWARD.coins + (won ? 30 : draw ? 0 : 10);
    if (draw) this.profile.draws++;
    else if (won) this.profile.wins++;
    else this.profile.losses++;
    this.profile.rewardedMatchIds.push(key);
    this.save();
    return { applied: true, profile: this.snapshot() };
  }

  unlock(spellIds: string[]): void {
    this.profile.unlockedSpells = [...new Set([...this.profile.unlockedSpells, ...spellIds])].sort();
    this.save();
  }

  reset(): void {
    this.profile = emptyProfile();
    this.save();
  }
}
