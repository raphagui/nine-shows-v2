import { applyCommercialChange } from './commercial-impact.mjs';
import { ARTISTS, canRead, cents, findShow, isDate, percentUnits, uid } from './domain.mjs';
import { assignProduction, financeAccess, peopleCatalog, supervisors } from './production.mjs';
import { requireValue, saveParty, saveVersion, stamp } from './economics.mjs';
import {
  NINE_TEAM_ID,
  artistTeamId,
  canOpenArtistProfile,
  canOpenShowProduction,
  resolveActor,
  teamById,
} from './teams.mjs';

export const profileOf = (s, artist) => s.artistProfiles?.[artist]?.at(-1) ?? {};
export function minimumComparison(state, show) {
  const minimum = Object.hasOwn(show, 'minimumAgreedReference')
    ? show.minimumAgreedReference
    : profileOf(state, show.artist).minimum;
  const base = show.composition?.fee;
  return { minimum, base, below: minimum != null && base != null && base < minimum };
}
export const scopes = { unknown: 'A definir', internal: 'Nine', external: 'Externa', none: 'Não aplicável' };
const allowedScope = (v) => Object.hasOwn(scopes, v);

export function saveProfile(state, artist, role, section, input) {
  const ctx = resolveActor(state, role);
  const authorized =
    ARTISTS.includes(artist) &&
    (section === 'external-fee'
      ? ctx.isNineAdmin
      : section === 'responsibility'
        ? supervisors(role, state)
        : canOpenArtistProfile(state, role, artist) && (ctx.isNineAdmin || financeAccess(role, state) || ctx.isManager));
  requireValue(authorized, 'Perfil fora do seu escopo.');
  const prior = profileOf(state, artist);
  let fields;
  switch (section) {
    case 'identity':
      requireValue(input.name?.trim(), 'Informe o nome artístico.');
      fields = { name: input.name.trim(), photo: input.file || prior.photo };
      break;
    case 'minimum':
      fields = { minimum: cents(input.minimum) };
      break;
    case 'rider':
      fields = {
        rider: String(input.rider ?? '').trim(),
        riderFile: input.removeFile ? null : (input.file || prior.riderFile || null),
      };
      break;
    case 'camarim-rider':
      fields = {
        camarimRider: String(input.camarimRider ?? input.rider ?? '').trim(),
        camarimRiderFile: input.removeFile ? null : (input.file || prior.camarimRiderFile || null),
      };
      break;
    case 'external-fee': {
      const mode = String(input.mode ?? 'exempt');
      requireValue(['exempt', 'fixed', 'percent'].includes(mode), 'Modalidade de taxa externa inválida.');
      const effective = String(input.effective ?? '').trim() || new Date().toISOString().slice(0, 10);
      requireValue(isDate(effective), 'Informe uma vigência válida (AAAA-MM-DD).');
      if (mode === 'exempt') {
        fields = {
          externalFeeMode: 'exempt',
          externalFeeAmount: null,
          externalFeePercent: null,
          externalFeeEffective: effective,
        };
      } else if (mode === 'fixed') {
        const amount = cents(input.amount);
        requireValue(amount != null && amount > 0, 'Informe um valor fixo positivo para a taxa.');
        fields = {
          externalFeeMode: 'fixed',
          externalFeeAmount: amount,
          externalFeePercent: null,
          externalFeeEffective: effective,
        };
      } else {
        const u = percentUnits(input.percent);
        requireValue(u != null && u > 0 && u <= 1000000, 'Informe um percentual válido acima de 0% até 100%.');
        fields = {
          externalFeeMode: 'percent',
          externalFeeAmount: null,
          externalFeePercent: String(input.percent).trim(),
          externalFeeEffective: effective,
        };
      }
      break;
    }
    case 'responsibility': {
      requireValue(
        allowedScope(input.production) && allowedScope(input.finance),
        'Responsabilidades inválidas.',
      );
      fields = { production: input.production, finance: input.finance };
      if (Object.hasOwn(input, 'teamId')) {
        if (input.teamId) {
          requireValue(teamById(state, input.teamId), 'Equipe responsável inválida.');
          const rosterTeam = (state.teams ?? []).find((t) => (t.artists ?? []).includes(artist));
          const isTransferBypass =
            (rosterTeam && input.teamId !== rosterTeam.id) ||
            (!rosterTeam && prior.teamId && input.teamId !== prior.teamId);
          requireValue(
            !isTransferBypass,
            'Para alterar a equipe vinculada do artista preservando o histórico, use a ação "Transferir gestão" com motivo auditável.',
          );
          fields.teamId = input.teamId;
        } else {
          fields.teamId = null;
        }
      }
      if (Object.hasOwn(input, 'defaultProducer')) {
        fields.defaultProducer = input.defaultProducer || null;
      }
      const parseDefaultPct = (raw, label) => {
        const s = String(raw ?? '').trim();
        if (!s) return null;
        const u = percentUnits(s);
        requireValue(u != null && u >= 0 && u <= 1000000, label + ' inválido (informe de 0 a 100%).');
        return s;
      };
      if (Object.hasOwn(input, 'defaultFee')) {
        fields.defaultFee = parseDefaultPct(input.defaultFee, 'Fee padrão');
      }
      if (Object.hasOwn(input, 'defaultCommission')) {
        fields.defaultCommission = parseDefaultPct(input.defaultCommission, 'Comissão padrão');
      }
      if (Object.hasOwn(input, 'defaultHolder')) {
        fields.defaultHolder = input.defaultHolder || null;
      }
      if (Object.hasOwn(input, 'defaultPayer')) {
        fields.defaultPayer = input.defaultPayer || null;
      }
      break;
    }
    default:
      throw new Error('Seção indisponível.');
  }
  state.artistProfiles ??= {};
  (state.artistProfiles[artist] ??= []).push({
    ...prior,
    ...fields,
    version: (prior.version ?? 0) + 1,
    ...stamp(role),
  });
}

