export const RUNTIME = {
  seed: null,
  demoMeta: null,
  stateKey: 'nine-shows-p03-r1-state-v1',
  priorStateKeys: [
    'nine-shows-p03-state-v1',
    'nine-shows-p02-r3-state-v1',
    'nine-shows-p02-r2-state-v1',
    'nine-shows-p02-r1-state-v1',
    'nine-shows-p02-state-v1',
    'nine-shows-p01-r4-3-state-v1',
    'nine-shows-p01-r4-2-state-v1',
    'nine-shows-p01-r4-state-v1',
    'nine-shows-p01-r3-state-v1',
    'nine-shows-p01-r2-state-v1',
  ],
  roleKey: 'nine-shows-p03-r1-role-v1',
  priorRoleKey: 'nine-shows-p03-role-v1',
  isDemo: false,
  defaultOfflineRole: 'finance',
  defaultDevRole: 'ana',
  upgradeState: null,
  backupKey: null,
};

export function configureRuntime(options) {
  Object.assign(RUNTIME, options);
}
