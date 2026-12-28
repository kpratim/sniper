// Who a bullet or a blast can hurt. Pure.

/** Hostages wear no vest, so a blast does them more harm. */
export const BARE = 1.6;
/** Hits a fuel tank or an ammunition load takes before it blows up. */
export const FUSE = 4;

/** A bullet that has already gone through a terrorist cannot hurt a hostage. */
export const bulletHurts = (hostage: boolean, spent: boolean) => !(hostage && spent);

/** Damage out of 100 to someone in the open, `d` metres from a blast that reaches `r` metres. */
export const blastDamage = (d: number, r: number, hostage: boolean) => Math.max(0, 190 * (1 - d / r) * (hostage ? BARE : 1));
