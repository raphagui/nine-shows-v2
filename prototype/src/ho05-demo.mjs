import { blankShow } from './domain.mjs';
import { saveEntry, deliver } from './production.mjs';
import { saveTerms, saveVersion } from './economics.mjs';

export const HO05_STORAGE = {
  stateKey: 'nine-shows-demo-ho05-state-v1',
  roleKey: 'nine-shows-demo-ho05-role-v1',
  backupKey: 'nine-shows-demo-ho05-state-v1-backup-pre-i04',
};

export const HO05_SCHEMA_VERSION = 4;

const HO05_PROFILE_DEFAULTS = {
  'DJ Aimi': {
    defaultHolder: 'nine-organization',
    defaultPayer: 'nine-organization',
    defaultFee: '10',
    defaultCommission: '10',
  },
  Jhow: {
    defaultHolder: 'nine-organization',
    defaultPayer: 'nine-organization',
    defaultFee: '10',
    defaultCommission: '10',
  },
  'DJ Keevin': {
    defaultHolder: 'nine-organization',
    defaultPayer: 'nine-organization',
    defaultFee: '10',
    defaultCommission: '10',
  },
};

function ho05DefaultTeams() {
  return [
    {
      id: 'team-nine',
      name: 'Nine Shows',
      kind: 'institutional',
      participating: true,
      holderId: 'nine-organization',
      description: 'Operação institucional · agenda comercial, produção e financeiro internos',
      artists: ['DJ Aimi', 'Jhow', 'DJ Keevin'],
    },
    {
      id: 'team-alexia',
      name: 'Equipe DJ Alexia',
      kind: 'external',
      participating: true,
      holderId: 'org-team-alexia',
      description: 'Equipe externa participante · inicialmente sem usuários externos ativos',
      artists: ['DJ Alexia'],
    },
  ];
}

function ho05DefaultPeople() {
  return [
    {
      id: 'admin',
      roleKey: 'admin',
      name: 'Guilherme Duarte',
      initials: 'GD',
      receiverId: 'ho05-guilherme',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['admin', 'seller', 'finance'], artists: ['DJ Aimi', 'Jhow', 'DJ Keevin'], artistScopeMode: 'all', canReceiveNineFees: true, active: true }],
    },
    {
      id: 'bruno',
      roleKey: 'bruno',
      name: 'Bruno Cardoso',
      initials: 'BC',
      receiverId: 'ho05-bruno',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['admin', 'seller', 'finance'], artists: ['DJ Aimi', 'Jhow', 'DJ Keevin'], artistScopeMode: 'all', canReceiveNineFees: true, active: true }],
    },
    {
      id: 'samyr',
      roleKey: 'samyr',
      name: 'Samyr',
      initials: 'SM',
      receiverId: 'ho05-samyr',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['seller'], artists: ['DJ Aimi', 'DJ Alexia', 'Jhow', 'DJ Keevin'], artistScopeMode: 'all', active: true }],
    },
    {
      id: 'peterson',
      roleKey: 'peterson',
      name: 'Peterson',
      initials: 'PT',
      receiverId: 'ho05-peterson',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['seller'], artists: ['DJ Aimi', 'DJ Alexia', 'Jhow', 'DJ Keevin'], artistScopeMode: 'all', active: true }],
    },
    {
      id: 'pizza',
      roleKey: 'pizza',
      name: 'Pizza',
      initials: 'PZ',
      receiverId: 'ho05-pizza',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['producer'], artists: ['DJ Aimi'], artistScopeMode: 'selected', active: true }],
    },
    {
      id: 'ph',
      roleKey: 'ph',
      name: 'PH',
      initials: 'PH',
      receiverId: 'ho05-ph',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['producer'], artists: ['Jhow'], artistScopeMode: 'selected', active: true }],
    },
    {
      id: 'fabio',
      roleKey: 'fabio',
      name: 'Fabio',
      initials: 'FB',
      receiverId: 'ho05-fabio',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['producer'], artists: ['DJ Keevin'], artistScopeMode: 'selected', active: true }],
    },
    {
      id: 'lourenco',
      roleKey: 'lourenco',
      name: 'Lourenço',
      initials: 'LR',
      receiverId: 'ho05-lourenco',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['producer'], artists: ['DJ Aimi', 'Jhow', 'DJ Keevin'], artistScopeMode: 'all', active: true }],
    },
    {
      id: 'gertrudes',
      roleKey: 'gertrudes',
      name: 'Gertrudes',
      initials: 'GT',
      receiverId: 'ho05-gertrudes',
      artist: null,
      professional: false,
      links: [{ org: 'team-nine', roles: ['finance'], artists: ['DJ Aimi', 'Jhow', 'DJ Keevin'], artistScopeMode: 'all', active: true }],
    },
    {
      // Equipe DJ Alexia inicia SEM login externo ativo (T01/HO05); ADMIN pode ativar depois sem duplicar.
      id: 'matheus',
      roleKey: 'matheus',
      name: 'Matheus Alves',
      initials: 'MA',
      receiverId: 'ho05-matheus',
      artist: null,
      professional: true,
      links: [{ org: 'team-alexia', roles: [], artists: ['DJ Alexia'], artistScopeMode: 'selected', active: false }],
    },
    {
      id: 'artist-aimi',
      roleKey: 'artist-aimi',
      name: 'DJ Aimi',
      initials: 'DA',
      receiverId: 'ho05-aimi',
      artist: 'DJ Aimi',
      professional: true,
      links: [{ org: 'team-nine', roles: [], artists: ['DJ Aimi'], active: false }],
    },
    {
      id: 'artist-alexia',
      roleKey: 'artist-alexia',
      name: 'DJ Alexia',
      initials: 'DX',
      receiverId: 'ho05-alexia',
      artist: 'DJ Alexia',
      professional: true,
      links: [{ org: 'team-alexia', roles: [], artists: ['DJ Alexia'], active: false }],
    },
    {
      id: 'artist-jhow',
      roleKey: 'artist-jhow',
      name: 'Jhow',
      initials: 'JH',
      receiverId: 'ho05-jhow',
      artist: 'Jhow',
      professional: true,
      links: [{ org: 'team-nine', roles: [], artists: ['Jhow'], active: false }],
    },
    {
      id: 'artist-keevin',
      roleKey: 'artist-keevin',
      name: 'DJ Keevin',
      initials: 'DK',
      receiverId: 'ho05-keevin',
      artist: 'DJ Keevin',
      professional: true,
      links: [{ org: 'team-nine', roles: [], artists: ['DJ Keevin'], active: false }],
    },
  ];
}

