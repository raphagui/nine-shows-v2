import { configureEnvironment } from './domain.mjs';
import { configureRuntime } from './runtime-config.mjs';
import { HO05_ARTISTS, HO05_META, HO05_ROLES, HO05_STORAGE, ho05Seed, upgradeHo05State } from './ho05-demo.mjs';

configureEnvironment({ artists: HO05_ARTISTS, roles: HO05_ROLES });
configureRuntime({
  seed: ho05Seed,
  demoMeta: HO05_META,
  stateKey: HO05_STORAGE.stateKey,
  priorStateKeys: [],
  roleKey: HO05_STORAGE.roleKey,
  priorRoleKey: null,
  isDemo: true,
  defaultOfflineRole: 'admin',
  defaultDevRole: 'admin',
  upgradeState: upgradeHo05State,
  backupKey: HO05_STORAGE.backupKey,
});
