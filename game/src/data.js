// ABYSS ANGLER data: fish species, rarity tiers and shop upgrades.
// Every species has its own colour, silhouette, depth band, speed,
// struggle strength, weight range and coin value, so the log, the
// collection book and the water itself all read at a glance.

export const RARITY = {
  common: { name: "Common", color: "#f8f9fa", rank: 1 },
  rare: { name: "Rare", color: "#48cae4", rank: 2 },
  epic: { name: "Epic", color: "#c77dff", rank: 3 },
  legend: { name: "Legend", color: "#ff9f1c", rank: 4 },
  mythic: { name: "Mythic", color: "#ef476f", rank: 5 },
};

// depth is measured in pixels below the waterline (0 = surface).
// shape picks the silhouette the renderer draws: fish, eel, ray,
// shark or beast. weight is the base spawn weight before the
// distance / depth / upgrade bonuses are applied.
export const FISH_TYPES = [
  { id: "silver", name: "Silver Minnow", rarity: "common", shape: "fish",
    minW: 0.2, maxW: 0.8, minV: 8, maxV: 20, color: "#e9ecef", belly: "#adb5bd",
    size: 34, depth: [10, 120], speed: 55, struggle: 0.35, weight: 34 },
  { id: "coral", name: "Coral Bream", rarity: "common", shape: "fish",
    minW: 0.6, maxW: 1.5, minV: 18, maxV: 35, color: "#ff6b6b", belly: "#ffd6a5",
    size: 46, depth: [30, 170], speed: 48, struggle: 0.45, weight: 25 },
  { id: "mackerel", name: "Blueback Mackerel", rarity: "common", shape: "fish",
    minW: 0.8, maxW: 2.2, minV: 25, maxV: 50, color: "#2ec4b6", belly: "#caf0f8",
    size: 54, depth: [80, 240], speed: 74, struggle: 0.55, weight: 19 },
  { id: "goldperch", name: "Goldfin Perch", rarity: "rare", shape: "fish",
    minW: 1.5, maxW: 4.0, minV: 60, maxV: 120, color: "#ffd60a", belly: "#fff3b0",
    size: 64, depth: [100, 280], speed: 58, struggle: 0.75, weight: 10 },
  { id: "violeteel", name: "Violet Eel", rarity: "rare", shape: "eel",
    minW: 2.0, maxW: 5.5, minV: 90, maxV: 180, color: "#9d4edd", belly: "#e0aaff",
    size: 92, depth: [220, 380], speed: 64, struggle: 0.9, weight: 6 },
  { id: "lantern", name: "Neon Lanternfish", rarity: "rare", shape: "fish",
    minW: 1.0, maxW: 3.0, minV: 110, maxV: 220, color: "#00f5d4", belly: "#caffbf",
    size: 52, depth: [250, 390], speed: 42, struggle: 0.8, weight: 5 },
  { id: "ruby", name: "Ruby Snapper", rarity: "epic", shape: "fish",
    minW: 3.0, maxW: 7.0, minV: 220, maxV: 420, color: "#ef476f", belly: "#ffc8dd",
    size: 74, depth: [180, 360], speed: 60, struggle: 1.1, weight: 3.2 },
  { id: "ghostray", name: "Ghost Ray", rarity: "epic", shape: "ray",
    minW: 5.0, maxW: 12.0, minV: 350, maxV: 650, color: "#bde0fe", belly: "#edf6f9",
    size: 110, depth: [270, 400], speed: 46, struggle: 1.25, weight: 1.8 },
  { id: "mechshark", name: "Mech Shark", rarity: "legend", shape: "shark",
    minW: 10.0, maxW: 25.0, minV: 800, maxV: 1500, color: "#adb5bd", belly: "#dee2e6",
    size: 140, depth: [290, 400], speed: 80, struggle: 1.6, weight: 0.7 },
  { id: "abyss", name: "Abyss Beast", rarity: "mythic", shape: "beast",
    minW: 30.0, maxW: 80.0, minV: 2500, maxV: 5000, color: "#241b4d", belly: "#5a189a",
    size: 195, depth: [320, 410], speed: 38, struggle: 2.1, weight: 0.18 },
];

export const SHOP = [
  { id: "rod", name: "Abyss Rod", desc: "Reel speed +12% per level",
    maxLevel: 3, prices: [120, 320, 750] },
  { id: "line", name: "Titanium Line", desc: "Tension tolerance +28% per level",
    maxLevel: 3, prices: [100, 280, 680] },
  { id: "bait", name: "Glow Bait", desc: "Rare fish weight +22% per level",
    maxLevel: 3, prices: [150, 420, 980] },
  { id: "lamp", name: "Deep Lamp", desc: "Legend/Mythic weight +65% per level",
    maxLevel: 3, prices: [260, 700, 1600] },
];

export const CASTS_PER_DAY = 8;
export const START_COINS = 120;
