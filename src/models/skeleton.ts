// Shared by the offline body bake and the runtime rig. Bind pose: standing, facing +Z, left side at +X, metres.
export const BONES = [
  { name: 'hips', parent: -1, at: [0, 0.97, 0] },
  { name: 'spine', parent: 0, at: [0, 1.1, 0] },
  { name: 'chest', parent: 1, at: [0, 1.28, 0] },
  { name: 'neck', parent: 2, at: [0, 1.485, -0.012] },
  { name: 'head', parent: 3, at: [0, 1.58, 0.004] },
  { name: 'upperArmL', parent: 2, at: [0.185, 1.43, -0.01] },
  { name: 'foreArmL', parent: 5, at: [0.365, 1.204, -0.01] },
  { name: 'handL', parent: 6, at: [0.527, 1.001, -0.01] },
  { name: 'upperArmR', parent: 2, at: [-0.185, 1.43, -0.01] },
  { name: 'foreArmR', parent: 8, at: [-0.365, 1.204, -0.01] },
  { name: 'handR', parent: 9, at: [-0.527, 1.001, -0.01] },
  { name: 'thighL', parent: 0, at: [0.095, 0.93, 0] },
  { name: 'shinL', parent: 11, at: [0.105, 0.505, 0.012] },
  { name: 'footL', parent: 12, at: [0.11, 0.085, -0.02] },
  { name: 'thighR', parent: 0, at: [-0.095, 0.93, 0] },
  { name: 'shinR', parent: 14, at: [-0.105, 0.505, 0.012] },
  { name: 'footR', parent: 15, at: [-0.11, 0.085, -0.02] },
] as const;
export type BoneName = (typeof BONES)[number]['name'];
export const BONE: Record<BoneName, number> = Object.fromEntries(BONES.map((b, i) => [b.name, i])) as Record<BoneName, number>;