export function saveShares(state, artist, role, rows, effective) {
  requireValue(canOpenArtistProfile(state, role, artist) && financeAccess(role, state), 'Carreira fora do seu escopo.');
  let artistPayee = 'none';
  const shares = rows.map((row) => {
    const known = peopleCatalog(state).find(
      (p) => p.name.toLocaleLowerCase('pt-BR') === row.name.trim().toLocaleLowerCase('pt-BR'),
    );
    const id =
      known && (known.destination || '') === row.pix.trim()
        ? known.id
        : saveParty(state, role, {
            personId: known?.id,
            name: row.name,
            destination: row.pix,
            destinationType: 'pix',
          });
    if (row.own) artistPayee = id;
    return { personId: id, percent: row.percent };
  });
  return saveVersion(state, artist, role, { effective, shares, artistPayee });
}

export function changeScopes(state, id, role, input, confirmation) {
  const found = findShow(state, id);
  requireValue(found, 'Responsabilidade fora do seu escopo.');
  return applyCommercialChange(state, found.deal, role, ['responsibility', id, input], confirmation,
    next => changeScopesDraft(next, id, role, input), { requireCommercialScope: false });
}

function changeScopesDraft(state, id, role, input) {
  const show = findShow(state, id)?.show;
  requireValue(
    show && supervisors(role, state) && allowedScope(input.finance),
    'Responsabilidade fora do seu escopo.',
  );
  assignProduction(state, id, role, input.assignment);
  if (input.productionTeamId && teamById(state, input.productionTeamId)) {
    show.productionTeamId = input.productionTeamId;
  } else if (input.assignment === 'external') {
    show.productionTeamId = show.productionTeamId || artistTeamId(state, show.artist);
  } else if (input.assignment && input.assignment !== 'unassigned' && input.assignment !== 'none') {
    show.productionTeamId = NINE_TEAM_ID;
  }
  const prior = show.economicTerms?.at(-1);
  const snap = show.confirmedEconomicSnapshot;
  const effectiveScope = prior?.scope ?? snap?.scope ?? show.financeScope ?? 'unknown';
  const targetFinanceTeamId =
    input.finance === 'internal'
      ? NINE_TEAM_ID
      : input.finance === 'external'
        ? (input.financeTeamId && teamById(state, input.financeTeamId)
            ? input.financeTeamId
            : (show.financeTeamId && show.financeTeamId !== NINE_TEAM_ID ? show.financeTeamId : artistTeamId(state, show.artist)))
        : null;
  if (input.finance === effectiveScope && (!input.financeTeamId || targetFinanceTeamId === show.financeTeamId)) return;
  show.financeScope = input.finance;
  show.financeTeamId = targetFinanceTeamId;
  if (prior) {
    show.economicTerms.push({
      ...prior,
      id: uid(),
      scope: input.finance,
      financeTeamId: targetFinanceTeamId,
      agreed: false,
      reason: 'Responsabilidade financeira alterada',
      ...stamp(role),
    });
  } else if (snap) {
    // PF-I10 / PF-R01: alinhar mudança autorizada de responsabilidade sem deixar snapshot congelado obsoleto
    // nem apagar ou transferir fatos financeiros históricos automaticamente.
    const internalTarget = input.finance === 'internal';
    (show.economicTerms ??= []).push({
      id: uid(),
      artist: show.artist,
      scope: input.finance,
      financeTeamId: targetFinanceTeamId,
      sold: snap.sold ?? null,
      versionId: internalTarget ? snap.versionId ?? null : null,
      explicitVersion: false,
      agreed: false,
      payer: internalTarget ? snap.payer ?? null : null,
      holder: internalTarget ? snap.holder ?? null : null,
      fee: internalTarget
        ? snap.fee ?? { units: null, personId: null, specific: false }
        : { units: null, personId: null, specific: false },
      commission: internalTarget
        ? snap.commission ?? { units: null, personId: null, specific: false }
        : { units: null, personId: null, specific: false },
      reason: 'Responsabilidade financeira alterada',
      ...stamp(role),
    });
  }
  const teamLabel = targetFinanceTeamId && targetFinanceTeamId !== NINE_TEAM_ID ? teamById(state, targetFinanceTeamId)?.name : null;
  show.history.push({
    ...stamp(role),
    label: 'Responsabilidade financeira alterada',
    detail: teamLabel ? `${scopes[input.finance]} (${teamLabel})` : scopes[input.finance],
  });
}

