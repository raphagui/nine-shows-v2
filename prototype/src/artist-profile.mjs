import { ARTISTS, canRead, cents, findShow, percentUnits, uid } from './domain.mjs';
import { assignProduction, financeAccess, peopleCatalog, supervisors } from './production.mjs';
import { closed, requireValue, saveParty, saveVersion, stamp } from './economics.mjs';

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
  requireValue(
    ARTISTS.includes(artist) && (section === 'responsibility' ? supervisors(role) : financeAccess(role)),
    'Perfil fora do seu escopo.',
  );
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
      fields = { rider: input.rider.trim(), riderFile: input.file || prior.riderFile };
      break;
    case 'responsibility': {
      requireValue(
        allowedScope(input.production) && allowedScope(input.finance),
        'Responsabilidades inválidas.',
      );
      fields = { production: input.production, finance: input.finance };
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
  requireValue(financeAccess(role), 'Carreira fora do seu escopo.');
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

export function changeScopes(state, id, role, input) {
  const show = findShow(state, id)?.show;
  requireValue(
    show && supervisors(role) && allowedScope(input.finance),
    'Responsabilidade fora do seu escopo.',
  );
  assignProduction(state, id, role, input.assignment);
  const prior = show.economicTerms?.at(-1);
  const snap = show.confirmedEconomicSnapshot;
  const effectiveScope = prior?.scope ?? snap?.scope ?? show.financeScope ?? 'unknown';
  if (input.finance === effectiveScope) return;
  requireValue(
    !closed(show),
    'Abra uma revisão financeira antes de alterar a responsabilidade de um Show fechado.',
  );
  show.financeScope = input.finance;
  if (prior) {
    show.economicTerms.push({
      ...prior,
      id: uid(),
      scope: input.finance,
      agreed: false,
      reason: 'Responsabilidade financeira alterada',
      ...stamp(role),
    });
  } else if (snap) {
    // PF-I10: alinhar mudança autorizada de responsabilidade sem deixar snapshot congelado obsoleto
    // nem transferir fatos financeiros automaticamente.
    const internalTarget = input.finance === 'internal';
    (show.economicTerms ??= []).push({
      id: uid(),
      artist: show.artist,
      scope: input.finance,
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
  show.history.push({
    ...stamp(role),
    label: 'Responsabilidade financeira alterada',
    detail: scopes[input.finance],
  });
}

export function adaptRider(state, id, role, note, file) {
  const { show, deal } = findShow(state, id) ?? {};
  requireValue(
    show && canRead(role, deal) && ['admin', deal.owner].includes(role),
    'Rider fora do seu escopo.',
  );
  requireValue(note.trim() || file, 'Informe a adaptação para o Show.');
  (show.riderChanges ??= []).push({ note: note.trim(), file, ...stamp(role) });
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
