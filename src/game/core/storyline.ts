// Complete 5-Act Storyline Campaign for BreachLedger: "The Ashen Ledger"

export interface StoryActSpec {
  act: number;
  title: string;
  subtitle: string;
  speaker: string;
  dialogue: string;
  objectiveLabel: string;
  targetType: 'kills' | 'groups' | 'monsters' | 'scattered' | 'gate' | 'boss';
  targetCount: number;
  rewardScrap: number;
  rewardXp: number;
  biomeIndex: number;
}

export const STORY_ACTS: StoryActSpec[] = [
  {
    act: 1,
    title: 'ACT I · THE BROKEN BASTION',
    subtitle: 'Secure the Sanctum Approaches',
    speaker: 'Captain Mirela',
    dialogue:
      'Commander, the Sanctum Fountain still burns bright behind us—retreat there anytime to mend wounded steel. Clear the scattered monsters probing our walls and hold the front!',
    objectiveLabel: 'Defeat 25 enemies or monsters near the Bastion',
    targetType: 'kills',
    targetCount: 25,
    rewardScrap: 90,
    rewardXp: 160,
    biomeIndex: 0,
  },
  {
    act: 2,
    title: 'ACT II · WOLVES OF THE ASHROAD',
    subtitle: 'Break the Outer Legions',
    speaker: 'Quartermaster Orin',
    dialogue:
      'Thirty warbands of the Abyssal Crown hold the roads. Hold your strike stick to charge heavy cleaves—only a charged blow cracks their shields and triggers sunder!',
    objectiveLabel: 'Break 5 enemy legion groups',
    targetType: 'groups',
    targetCount: 5,
    rewardScrap: 140,
    rewardXp: 240,
    biomeIndex: 0,
  },
  {
    act: 3,
    title: 'ACT III · SIEGE OF THE OUTER GATE',
    subtitle: 'Shatter the Iron Portcullis',
    speaker: 'Siegewright Tael',
    dialogue:
      'The portcullis is reinforced with siege iron and guarded by heavy mortar batteries. Breach the Outer Gate and gather the healing orbs left by fallen elites!',
    objectiveLabel: 'Breach the Outer Gate',
    targetType: 'gate',
    targetCount: 1,
    rewardScrap: 200,
    rewardXp: 340,
    biomeIndex: 2,
  },
  {
    act: 4,
    title: 'ACT IV · HUNT OF THE TEN BEHEMOTHS',
    subtitle: 'Topple the Giant Monster Packs',
    speaker: 'Archivist Vex',
    dialogue:
      'Ten packs of towering behemoths prowl the outer wastes, shaking the stone with telegraphed slams. Topple three monster packs and arm your retinue from the fifty relics of the Ledger!',
    objectiveLabel: 'Wipe out 3 large monster groups',
    targetType: 'monsters',
    targetCount: 3,
    rewardScrap: 280,
    rewardXp: 460,
    biomeIndex: 1,
  },
  {
    act: 5,
    title: 'ACT V · THE ABYSSAL CROWN',
    subtitle: 'Slay the Siege Lord of the Keep',
    speaker: 'Lord Commander (You)',
    dialogue:
      'The road to the Inner Keep stands open. Rally every surviving blade, charge the killing blow, and seal the Abyssal Crown in the BreachLedger forever!',
    objectiveLabel: 'Slay the Abyssal Siege Lord',
    targetType: 'boss',
    targetCount: 1,
    rewardScrap: 500,
    rewardXp: 800,
    biomeIndex: 1,
  },
];

export interface StoryProgressState {
  currentAct: number; // 1..5
  completedActs: number[];
  actBannerDismissed: number;
  campaignComplete: boolean;
}

export function createDefaultStoryState(): StoryProgressState {
  return {
    currentAct: 1,
    completedActs: [],
    actBannerDismissed: 0,
    campaignComplete: false,
  };
}

export function getActSpec(act: number): StoryActSpec {
  return STORY_ACTS[Math.max(0, Math.min(STORY_ACTS.length - 1, act - 1))];
}