export function upgradeHo05State(state) {
  if (!state || typeof state !== 'object' || !Array.isArray(state.deals)) {
    return { state, upgraded: false };
  }
  const needsReceiver = !state.receivers?.['nine-organization'] || !state.receivers?.['org-team-alexia'];
  const needsTeams = !Array.isArray(state.teams) || !state.teams.length;
  const needsPeople = !Array.isArray(state.people) || !state.people.length;
  const missingDefaults = Object.entries(HO05_PROFILE_DEFAULTS).some(([artist, defs]) => {
    const latest = state.artistProfiles?.[artist]?.at(-1);
    if (!latest || latest.finance !== 'internal') return false;
    return Object.keys(defs).some(
      (key) => !Object.hasOwn(latest, key) || latest[key] === undefined,
    );
  });
  const alexiaProfile = state.artistProfiles?.['DJ Alexia']?.at(-1);
  const needsExternalFeeDefault = Boolean(
    alexiaProfile &&
      alexiaProfile.finance === 'external' &&
      (!alexiaProfile.teamId || !Object.hasOwn(alexiaProfile, 'externalFeeMode')),
  );
  const needsSnapshot = state.deals.some((deal) =>
    deal.shows.some((show) => show.confirmedWith && !show.economicTerms?.length && !show.confirmedEconomicSnapshot),
  );
  const needsRetroactiveAudit =
    (state.ho05SchemaVersion ?? 0) < 3 &&
    state.deals.some((deal) =>
      deal.shows.some(
        (show) =>
          show.confirmedEconomicSnapshot &&
          show.confirmedEconomicSnapshot.scope === 'internal' &&
          show.confirmedEconomicSnapshot.profileVersion == null &&
          !show.economicTerms?.length &&
          !show.closures?.length &&
          !show.economicPayments?.length,
      ),
    );
  const resolveExternalEvidenceTeamId = (srcState, show) => {
    const prof = srcState.artistProfiles?.[show.artist]?.at(-1);
    if (prof?.teamId && prof.teamId !== 'team-nine' && prof.finance === 'external') {
      return prof.teamId;
    }
    if (prof?.finance === 'internal') return null;
    const extTeams = (srcState.teams ?? []).filter(
      (t) => t.id !== 'team-nine' && (t.artists ?? []).includes(show.artist),
    );
    return extTeams.length === 1 ? extTeams[0].id : null;
  };
  const isContaminatedExternalNine = (show) => {
    const latestTerm = show.economicTerms?.at(-1);
    const effectiveScope = latestTerm?.scope ?? show.confirmedEconomicSnapshot?.scope ?? show.financeScope;
    if (effectiveScope === 'external' && show.financeTeamId === 'team-nine') return true;
    if (show.confirmedEconomicSnapshot?.scope === 'external' && show.confirmedEconomicSnapshot?.financeTeamId === 'team-nine') {
      return true;
    }
    if ((show.economicTerms ?? []).some((t) => t.scope === 'external' && t.financeTeamId === 'team-nine')) {
      return true;
    }
    return false;
  };
  const needsContaminatedTeamRepair = state.deals.some((deal) => deal.shows.some(isContaminatedExternalNine));
  const needsNineFeeAuthBackfill =
    Array.isArray(state.people) &&
    state.people.some(
      (p) =>
        (p.id === 'admin' || p.id === 'bruno') &&
        (p.links ?? []).some(
          (l) => l.org === 'team-nine' && l.active && l.roles?.includes('admin') && l.canReceiveNineFees === undefined,
        ),
    );
  const needsTeamIds = state.deals.some((deal) =>
    deal.shows.some((show) => {
      if (show.financeTeamId) return false;
      if (show.financeScope === 'internal') return true;
      if (show.financeScope === 'external') return Boolean(resolveExternalEvidenceTeamId(state, show));
      return false;
    }),
  );
  if (
    !needsReceiver &&
    !needsTeams &&
    !needsPeople &&
    !missingDefaults &&
    !needsExternalFeeDefault &&
    !needsSnapshot &&
    !needsRetroactiveAudit &&
    !needsTeamIds &&
    !needsContaminatedTeamRepair &&
    !needsNineFeeAuthBackfill &&
    state.ho05SchemaVersion === HO05_SCHEMA_VERSION
  ) {
    return { state, upgraded: false };
  }
  const next = structuredClone(state);
  next.receivers ??= {};
  if (!next.receivers['nine-organization']) {
    next.receivers['nine-organization'] = {
      id: 'nine-organization',
      name: 'Nine Shows',
      destination: '',
      destinationType: 'pix',
    };
  }
  if (!next.receivers['org-team-alexia']) {
    next.receivers['org-team-alexia'] = {
      id: 'org-team-alexia',
      name: 'Equipe DJ Alexia',
      destination: 'EQUIPE-ALEXIA-ENSAIO',
      destinationType: 'pix',
      teamId: 'team-alexia',
    };
  }
  // PF-R04: auditar snapshots abertos gravados na v2 sem confirmação de versão contemporânea do perfil,
  // evitando taxas retroativas não verificadas em Shows já confirmados sem sobrescrever termos ou fechamentos.
  if ((state.ho05SchemaVersion ?? 0) < 3) {
    for (const deal of next.deals) {
      for (const show of deal.shows) {
        const snap = show.confirmedEconomicSnapshot;
        if (
          !snap ||
          snap.scope !== 'internal' ||
          snap.profileVersion != null ||
          show.economicTerms?.length ||
          show.closures?.length ||
          show.economicPayments?.length
        ) {
          continue;
        }
        const ev = deal.evidence?.find((e) => e.id === show.confirmedWith);
        const sold = snap.sold || (ev?.type === 'signal' ? ev.paidAt : ev?.at?.slice(0, 10)) || null;
        const evAt = ev?.at || (sold ? sold + 'T23:59:59Z' : null);
        const profileVersions = next.artistProfiles?.[show.artist] ?? [];
        const contempProfile =
          profileVersions
            .filter((v) => v?.at && (evAt ? v.at <= evAt : Boolean(sold && v.at.slice(0, 10) <= sold)))
            .sort((a, b) => String(a.at).localeCompare(String(b.at)))
            .at(-1) ?? {};
        const hadContempFee = contempProfile.defaultFee != null && String(contempProfile.defaultFee).trim() !== '';
        const hadContempComm = contempProfile.defaultCommission != null && String(contempProfile.defaultCommission).trim() !== '';
        if (!hadContempFee || !hadContempComm) {
          if (!hadContempFee) snap.fee = { units: null, personId: null, specific: false };
          if (!hadContempComm) snap.commission = { units: null, personId: null, specific: false };
          if (!contempProfile.defaultPayer) snap.payer = null;
          snap.agreed = false;
          snap.legacyGap = true;
          snap.retroactiveAuditCleared = true;
        }
        snap.profileVersion = contempProfile.version ?? 0;
      }
    }
  }
  // PF-I04/I03: antes de completar defaults nos perfis, congelar shows já confirmados
  // com sua evidência contemporânea (sem retroagir taxas novas arbitrariamente).
  const hasReceiver = (id) =>
    Boolean(id && (id === 'nine-organization' || next.receivers?.[id] || HO05_ROLES[id]));
  for (const deal of next.deals) {
    for (const show of deal.shows) {
      if (!show.confirmedWith || show.economicTerms?.length || show.confirmedEconomicSnapshot) continue;
      const scope = show.financeScope || 'unknown';
      const ev = deal.evidence?.find((e) => e.id === show.confirmedWith);
      const sold = (ev?.type === 'signal' ? ev.paidAt : ev?.at?.slice(0, 10)) || null;
      if (scope !== 'internal') {
        const evidenceTeam = scope === 'external' ? (show.financeTeamId || resolveExternalEvidenceTeamId(next, show)) : null;
        show.confirmedEconomicSnapshot = {
          scope,
          financeTeamId: evidenceTeam && evidenceTeam !== 'team-nine' ? evidenceTeam : null,
          sold,
          versionId: null,
          explicitVersion: false,
          agreed: false,
          payer: null,
          holder: null,
          fee: { units: null, personId: null, specific: false },
          commission: { units: null, personId: null, specific: false },
          capturedAt: ev?.at || '2026-01-01T00:00:00Z',
        };
        continue;
      }
      // PF-I08: usar somente versão do perfil vigente na data/hora da confirmação
      // (nunca .at(-1) posterior) e nunca inferir pagador a partir de quem recebeu.
      const evAt = ev?.at || (sold ? sold + 'T23:59:59Z' : null);
      const profileVersions = next.artistProfiles?.[show.artist] ?? [];
      const contempProfile =
        profileVersions
          .filter((v) => v?.at && ((evAt && v.at <= evAt) || (sold && v.at.slice(0, 10) <= sold)))
          .sort((a, b) => String(a.at).localeCompare(String(b.at)))
          .at(-1) ?? {};
      const rules = [...(next.artistRules?.[show.artist] ?? [])]
        .filter((v) => sold && v.effective <= sold)
        .sort((a, b) => a.effective.localeCompare(b.effective));
      const version = rules.at(-1) ?? null;
      const evHolder =
        ev?.receiptOrigin?.book === 'internal' &&
        ev?.receiptOrigin?.holder &&
        hasReceiver(ev.receiptOrigin.holder)
          ? ev.receiptOrigin.holder
          : null;
      const holder =
        contempProfile.defaultHolder && hasReceiver(contempProfile.defaultHolder)
          ? contempProfile.defaultHolder
          : evHolder;
      const payer =
        contempProfile.defaultPayer && hasReceiver(contempProfile.defaultPayer)
          ? contempProfile.defaultPayer
          : null;
      const parsePct = (raw) => {
        if (raw == null || String(raw).trim() === '') return null;
        const n = Number(String(raw).replace(',', '.'));
        return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10000) : null;
      };
      const feeUnits = parsePct(contempProfile.defaultFee);
      const commUnits = parsePct(contempProfile.defaultCommission);
      const owner = deal.owner;
      const mappedComm =
        owner && Object.hasOwn(next.roleBeneficiaries ?? {}, owner)
          ? next.roleBeneficiaries[owner]
          : owner ? HO05_ROLES[owner]?.beneficiaryId : null;
      const feePerson = feeUnits != null ? 'nine-organization' : null;
      const commPerson = commUnits != null && mappedComm && hasReceiver(mappedComm) ? mappedComm : null;
      const agreed = Boolean(
        sold &&
          version &&
          payer &&
          holder &&
          feeUnits != null &&
          commUnits != null &&
          (feeUnits === 0 || feePerson) &&
          (commUnits === 0 || commPerson),
      );
      show.confirmedEconomicSnapshot = {
        scope,
        financeTeamId: 'team-nine',
        sold,
        versionId: version?.id ?? null,
        explicitVersion: false,
        agreed,
        payer,
        holder,
        fee: { units: feeUnits, personId: feePerson, specific: false },
        commission: { units: commUnits, personId: commPerson, specific: false },
        profileVersion: contempProfile.version ?? null,
        legacyGap: !agreed,
        capturedAt: ev?.at || '2026-01-01T00:00:00Z',
      };
    }
  }
  // Hidratar equipes e pessoas padrão sem sobrescrever cadastros ou concessões do operador
  if (!Array.isArray(next.teams) || !next.teams.length) {
    next.teams = ho05DefaultTeams();
  }
  if (!Array.isArray(next.people) || !next.people.length) {
    next.people = ho05DefaultPeople();
  } else {
    for (const p of next.people) {
      if (p.id !== 'admin' && p.id !== 'bruno') continue;
      for (const l of p.links ?? []) {
        if (l.org === 'team-nine' && l.active && l.roles?.includes('admin') && l.canReceiveNineFees === undefined) {
          l.canReceiveNineFees = true;
        }
      }
    }
  }
  next.accessLog ??= [];
  // Completar financeTeamId / productionTeamId ausentes e reparar referência raw contaminada em v4
  // SOMENTE com evidência válida (R04 / R09: nunca fallback externo->Nine e sem presumir equipe!)
  for (const deal of next.deals) {
    for (const show of deal.shows) {
      const latestTerm = show.economicTerms?.at(-1);
      const effectiveScope = latestTerm?.scope ?? show.confirmedEconomicSnapshot?.scope ?? show.financeScope;
      if (show.confirmedEconomicSnapshot?.scope === 'external' && show.confirmedEconomicSnapshot?.financeTeamId === 'team-nine') {
        const evTeam = resolveExternalEvidenceTeamId(next, show);
        show.confirmedEconomicSnapshot.financeTeamId = evTeam && evTeam !== 'team-nine' ? evTeam : null;
      }
      for (const term of show.economicTerms ?? []) {
        if (term.scope === 'external' && term.financeTeamId === 'team-nine') {
          const evTeam = resolveExternalEvidenceTeamId(next, show);
          term.financeTeamId = evTeam && evTeam !== 'team-nine' ? evTeam : null;
        }
      }
      if (!show.financeTeamId) {
        if (effectiveScope === 'internal') show.financeTeamId = 'team-nine';
        else if (effectiveScope === 'external') {
          const evTeam = resolveExternalEvidenceTeamId(next, show);
          if (evTeam && evTeam !== 'team-nine') show.financeTeamId = evTeam;
        }
      } else if (effectiveScope === 'external' && show.financeTeamId === 'team-nine') {
        // R04 / R09: limpar fallback histórico indevido para team-nine em Show de escopo externo
        const evTeam = resolveExternalEvidenceTeamId(next, show);
        show.financeTeamId = evTeam && evTeam !== 'team-nine' ? evTeam : null;
      }
      if (!show.productionTeamId) {
        if (show.productionAssignment === 'external') {
          const evTeam = resolveExternalEvidenceTeamId(next, show);
          show.productionTeamId = evTeam && evTeam !== 'team-nine' ? evTeam : null;
        } else if (show.productionAssignment && show.productionAssignment !== 'unassigned' && show.productionAssignment !== 'none') {
          show.productionTeamId = 'team-nine';
        }
      }
    }
  }
  // Agora completar somente defaults ausentes nos perfis HO05 internos (nunca sobrescreve 0/null/valor explícito)
  for (const [artist, defs] of Object.entries(HO05_PROFILE_DEFAULTS)) {
    const list = next.artistProfiles?.[artist];
    const latest = list?.at(-1);
    if (!latest || latest.finance !== 'internal') continue;
    for (const [key, value] of Object.entries(defs)) {
      if (!Object.hasOwn(latest, key) || latest[key] === undefined) {
        latest[key] = value;
      }
    }
    if (!latest.teamId) latest.teamId = 'team-nine';
  }
  // Completar vínculo de equipe e taxa inicial isenta da DJ Alexia somente se ausentes
  const latestAlexia = next.artistProfiles?.['DJ Alexia']?.at(-1);
  if (latestAlexia && latestAlexia.finance === 'external') {
    if (!latestAlexia.teamId) latestAlexia.teamId = 'team-alexia';
    if (!Object.hasOwn(latestAlexia, 'externalFeeMode')) {
      latestAlexia.externalFeeMode = 'exempt';
      latestAlexia.externalFeeEffective = '2026-01-01';
    }
  }
  next.ho05SchemaVersion = HO05_SCHEMA_VERSION;
  return { state: next, upgraded: true };
}