export function adaptRider(state, id, role, note, file, kind = 'technical') {
  const { show, deal } = findShow(state, id) ?? {};
  const ctx = resolveActor(state, role);
  const allowed =
    show &&
    (ctx.isNineAdmin ||
      (canRead(role, deal, state) && (deal.owner === ctx.id || deal.owner === ctx.personId)) ||
      (ctx.isExternalCtx && ctx.isManager && canOpenShowProduction(state, role, show)));
  requireValue(allowed, 'Rider fora do seu escopo.');
  requireValue(note.trim() || file, 'Informe a adaptação para o Show.');
  const target = kind === 'camarim' ? (show.camarimRiderChanges ??= []) : (show.riderChanges ??= []);
  target.push({ kind: kind === 'camarim' ? 'camarim' : 'technical', note: note.trim(), file, ...stamp(role) });
}

export async function readProfileFile(file, photo = false) {
  if (!file?.size) return null;
  const mime = file.type;
  const types = photo
    ? ['image/png', 'image/jpeg']
    : ['application/pdf', 'text/plain', 'image/png', 'image/jpeg'];
  requireValue(
    file.size <= 256 * 1024 && types.includes(mime),
    'Use um arquivo sintético compatível de até 256 KB.',
  );
  const bytes = new Uint8Array(await file.arrayBuffer());
  const signatures = {
    'image/png': [137, 80, 78, 71, 13, 10, 26, 10],
    'image/jpeg': [255, 216, 255],
    'application/pdf': [37, 80, 68, 70, 45],
  };
  requireValue(
    !signatures[mime] || signatures[mime].every((v, i) => bytes[i] === v),
    'O conteúdo não corresponde ao formato do arquivo.',
  );
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Arquivo ilegível.'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, mime, data };
}
