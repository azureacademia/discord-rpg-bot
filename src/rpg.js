export function levelForXp(xp) {
  if (!Number.isFinite(xp) || xp < 0) throw new RangeError("XP harus angka positif.");
  return Math.floor(Math.sqrt(xp / 100));
}

export function xpForNextLevel(level) {
  if (!Number.isInteger(level) || level < 0) throw new RangeError("Level tidak valid.");
  return (level + 1) ** 2 * 100;
}

export function randomInt(min, max, random = Math.random) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    throw new RangeError("Rentang acak tidak valid.");
  }
  return Math.floor(random() * (max - min + 1)) + min;
}

export function adventureReward(random = Math.random) {
  const success = random() < 0.75;
  return {
    success,
    coins: success ? randomInt(20, 120, random) : randomInt(0, 15, random),
    xp: success ? randomInt(15, 60, random) : randomInt(5, 15, random),
  };
}