export const HO05_META = {
  banner: 'Demonstração interna — dados de ensaio',
  bannerDetail: 'Parâmetros nominais autorizados HO05 · clientes, locais, valores de evento e chaves Pix fictícios · armazenamento isolado',
  footerLeft: 'NINE / Demonstração interna HO05',
  footerRight: 'Demonstração interna — dados de ensaio · armazenamento isolado',
  resetLabel: 'Reiniciar demonstração',
  resetTitle: 'Reiniciar a demonstração interna?',
  resetBody: 'Apenas o armazenamento isolado desta demonstração HO05 será restaurado. A edição técnica P03-R1 não é afetada.',
  profileHint: 'Perfis de ensaio HO05 para avaliação interna. Não representa credenciais reais nem autorização definitiva.',
};

export const HO05_ARTISTS = ['DJ Aimi', 'DJ Alexia', 'Jhow', 'DJ Keevin'];

export const HO05_ROLES = {
  admin: { name: 'Guilherme Duarte', label: 'ADMIN Nine', initials: 'GD', admin: true, finance: true, seller: true, beneficiaryId: 'ho05-guilherme' },
  bruno: { name: 'Bruno Cardoso', label: 'ADMIN · Vendas/Fin.', initials: 'BC', admin: true, finance: true, seller: true, beneficiaryId: 'ho05-bruno' },
  samyr: { name: 'Samyr', label: 'Vendedor Nine', initials: 'SM', seller: true, beneficiaryId: 'ho05-samyr' },
  peterson: { name: 'Peterson', label: 'Vendedor Nine', initials: 'PT', seller: true, beneficiaryId: 'ho05-peterson' },
  pizza: { name: 'Pizza', label: 'Produtor DJ Aimi', initials: 'PZ', producer: true, beneficiaryId: 'ho05-pizza' },
  ph: { name: 'PH', label: 'Produtor Jhow', initials: 'PH', producer: true, beneficiaryId: 'ho05-ph' },
  fabio: { name: 'Fabio', label: 'Produtor DJ Keevin', initials: 'FB', producer: true, beneficiaryId: 'ho05-fabio' },
  lourenco: { name: 'Lourenço', label: 'Produtor eventual', initials: 'LR', producer: true, beneficiaryId: 'ho05-lourenco' },
  gertrudes: { name: 'Gertrudes', label: 'Financeiro (fictício)', initials: 'GT', finance: true, beneficiaryId: 'ho05-gertrudes' },
};

const RIDERS = {
  'DJ Aimi': {
    technical: [
      '1 cabo XLR ou RCA; 1 microfone sem fio; 1 retorno de palco; 1 tomada de fácil acesso no palco; 1 mesa para o artista no palco.',
      '2 gerb (15 segundos); 4 papel picado; 1 cilindro CO2 25 kg.',
    ].join('\n'),
    camarim: [
      'Bebidas: 1 whisky Jack Daniels; 6 cervejas Corona; 8 energéticos (Monster ou Red Bull); 8 águas sem gás; 5 Coca-Cola lata; 5 copos; 2 baldes de gelo.',
      'Comidas: 5 hambúrgueres; 2 Trident; 1 caixa de bombom; 1 pizza família.',
    ].join('\n'),
  },
  'DJ Alexia': {
    technical: [
      '1 caixa de sub SB850 (ou similar, 2 falantes de 18 frontal), atrás da mesa do DJ.',
      '1 microfone Shure SLXD2, AD2/KSM (sem fio).',
      '2 monitores SM-400 (ou similar, todos iguais), atrás da mesa do DJ.',
      '4 monitores SM-400 (ou similar, todos iguais).',
      '1 central de AC estabilizada 110/220 V 60 Hz, sistema todo aterrado.',
      '1 praticável 2x1 pantográfico ou rosco, 1 metro de altura.',
      '6 cabos XLR.',
    ].join('\n'),
    camarim: [
      'Camarim do artista: amendoim com sal sem pele torrado ou castanha de caju; porção de frango ou carne em isca (não à milanesa); 4 lanches pão, carne, queijo; 2 garrafas de whisky (Jack Daniels ou Old Parr) ou gin (Tanqueray ou Bombay Sapphire); 15 energéticos Red Bull sem açúcar (indispensável); tábua de queijos (parmesão, provolone, gouda, canastra, grana padano, pecorino e minas curado).',
      'Camarim da equipe: 2 pizzas (calabresa ou mussarela); 5 Coca-Cola Zero ou Sprite Zero; 12 águas sem gás geladas.',
    ].join('\n'),
  },
  Jhow: {
    technical: '1 Direct Box; 2 cabos RCA; par de microfones sem fio (de preferência Sennheiser ou Shure).',
    camarim: [
      'Bebidas: 16 garrafinhas de água (600 ml cada); 2 refrigerantes de 1,5 L (Coca-Cola); 12 cervejas long neck (Stella Artois, Heineken ou Spaten); 12 energéticos (Red Bull); 1 garrafa de whisky (Jack Daniels ou Black Label).',
      'Comidas: 2 pizzas grandes (1 quatro queijos e 1 calabresa) ou 3 pães de metro de sabores variados; salgados diversos (mini kibes, coxinhas, bolinhas de queijo, mini pastéis).',
    ].join('\n'),
  },
  'DJ Keevin': {
    technical: '2 entradas XLR direto na mesa; 2 microfones sem fio; retorno de som; 3 tomadas 110 V próximas.',
    camarim: [
      'Bebidas: 1 whisky Jack Daniels ou Black Label (1 L); 10 Red Bull tradicional; 6 refrigerantes lata (Coca ou guaraná); 8 garrafas de água (4 geladas e 4 naturais); 3 Gatorades; 6 gelos de coco.',
      'Comidas: 1 pizza (mussarela ou frango com catupiry); salgados mistos (50 unidades); 2 caixas de Bis; 2 pacotes de Doritos médio. (Trecho parcial conforme HO05.)',
    ].join('\n'),
  },
};

export function ho05Seed() {
  const receivers = Object.fromEntries(
    [
      ['ho05-nine-music', 'Nine Music', 'NINE-MUSIC-ENSAIO'],
      ['ho05-aimi', 'DJ Aimi', 'AIMI-ENSAIO'],
      ['ho05-alexia', 'DJ Alexia', 'ALEXIA-ENSAIO'],
      ['ho05-jhow', 'Jhow', 'JHOW-ENSAIO'],
      ['ho05-keevin', 'DJ Keevin', 'KEEVIN-ENSAIO'],
      ['ho05-gp-zl', 'GP da ZL', 'GPZL-ENSAIO'],
      ['ho05-guilherme', 'Guilherme Duarte', ''],
      ['ho05-bruno', 'Bruno Cardoso', 'BRUNO-ENSAIO'],
      ['ho05-samyr', 'Samyr', 'SAMYR-ENSAIO'],
      ['ho05-peterson', 'Peterson', 'PETERSON-ENSAIO'],
      ['ho05-pizza', 'Pizza', 'PIZZA-ENSAIO'],
      ['ho05-ph', 'PH', 'PH-ENSAIO'],
      ['ho05-fabio', 'Fabio', 'FABIO-ENSAIO'],
      ['ho05-lourenco', 'Lourenço', 'LOURENCO-ENSAIO'],
      ['ho05-gertrudes', 'Gertrudes', ''],
      ['ho05-matheus', 'Matheus Alves', ''],
      ['ho05-forn-luz', 'Luz & Palco Ensaio', 'LUZPALCO-ENSAIO'],
      ['ho05-forn-van', 'Translado Ensaio Norte', 'TRANSLADO-ENSAIO'],
      ['ho05-operadora', 'Operadora do Show · ensaio', 'OPERADORA-ENSAIO'],
      ['org-team-alexia', 'Equipe DJ Alexia', 'EQUIPE-ALEXIA-ENSAIO'],
    ].map(([id, name, destination]) => [
      id,
      destination ? { id, name, destination, destinationType: 'pix', ...(id === 'org-team-alexia' ? { teamId: 'team-alexia' } : {}) } : { id, name },
    ]),
  );

  const clients = [
    {
      id: 'ho05-cli-sul',
      owner: 'samyr',
      name: 'Produtora Ensaio Sul',
      contact: 'contato@ensaio-sul.example.test',
      telephone: '(11) 90001-0001',
      email: 'contato@ensaio-sul.example.test',
      document: { documentType: 'CNPJ', documentNumber: '00.000.000/0001-01', documentCountry: 'Brasil' },
      postalAddress: { street: 'Rua Ensaio Central', number: '100', city: 'São Paulo', region: 'SP', country: 'Brasil' },
    },
    {
      id: 'ho05-cli-estacao',
      owner: 'samyr',
      name: 'Casa Estação Fictícia',
      contact: 'agenda@estacao-ficticia.example.test',
      telephone: '(11) 90002-0002',
      email: 'agenda@estacao-ficticia.example.test',
      document: { documentType: 'CNPJ', documentNumber: '00.000.000/0002-02', documentCountry: 'Brasil' },
      postalAddress: { street: 'Av. Exemplo Norte', number: '250', city: 'São Paulo', region: 'SP', country: 'Brasil' },
    },
    {
      id: 'ho05-cli-barra',
      owner: 'peterson',
      name: 'Eventos Barra Fictícia',
      contact: 'producao@barra-ficticia.example.test',
      telephone: '(21) 90003-0003',
      email: 'producao@barra-ficticia.example.test',
      document: { documentType: 'CNPJ', documentNumber: '00.000.000/0003-03', documentCountry: 'Brasil' },
      postalAddress: { street: 'Av. Litoral Ensaio', number: '400', city: 'Rio de Janeiro', region: 'RJ', country: 'Brasil' },
    },
    {
      id: 'ho05-cli-lapa',
      owner: 'bruno',
      name: 'Clube Lapa Ensaio',
      contact: 'financeiro@lapa-ensaio.example.test',
      telephone: '(11) 90004-0004',
      email: 'financeiro@lapa-ensaio.example.test',
      document: { documentType: 'CNPJ', documentNumber: '00.000.000/0004-04', documentCountry: 'Brasil' },
      postalAddress: { street: 'Rua Arco Fictício', number: '88', city: 'Campinas', region: 'SP', country: 'Brasil' },
    },
  ];

  const venues = [
    { id: 'ho05-ven-galpao', name: 'Galpão Horizonte (Ensaio)', city: 'São Paulo', region: 'SP', country: 'Brasil', address: 'Rua Ensaio Central, 100 · São Paulo/SP' },
    { id: 'ho05-ven-estacao', name: 'Arena Estação (Ensaio)', city: 'São Paulo', region: 'SP', country: 'Brasil', address: 'Av. Exemplo Norte, 250 · São Paulo/SP' },
    { id: 'ho05-ven-barra', name: 'Espaço Barra Sul (Ensaio)', city: 'Rio de Janeiro', region: 'RJ', country: 'Brasil', address: 'Av. Litoral Ensaio, 400 · Rio de Janeiro/RJ' },
    { id: 'ho05-ven-lapa', name: 'Clube Lapa (Ensaio)', city: 'Campinas', region: 'SP', country: 'Brasil', address: 'Rua Arco Fictício, 88 · Campinas/SP' },
    { id: 'ho05-ven-costa', name: 'Parque Costa (Ensaio)', city: 'Santos', region: 'SP', country: 'Brasil', address: 'Av. Marítima Ensaio, 500 · Santos/SP' },
  ];

  const showAimiNoite = {
    ...blankShow(),
    id: 'ho05-aimi-noite',
    title: 'Baile Horizonte (Ensaio)',
    artist: 'DJ Aimi',
    date: '2026-12-05',
    time: '23:30',
    duration: 60,
    venueId: 'ho05-ven-galpao',
    city: 'São Paulo',
    price: 400000,
    composition: { mode: 'breakdown', fee: 300000, logistics: 100000 },
    phase: 'active',
    confirmedWith: 'ho05-sig-aimi',
    productionAssignment: 'pizza',
    productionTeamId: 'team-nine',
    financeScope: 'internal',
    financeTeamId: 'team-nine',
    rider: RIDERS['DJ Aimi'].technical,
    camarimRider: RIDERS['DJ Aimi'].camarim,
    camarimRiderOriginal: RIDERS['DJ Aimi'].camarim,
    history: [{ at: '2026-11-28T14:00:00Z', by: 'samyr', label: 'Show confirmado por sinal', detail: 'Dados fictícios de ensaio HO05.' }],
  };

  const showAimiPrior = {
    ...blankShow(),
    id: 'ho05-aimi-anterior',
    title: 'Sessão Paulista (Ensaio)',
    artist: 'DJ Aimi',
    date: '2026-11-20',
    time: '22:00',
    duration: 60,
    venueId: 'ho05-ven-galpao',
    city: 'São Paulo',
    price: 350000,
    composition: { mode: 'breakdown', fee: 250000, logistics: 100000 },
    phase: 'active',
    confirmedWith: 'ho05-ctr-aimi-prior',
    productionAssignment: 'pizza',
    productionTeamId: 'team-nine',
    financeScope: 'internal',
    financeTeamId: 'team-nine',
    rider: RIDERS['DJ Aimi'].technical,
    camarimRider: RIDERS['DJ Aimi'].camarim,
    camarimRiderOriginal: RIDERS['DJ Aimi'].camarim,
    history: [{ at: '2026-11-10T10:00:00Z', by: 'samyr', label: 'Show confirmado por contrato', detail: 'Ensaio anterior para reaproveitamento de equipe.' }],
  };

  const showPacoteAimi = {
    ...blankShow(),
    id: 'ho05-pacote-aimi',
    title: 'Noite Estação · Pacote (Ensaio)',
    artist: 'DJ Aimi',
    date: '2026-12-18',
    time: '02:00',
    overnight: true,
    duration: 60,
    venueId: 'ho05-ven-estacao',
    city: 'São Paulo',
    price: null,
    composition: { mode: 'global', fee: null, logistics: null },
    phase: 'active',
    confirmedWith: 'ho05-ctr-pacote',
    productionAssignment: 'pizza',
    productionTeamId: 'team-nine',
    financeScope: 'internal',
    financeTeamId: 'team-nine',
    rider: RIDERS['DJ Aimi'].technical,
    camarimRider: RIDERS['DJ Aimi'].camarim,
    camarimRiderOriginal: RIDERS['DJ Aimi'].camarim,
    history: [{ at: '2026-12-01T15:00:00Z', by: 'samyr', label: 'Pacote confirmado por contrato', detail: 'Valor global R$ 13.000,00 sem rateio presumido (HO05).' }],
  };

  const showPacoteJhow = {
    ...blankShow(),
    id: 'ho05-pacote-jhow',
    title: 'Noite Estação · Pacote (Ensaio)',
    artist: 'Jhow',
    date: '2026-12-18',
    time: '03:00',
    overnight: true,
    duration: 60,
    venueId: 'ho05-ven-estacao',
    city: 'São Paulo',
    price: null,
    composition: { mode: 'global', fee: null, logistics: null },
    phase: 'active',
    confirmedWith: 'ho05-ctr-pacote',
    productionAssignment: 'ph',
    productionTeamId: 'team-nine',
    financeScope: 'internal',
    financeTeamId: 'team-nine',
    rider: RIDERS.Jhow.technical,
    camarimRider: RIDERS.Jhow.camarim,
    camarimRiderOriginal: RIDERS.Jhow.camarim,
    history: [{ at: '2026-12-01T15:00:00Z', by: 'samyr', label: 'Pacote confirmado por contrato', detail: 'Valor global R$ 13.000,00 sem rateio presumido (HO05).' }],
  };

  const showJhow = {
    ...blankShow(),
    id: 'ho05-jhow-show',
    title: 'Virada da Barra (Ensaio)',
    artist: 'Jhow',
    date: '2026-12-12',
    time: '22:30',
    duration: 60,
    venueId: 'ho05-ven-barra',
    city: 'Rio de Janeiro',
    price: 200000,
    composition: { mode: 'breakdown', fee: 150000, logistics: 50000 },
    phase: 'active',
    confirmedWith: 'ho05-ctr-jhow',
    productionAssignment: 'ph',
    productionTeamId: 'team-nine',
    financeScope: 'internal',
    financeTeamId: 'team-nine',
    rider: RIDERS.Jhow.technical,
    camarimRider: RIDERS.Jhow.camarim,
    camarimRiderOriginal: RIDERS.Jhow.camarim,
    history: [{ at: '2026-11-29T11:00:00Z', by: 'peterson', label: 'Show confirmado por contrato', detail: 'Ensaio HO05.' }],
  };

  const showKeevin = {
    ...blankShow(),
    id: 'ho05-keevin-centavos',
    title: 'Noite da Lapa (Ensaio)',
    artist: 'DJ Keevin',
    date: '2026-12-10',
    time: '21:00',
    duration: 60,
    venueId: 'ho05-ven-lapa',
    city: 'Campinas',
    price: 100001,
    composition: { mode: 'breakdown', fee: 100001, logistics: 0 },
    phase: 'active',
    confirmedWith: 'ho05-sig-keevin',
    productionAssignment: 'fabio',
    productionTeamId: 'team-nine',
    financeScope: 'internal',
    financeTeamId: 'team-nine',
    rider: RIDERS['DJ Keevin'].technical,
    camarimRider: RIDERS['DJ Keevin'].camarim,
    camarimRiderOriginal: RIDERS['DJ Keevin'].camarim,
    history: [{ at: '2026-11-30T16:00:00Z', by: 'bruno', label: 'Show confirmado por sinal', detail: 'Ensaio centavos 50/50 (HO05).' }],
  };

  const showAlexia = {
    ...blankShow(),
    id: 'ho05-alexia-externa',
    title: 'Festival Costa Fictícia (Ensaio)',
    artist: 'DJ Alexia',
    date: '2026-12-15',
    time: '01:00',
    overnight: true,
    duration: 60,
    venueId: 'ho05-ven-costa',
    city: 'Santos',
    price: 850000,
    composition: { mode: 'breakdown', fee: 850000, logistics: 0 },
    phase: 'active',
    confirmedWith: 'ho05-ctr-alexia',
    productionAssignment: 'external',
    productionTeamId: 'team-alexia',
    financeScope: 'external',
    financeTeamId: 'team-alexia',
    rider: RIDERS['DJ Alexia'].technical,
    camarimRider: RIDERS['DJ Alexia'].camarim,
    camarimRiderOriginal: RIDERS['DJ Alexia'].camarim,
    history: [{ at: '2026-12-01T09:00:00Z', by: 'samyr', label: 'Show externo confirmado', detail: 'Equipe DJ Alexia inicialmente sem usuários externos ativos (Matheus Alves vinculado sem login).' }],
  };

  const showAimiNeg = {
    ...blankShow(),
    id: 'ho05-aimi-negociacao',
    title: 'Showcase Centro (Ensaio)',
    artist: 'DJ Aimi',
    date: '2026-12-22',
    time: '20:00',
    duration: 60,
    venueId: 'ho05-ven-galpao',
    city: 'São Paulo',
    price: 220000,
    composition: { mode: 'breakdown', fee: 220000, logistics: 0 },
    phase: 'active',
    confirmedWith: null,
    productionAssignment: 'pizza',
    productionTeamId: 'team-nine',
    financeScope: 'internal',
    financeTeamId: 'team-nine',
    rider: RIDERS['DJ Aimi'].technical,
    camarimRider: RIDERS['DJ Aimi'].camarim,
    camarimRiderOriginal: RIDERS['DJ Aimi'].camarim,
    history: [{ at: '2026-12-02T10:00:00Z', by: 'samyr', label: 'Negociação iniciada', detail: 'Cachê de R$ 2.200,00 abaixo do mínimo recomendado (R$ 2.500,00).' }],
  };

  const state = {
    demoId: 'ho05',
    excludeDemoPeople: true,
    teams: ho05DefaultTeams(),
    people: ho05DefaultPeople(),
    accessLog: [],
    roleBeneficiaries: Object.fromEntries(
      Object.entries(HO05_ROLES).map(([id, profile]) => [id, profile.beneficiaryId]),
    ),
    clients,
    venues,
    receivers,
    productionPeople: {
      'nine-organization': { destination: 'NINE-SHOWS-ENSAIO', destinationType: 'pix' },
    },
    unavailability: [
      { id: 'ho05-unav-aimi', artist: 'DJ Aimi', date: '2026-12-24', note: 'Bloqueio fictício de agenda (ensaio).' },
    ],
    deals: [
      {
        id: 'ho05-deal-aimi-noite',
        shows: [showAimiNoite],
        owner: 'samyr',
        clientId: 'ho05-cli-sul',
        terms: 'Sinal de 30% na confirmação e saldo até 48h antes. Dados fictícios de ensaio HO05.',
        installments: [
          { id: 'ho05-inst-aimi-1', amount: 120000, percent: 300000, date: '2026-11-28' },
          { id: 'ho05-inst-aimi-2', amount: 280000, percent: 700000, date: '2026-12-03' },
        ],
        evidence: [
          {
            id: 'ho05-sig-aimi',
            type: 'signal',
            scope: ['ho05-aimi-noite'],
            amount: 120000,
            paidAt: '2026-11-28',
            by: 'samyr',
            at: '2026-11-28T14:00:00Z',
            installmentId: 'ho05-inst-aimi-1',
            receiptOrigin: { book: 'internal', holder: 'nine-organization', originShow: 'ho05-aimi-noite', reference: 'Sinal fictício Baile Horizonte (conta Nine Shows)' },
          },
        ],
        history: [],
      },
      {
        id: 'ho05-deal-aimi-prior',
        shows: [showAimiPrior],
        owner: 'samyr',
        clientId: 'ho05-cli-sul',
        terms: 'Apresentação anterior para teste de reaproveitamento de equipe.',
        installments: [{ id: 'ho05-inst-prior', amount: 350000, percent: 1000000, date: '2026-11-18' }],
        evidence: [
          { id: 'ho05-ctr-aimi-prior', type: 'contract', scope: ['ho05-aimi-anterior'], by: 'samyr', at: '2026-11-10T10:00:00Z', file: 'contrato-ensaio-ho05.txt' },
        ],
        history: [],
      },
      {
        id: 'ho05-deal-pacote',
        shows: [showPacoteAimi, showPacoteJhow],
        total: 1300000,
        owner: 'samyr',
        clientId: 'ho05-cli-estacao',
        terms: 'Pacote conjunto Jhow + DJ Aimi em 18/12/2026 (madrugada D+1: 02:00 e 03:00). Valor global R$ 13.000,00 sem rateio presumido (HO05).',
        installments: [
          { id: 'ho05-inst-pacote-1', amount: 500000, percent: null, date: '2026-12-01' },
          { id: 'ho05-inst-pacote-2', amount: 800000, percent: null, date: '2026-12-16' },
        ],
        evidence: [
          { id: 'ho05-ctr-pacote', type: 'contract', scope: ['ho05-pacote-aimi', 'ho05-pacote-jhow'], by: 'samyr', at: '2026-12-01T15:00:00Z', file: 'contrato-pacote-ensaio.txt' },
          {
            id: 'ho05-sig-pacote',
            type: 'signal',
            scope: ['ho05-pacote-aimi', 'ho05-pacote-jhow'],
            amount: 500000,
            paidAt: '2026-12-01',
            by: 'samyr',
            at: '2026-12-01T15:10:00Z',
            installmentId: 'ho05-inst-pacote-1',
            receiptOrigin: { book: 'internal', holder: 'nine-organization', originShow: 'ho05-pacote-aimi', reference: 'Sinal conjunto pacote fictício (conta Nine Shows)' },
          },
        ],
        history: [],
      },
      {
        id: 'ho05-deal-jhow',
        shows: [showJhow],
        owner: 'peterson',
        clientId: 'ho05-cli-barra',
        terms: 'Contrato padrão Nine de ensaio.',
        installments: [{ id: 'ho05-inst-jhow', amount: 200000, percent: 1000000, date: '2026-12-10' }],
        evidence: [
          { id: 'ho05-ctr-jhow', type: 'contract', scope: ['ho05-jhow-show'], by: 'peterson', at: '2026-11-29T11:00:00Z', file: 'contrato-jhow-ensaio.txt' },
        ],
        history: [],
      },
      {
        id: 'ho05-deal-keevin',
        shows: [showKeevin],
        owner: 'bruno',
        clientId: 'ho05-cli-lapa',
        terms: 'Venda própria ADMIN Bruno Cardoso · ensaio de divisão 50/50 com centavos ímpares.',
        installments: [{ id: 'ho05-inst-keevin', amount: 100001, percent: 1000000, date: '2026-12-08' }],
        evidence: [
          {
            id: 'ho05-sig-keevin',
            type: 'signal',
            scope: ['ho05-keevin-centavos'],
            amount: 100001,
            paidAt: '2026-11-30',
            by: 'bruno',
            at: '2026-11-30T16:00:00Z',
            installmentId: 'ho05-inst-keevin',
            receiptOrigin: { book: 'internal', holder: 'nine-organization', originShow: 'ho05-keevin-centavos', reference: 'Quitação fictícia Lapa (conta Nine Shows)' },
          },
        ],
        history: [],
      },
      {
        id: 'ho05-deal-alexia',
        shows: [showAlexia],
        owner: 'samyr',
        clientId: 'ho05-cli-sul',
        terms: 'Operação externa de ensaio (gestor Matheus Alves). Taxa externa e comissão estimada de 5% não presumidas automaticamente (U3-H07/H09).',
        installments: [{ id: 'ho05-inst-alexia', amount: 850000, percent: 1000000, date: '2026-12-14' }],
        evidence: [
          { id: 'ho05-ctr-alexia', type: 'contract', scope: ['ho05-alexia-externa'], by: 'samyr', at: '2026-12-01T09:00:00Z', file: 'contrato-alexia-ensaio.txt' },
        ],
        history: [],
      },
      {
        id: 'ho05-deal-aimi-neg',
        shows: [showAimiNeg],
        owner: 'samyr',
        clientId: 'ho05-cli-sul',
        terms: 'Proposta em aberto abaixo do mínimo recomendado para validação do alerta não bloqueante.',
        installments: [],
        evidence: [],
        history: [],
      },
    ],
    artistProfiles: {
      'DJ Aimi': [{
        minimum: 250000,
        duration: 60,
        teamId: 'team-nine',
        production: 'internal',
        defaultProducer: 'pizza',
        finance: 'internal',
        defaultHolder: 'nine-organization',
        defaultPayer: 'nine-organization',
        defaultFee: '10',
        defaultCommission: '10',
        rider: RIDERS['DJ Aimi'].technical,
        camarimRider: RIDERS['DJ Aimi'].camarim,
        by: 'admin',
        at: '2026-01-01T12:00:00Z',
        version: 1,
      }],
      'DJ Alexia': [{
        minimum: 800000,
        duration: 60,
        teamId: 'team-alexia',
        production: 'external',
        finance: 'external',
        externalFeeMode: 'exempt',
        externalFeeEffective: '2026-01-01',
        rider: RIDERS['DJ Alexia'].technical,
        camarimRider: RIDERS['DJ Alexia'].camarim,
        by: 'admin',
        at: '2026-01-01T12:00:00Z',
        version: 1,
      }],
      Jhow: [{
        minimum: 120000,
        duration: 60,
        teamId: 'team-nine',
        production: 'internal',
        defaultProducer: 'ph',
        finance: 'internal',
        defaultHolder: 'nine-organization',
        defaultPayer: 'nine-organization',
        defaultFee: '10',
        defaultCommission: '10',
        rider: RIDERS.Jhow.technical,
        camarimRider: RIDERS.Jhow.camarim,
        by: 'admin',
        at: '2026-01-01T12:00:00Z',
        version: 1,
      }],
      'DJ Keevin': [{
        minimum: 100000,
        duration: 60,
        teamId: 'team-nine',
        production: 'internal',
        defaultProducer: 'fabio',
        finance: 'internal',
        defaultHolder: 'nine-organization',
        defaultPayer: 'nine-organization',
        defaultFee: '10',
        defaultCommission: '10',
        rider: RIDERS['DJ Keevin'].technical,
        camarimRider: RIDERS['DJ Keevin'].camarim,
        by: 'admin',
        at: '2026-01-01T12:00:00Z',
        version: 1,
      }],
    },
    production: {},
    careers: {},
  };

  // Carreiras HO05 (Nine Music distinta de Nine Shows)
  saveVersion(state, 'DJ Aimi', 'admin', {
    effective: '2026-01-01',
    artistPayee: 'ho05-aimi',
    shares: [
      { personId: 'ho05-aimi', percent: '60' },
      { personId: 'ho05-bruno', percent: '20' },
      { personId: 'ho05-nine-music', percent: '20' },
    ],
  });
  saveVersion(state, 'DJ Alexia', 'admin', {
    effective: '2026-01-01',
    artistPayee: 'ho05-alexia',
    shares: [
      { personId: 'ho05-alexia', percent: '50' },
      { personId: 'ho05-gp-zl', percent: '30' },
      { personId: 'ho05-bruno', percent: '20' },
    ],
  });
  saveVersion(state, 'Jhow', 'admin', {
    effective: '2026-01-01',
    artistPayee: 'ho05-jhow',
    shares: [
      { personId: 'ho05-jhow', percent: '40' },
      { personId: 'ho05-nine-music', percent: '50' },
      { personId: 'ho05-gp-zl', percent: '10' },
    ],
  });
  saveVersion(state, 'DJ Keevin', 'admin', {
    effective: '2026-01-01',
    artistPayee: 'ho05-keevin',
    shares: [
      { personId: 'ho05-keevin', percent: '50' },
      { personId: 'ho05-nine-music', percent: '50' },
    ],
  });

  // Termos econômicos iniciais de ensaio (sem presumir taxa externa para DJ Alexia)
  // Baile Horizonte (DJ Aimi): Nine Shows recebe e paga (Fee próprio acertado no fluxo ordinário PF-C05)
  saveTerms(state, 'ho05-aimi-noite', 'admin', {
    scope: 'internal',
    sold: '2026-11-28',
    payer: 'nine-organization',
    holder: 'nine-organization',
    agreed: true,
    reason: 'Condições iniciais de ensaio HO05 (DJ Aimi · Nine Shows como titular de caixa e pagador).',
    fee: '10',
    feePerson: 'nine-organization',
    commission: '10',
    commissionPerson: 'ho05-samyr',
  });
  // Sessão Paulista (DJ Aimi · anterior): operadora de ensaio distinta da Nine Shows
  saveTerms(state, 'ho05-aimi-anterior', 'admin', {
    scope: 'internal',
    sold: '2026-11-10',
    payer: 'ho05-operadora',
    holder: 'ho05-operadora',
    agreed: true,
    reason: 'Condições de ensaio HO05 (Sessão Paulista · operadora distinta para fechamento completo).',
    fee: '10',
    feePerson: 'nine-organization',
    commission: '10',
    commissionPerson: 'ho05-samyr',
  });
  // Virada da Barra (Jhow): operadora de ensaio distinta da Nine Shows (permite quitação integral inclusive Fee + fechamento)
  saveTerms(state, 'ho05-jhow-show', 'admin', {
    scope: 'internal',
    sold: '2026-11-29',
    payer: 'ho05-operadora',
    holder: 'ho05-operadora',
    agreed: true,
    reason: 'Condições iniciais de ensaio HO05 (Jhow · operadora distinta para fechamento completo).',
    fee: '10',
    feePerson: 'nine-organization',
    commission: '10',
    commissionPerson: 'ho05-peterson',
  });
  // Noite da Lapa (DJ Keevin): Nine Shows recebe e paga com Fee 0% (permite quitação 50/50 centavos + fechamento)
  saveTerms(state, 'ho05-keevin-centavos', 'admin', {
    scope: 'internal',
    sold: '2026-11-30',
    payer: 'nine-organization',
    holder: 'nine-organization',
    agreed: true,
    reason: 'Condições iniciais de ensaio HO05 (DJ Keevin · 50/50 centavos, Fee 0%).',
    fee: '0',
    feePerson: 'nine-organization',
    commission: '0',
    commissionPerson: 'ho05-bruno',
  });

  // Equipe anterior entregue (DJ Aimi) para reaproveitamento
  saveEntry(state, 'ho05-aimi-anterior', 'pizza', 'producao', {
    kind: 'team',
    requestId: 'ho05-prior-pizza',
    personId: 'ho05-pizza',
    description: 'Produção',
    amount: '400',
  });
  saveEntry(state, 'ho05-aimi-anterior', 'pizza', 'producao', {
    kind: 'team',
    requestId: 'ho05-prior-lourenco',
    personId: 'ho05-lourenco',
    description: 'Mídia',
    amount: '350',
  });
  saveEntry(state, 'ho05-aimi-anterior', 'pizza', 'producao', {
    kind: 'team',
    requestId: 'ho05-prior-luz',
    personId: 'ho05-forn-luz',
    description: 'Técnico de som',
    amount: '450',
  });
  deliver(state, 'ho05-aimi-anterior', 'pizza', 'Equipe e custos fechados no ensaio anterior.');

  // Equipe e despesa em andamento (Baile Horizonte · DJ Aimi)
  saveEntry(state, 'ho05-aimi-noite', 'pizza', 'producao', {
    kind: 'team',
    requestId: 'ho05-noite-pizza',
    personId: 'ho05-pizza',
    description: 'Produção',
    amount: '400',
  });
  saveEntry(state, 'ho05-aimi-noite', 'pizza', 'producao', {
    kind: 'team',
    requestId: 'ho05-noite-lourenco',
    personId: 'ho05-lourenco',
    description: 'Mídia',
    amount: '350',
  });
  saveEntry(state, 'ho05-aimi-noite', 'pizza', 'producao', {
    kind: 'expense',
    requestId: 'ho05-noite-van',
    description: 'Translado equipe (ensaio)',
    amount: '280',
    receiverIdQuery: 'Translado Ensaio Norte',
    costDestination: 'TRANSLADO-ENSAIO',
    costDestinationType: 'pix',
  });

  state.ho05SchemaVersion = HO05_SCHEMA_VERSION;
  return state;
}
