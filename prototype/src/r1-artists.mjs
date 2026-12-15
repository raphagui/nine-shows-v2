import { commercialConfirmation, showCommercialImpact } from './commercial-impact-view.mjs';
import {
  ARTISTS,
  ROLES,
  amountInput,
  findShow,
  formatDate,
  isAdmin,
  money,
  percentText,
  percentUnits,
} from './domain.mjs';
import { actorTeamId, closed, individual, versions, versionAt } from './economics.mjs';
import { financeAccess, person, supervisors, productionModes } from './production.mjs';
import { action, link, pill } from './r1-finance.mjs';
import { TEAM_FEE_MODES, formatTeamFeeRule } from './team-fees.mjs';
import {
  NINE_TEAM_ID,
  artistTeamId,
  canOpenArtistProfile,
  canSeeShow,
  resolveActor,
  showClosuresForTeam,
  teamName,
  teamsOf,
  transferArtistTeam,
} from './teams.mjs';
import {
  adaptRider,
  changeScopes,
  minimumComparison,
  profileOf,
  readProfileFile,
  saveProfile,
  saveShares,
  scopes,
} from './artist-profile.mjs';
import { esc, localToday, rowMenu } from './views.mjs';
import { openOverlay } from './overlays.mjs';
const command = (section, label, target, cls = 'small') =>
  action('r1-profile', label, 'data-section="' + section + '" data-target="' + esc(target) + '"', cls);
const item = (left, right) => '<div class="item"><div>' + left + '</div>' + right + '</div>';
const select = (label, name, entries, v) =>
  '<label>' +
  esc(label) +
  '<select name="' +
  name +
  '">' +
  Object.entries(entries)
    .map(
      ([key, t]) =>
        '<option value="' + esc(key) + '" ' + (key === v ? 'selected' : '') + '>' + esc(t) + '</option>',
    )
    .join('') +
  '</select></label>';
const field = (label, name, value = '', attrs = '') =>
  '<label>' + esc(label) + '<input name="' + name + '" value="' + esc(value) + '" ' + attrs + '></label>';
const fileLink = (f) =>
  f?.data && /^data:(application\/pdf|text\/plain|image\/(png|jpeg));base64,[A-Za-z0-9+/=]+$/.test(f.data)
    ? '<a download="' + esc(f.name) + '" href="' + esc(f.data) + '">' + esc(f.name) + '</a>'
    : '';
const current = (s, a) => versionAt(s, a, localToday()) ?? versions(s, a).at(-1);
function portrait(a, p) {
  const src = p.photo?.data;
  return (
    '<div class="portrait">' +
    (src && /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(src)
      ? '<img alt="Foto de ' + esc(a) + '" src="' + src + '">'
      : esc(
          a
            .split(/\s+/)
            .slice(0, 2)
            .map((n) => n[0])
            .join(''),
        )) +
    '</div>'
  );
}
export function artistIndex(state, role, id) {
  const ctx = state?.people ? resolveActor(state, role) : null;
  const viewTeamId = actorTeamId(state, role);
  const rKey = typeof role === 'object' && role ? (role.role || role.id || '') : String(role ?? '').split('@')[0];
  const finance = financeAccess(role, state),
    own = ctx ? (ctx.isArtist ? ctx.artistName : null) : ROLES[rKey]?.artist;
  const isNineAdmin = ctx ? ctx.isNineAdmin && !ctx.isExternalCtx : isAdmin(role);
  const allowed = ARTISTS.filter((a) =>
    state?.people ? canOpenArtistProfile(state, role, a) : (finance || supervisors(role, state) || own === a),
  );
  const artist = ARTISTS.find((a, i) => String(i) === id && allowed.includes(a));
  if (!artist)
    return (
      '<div class="head"><div><div class="eyebrow">Cadastros e carreira</div><h1>Artistas</h1><p class="subtitle">Informações que acompanham cada negociação e Show.</p></div></div><div class="catalog">' +
      allowed
        .map((a) => {
          const p = profileOf(state, a),
            v = current(state, a);
          const teamLabel = teamName(state, p.teamId || artistTeamId(state, a));
          return (
            '<button class="artist-card panel" data-action="r1-link" data-hash="#artistas/' +
            ARTISTS.indexOf(a) +
            '">' +
            portrait(a, p) +
            '<div><h2>' +
            esc(p.name || a) +
            '</h2><p class="muted">' +
            (p.finance === 'external'
              ? 'Financeiro externo · ' + esc(teamLabel)
              : p.finance === 'internal' && p.production === 'internal'
                ? 'Gestão Nine'
                : 'Responsabilidades por Show') +
            '</p></div><div class="row"><small>' +
            (v ? 'Carreira configurada' : 'Carreira não configurada') +
            '</small><span>Ver perfil ›</span></div></button>'
          );
        })
        .join('') +
      '</div>' +
      (finance && viewTeamId === NINE_TEAM_ID
        ? '<details class="note"><summary>Cadastros e exemplos</summary>' +
          action(
            'p03-dialog',
            'Cadastrar pessoa ou empresa',
            'data-command="party" data-id="" data-item=""',
          ) +
          action('p03-dialog', 'Atualizar destino', 'data-command="destination" data-id="" data-item=""') +
          (!state.deals.some((d) => d.id === 'p03-encontro')
            ? action('p03-dialog', 'Carregar exemplos P03', 'data-command="examples" data-id="" data-item=""')
            : '') +
          '</details>'
        : '')
    );
  const p = profileOf(state, artist),
    v = current(state, artist);
  const canEditProfile = Boolean(finance || ctx?.isManager || isNineAdmin);
  const btn = (key, text, cls) => (canEditProfile ? command(key, text, id, cls) : '');
  const shows = state.deals
    .flatMap((d) => d.shows)
    .filter((s) => s.artist === artist && s.confirmedWith && (!state?.people || canSeeShow(state, role, s)));
  const scope = (v) => scopes[v] || 'A definir';
  const assignedTeamId = p.teamId || artistTeamId(state, artist);
  return (
    link('#artistas', '‹ Artistas', 'back') +
    '<div class="head"><div class="row">' +
    portrait(artist, p) +
    '<div><div class="eyebrow">Perfil do artista</div><h1>' +
    esc(p.name || artist) +
    '</h1><p class="subtitle">Configurações reutilizáveis · ' +
    esc(teamName(state, assignedTeamId)) +
    '</p></div></div>' +
    btn('identity', 'Editar perfil', 'primary') +
    '</div>' +
    (!own
      ? '<div class="artist-grid"><div class="panel pad"><div class="row"><h2>Comercial</h2>' +
        btn('minimum', 'Editar mínimo') +
        '</div>' +
        item('<small>Cachê mínimo</small><h2>' + money(p.minimum) + '</h2>', pill('Aviso, não bloqueio')) +
        item(
          '<h3>Rider técnico padrão</h3><small>' +
            esc(p.rider || 'Não cadastrado') +
            ' ' +
            fileLink(p.riderFile) +
            '</small>',
          btn('rider', p.rider ? 'Editar' : 'Cadastrar'),
        ) +
        item(
          '<h3>Rider de camarim padrão</h3><small>' +
            esc(p.camarimRider || 'Não cadastrado') +
            ' ' +
            fileLink(p.camarimRiderFile) +
            '</small>',
          btn('camarim-rider', p.camarimRider ? 'Editar' : 'Cadastrar'),
        ) +
        '<p class="note">Rider técnico e rider de camarim são independentes e podem ser personalizados ou dispensados por Show sem alterar referências anteriores.</p></div>' +
        '<div class="panel pad"><div class="row"><h2>Responsabilidades</h2>' +
        (supervisors(role, state) ? command('responsibility', 'Editar', id) : '') +
        '</div>' +
        item(
          'Equipe vinculada',
          '<div class="actions">' +
            pill(teamName(state, assignedTeamId), assignedTeamId === NINE_TEAM_ID ? 'ok' : '') +
            (isNineAdmin && teamsOf(state).filter((t) => t.participating !== false).length > 1
              ? command('transfer-team', 'Transferir gestão', id, 'small')
              : '') +
            '</div>',
        ) +
        item('Produção', pill(scope(p.production), p.production === 'internal' ? 'ok' : '')) +
        item('Financeiro', pill(scope(p.finance), p.finance === 'internal' ? 'ok' : '')) +
        (p.finance === 'external'
          ? item(
              '<h3>Taxa Nine Shows (padrão)</h3><small>' +
                esc(formatTeamFeeRule(p)) +
                (p.externalFeeEffective ? ' · vigência ' + formatDate(p.externalFeeEffective) : '') +
                '</small>',
              isNineAdmin ? command('external-fee', 'Configurar taxa', id) : pill(p.externalFeeMode === 'fixed' || p.externalFeeMode === 'percent' ? 'Ativa' : 'Isento'),
            )
          : '') +
        '<p class="note">Configuração para novas vendas. Equipes externas não geram prestações ou fechamentos internos obrigatórios.</p></div></div>'
      : '') +
    (finance
      ? '<div class="panel pad" style="margin-top:16px"><div class="row"><div><h2>Divisão da carreira</h2><small>Beneficiários e participações em novas vendas</small></div>' +
        btn('shares', 'Editar participações') +
        '</div>' +
        (v
          ? '<div class="bar" style="height:13px;margin-top:18px">' +
            v.shares
              .map(
                (s, i) =>
                  '<span style="width:' +
                  s.units / 10000 +
                  '%;background:' +
                  ['#b8d879', '#8c9d91', '#9f94bd', '#c6ac79'][i % 4] +
                  '"></span>',
              )
              .join('') +
            '</div>' +
            v.shares
              .map((s) => {
                const who = person(state, s.personId);
                return item(
                  '<b>' +
                    esc(who.name) +
                    '</b><br><small>' +
                    esc(who.destination || 'Pix não informado') +
                    '</small>',
                  '<b class="total">' + percentText(s.units) + '%</b>',
                );
              })
              .join('')
          : '<p class="empty">Nenhuma divisão configurada.</p>') +
        '</div>'
      : '') +
    '<div class="panel pad" style="margin-top:16px"><h2>Shows e demonstrativos</h2>' +
    shows
      .map((s) => {
        const showDeal = findShow(state, s.id).deal;
        const isPackage = showDeal.shows.length > 1;
        const needsPrice =
          isPackage &&
          showDeal.shows.some((sh) => sh.phase !== 'canceled' && individual(showDeal, sh) == null);
        const roleId = typeof role === 'object' && role ? (role.role || role.id || '') : String(role ?? '').split('@')[0];
        const canPrice = roleId === 'manager' || Boolean(ctx?.isManager) || finance;
        return item(
          '<b>' +
            esc(s.title) +
            '</b><br><small>' +
            esc(formatDate(s.date)) +
            ' · ' +
            (closed(s) ? 'Fechado' : 'Em andamento') +
            '</small>',
          '<div class="actions">' +
            (finance ? link('#financeiro/' + s.id, 'Ficha financeira ›') : '') +
            (needsPrice && canPrice
              ? action(
                  'p03-dialog',
                  'Atribuir preço',
                  'data-command="prices" data-id="' + esc(s.id) + '" data-item=""',
                )
              : '') +
            (own && showDeal.showPrices?.at(-1)?.values?.[s.id] != null
              ? '<small>Preço atribuído ' +
                money(showDeal.showPrices.at(-1).values[s.id]) +
                '</small>'
              : '') +
            (finance || own
              ? showClosuresForTeam(s, own ? undefined : viewTeamId)
                  .map((c) =>
                    action(
                      'p03-pdf',
                      'PDF v' + c.version,
                      'data-id="' + esc(s.id) + '" data-item="' + c.version + '"',
                    ),
                  )
                  .join('')
              : '') +
            (isPackage && !needsPrice && canPrice
              ? rowMenu(s.title, s.id, [['Revisar valores do pacote', 'prices']], 'p03-dialog', '')
              : '') +
            '</div>',
        );
      })
      .join('') +
    '</div>' +
    (!own
      ? '<details class="note"><summary>Histórico de configurações</summary>' +
        [
          ...(state.managementHistory || [])
            .filter((h) => h.artist === artist)
            .map(
              (h) =>
                '<p><strong>Transferência de gestão</strong> · ' +
                esc(
                  (h.fromTeamIds?.length ? h.fromTeamIds.map((tid) => teamName(state, tid)).join(', ') : 'Sem equipe') +
                    ' → ' +
                    teamName(state, h.toTeamId) +
                    ' · ' +
                    h.reason +
                    ' · ' +
                    (h.byName || ROLES[h.by]?.name || h.by) +
                    ' · ' +
                    h.at,
                ) +
                '</p>',
            ),
          ...[...(state.artistProfiles?.[artist] || []), ...(finance ? versions(state, artist) : [])].map(
            (e) =>
              '<p>' +
              esc(
                (e.effective ? 'Carreira vigente em ' + formatDate(e.effective) : 'Perfil v' + e.version) +
                  ' · ' +
                  (ROLES[e.by]?.name || e.by) +
                  ' · ' +
                  e.at,
              ) +
              '</p>',
          ),
        ].join('') +
        '</details>'
      : '')
  );
}

export function minimumNoticeHtml(state, show, role) {
  if (!show) return '';
  const { minimum: min, base, below: warning } = minimumComparison(state, show);
  if (!warning) return '';
  return (
    '<p class="notice r4-minimum-notice">Cachê de ' +
    money(base) +
    ' abaixo do mínimo de referência ' +
    money(min) +
    '. A negociação pode prosseguir. ' +
    (show.minimumSeen?.base === base && show.minimumSeen.minimum === min
      ? 'Ciência ADMIN registrada.'
      : isAdmin(role)
        ? command('ack', 'Registrar ciência', show.id, 'button small secondary')
        : 'Para ciência de ADMIN.') +
    '</p>'
  );
}

export function showSettings(state, show, role, area) {
  if (!show) return '';
  const rider = show.riderOriginal,
    changes = show.riderChanges || [],
    camarim = show.camarimRiderOriginal,
    camarimChanges = show.camarimRiderChanges || [];
  const commercial = area === 'show';
  const hasScope = supervisors(role, state);
  if (!hasScope && !commercial) return '';
  const camarimText =
    show.camarimRiderMode === 'none'
      ? 'Não utilizado neste Show'
      : show.camarimRider || (typeof camarim === 'string' ? camarim : camarim?.name) || 'Não informado';
  const camarimFile = typeof camarim === 'object' ? camarim?.file : null;
  return (
    '<div class="r1-settings">' +
    (hasScope ? command('show-scope', 'Responsabilidades do Show', show.id, 'button small secondary') : '') +
    (commercial
      ? '<details><summary>Rider deste Show</summary><p>' +
        esc(show.riderMode === 'none' ? 'Não utilizado neste Show' : rider?.name || show.rider || 'Sem referência vinculada') +
        ' ' +
        fileLink(rider?.file) +
        '</p>' +
        changes.map((c) => '<p>' + esc(c.note) + ' ' + fileLink(c.file) + '</p>').join('') +
        command('show-rider', 'Adaptar rider', show.id, 'button small secondary') +
        '</details><details><summary>Rider de camarim deste Show</summary><p>' +
        esc(camarimText) +
        ' ' +
        fileLink(camarimFile) +
        '</p>' +
        camarimChanges.map((c) => '<p>' + esc(c.note) + ' ' + fileLink(c.file) + '</p>').join('') +
        command('show-camarim-rider', 'Adaptar rider de camarim', show.id, 'button small secondary') +
        '</details>'
      : '') +
    '</div>'
  );
}

const sections = {
  identity: 'Editar identificação',
  minimum: 'Cachê mínimo',
  rider: 'Rider técnico padrão',
  'camarim-rider': 'Rider de camarim padrão',
  'external-fee': 'Taxa Nine Shows (padrão do artista)',
  responsibility: 'Responsabilidades',
  'transfer-team': 'Transferir gestão do artista',
  shares: 'Editar participações',
  'show-scope': 'Responsabilidades do Show',
  'show-rider': 'Adaptar rider técnico do Show',
  'show-camarim-rider': 'Adaptar rider de camarim do Show',
  ack: 'Ciência do mínimo',
};
export function openProfileDialog(trigger, state, role, saveChange, update) {
  const { target, section } = trigger.dataset,
    artist = ARTISTS[Number(target)],
    p = profileOf(state, artist),
    show = findShow(state, target)?.show;
  const profileFile = (photo = false) =>
    '<label>Arquivo sintético (opcional)<input type="file" name="file" accept="' +
    (photo ? 'image/png,image/jpeg' : 'application/pdf,text/plain,image/png,image/jpeg') +
    '"></label><small>Até 256 KB · ' +
    (photo ? 'PNG ou JPEG' : 'PDF, TXT, PNG ou JPEG') +
    '</small>';
  let body = '';
  switch (section) {
    case 'identity':
      body = field('Nome artístico', 'name', p.name || artist, 'required') + profileFile(true);
      break;
    case 'minimum':
      body =
        field('Cachê mínimo (R$)', 'minimum', amountInput(p.minimum), 'inputmode="decimal"') +
        '<p class="note">Referência para vendas futuras. Não bloqueia a negociação.</p>';
      break;
    case 'rider':
      body =
        '<label>Conteúdo ou referência do rider técnico<textarea name="rider" rows="4">' +
        esc(p.rider || '') +
        '</textarea></label>' +
        profileFile();
      break;
    case 'camarim-rider':
      body =
        '<label>Conteúdo ou referência do rider de camarim<textarea name="camarimRider" rows="4">' +
        esc(p.camarimRider || '') +
        '</textarea></label>' +
        profileFile() +
        '<p class="note">Independente do rider técnico. Atualizar este padrão vale para novos Shows e preserva o histórico anterior.</p>';
      break;
    case 'external-fee':
      body =
        select('Modalidade para novos Shows', 'mode', TEAM_FEE_MODES, p.externalFeeMode || 'exempt') +
        field('Valor fixo por Show (R$, se Fixo)', 'amount', p.externalFeeAmount != null ? amountInput(p.externalFeeAmount) : '', 'inputmode="decimal" placeholder="Ex.: 500,00"') +
        field('Percentual sobre cachê original (%, se Percentual)', 'percent', p.externalFeePercent ?? '', 'inputmode="decimal" placeholder="Ex.: 5"') +
        field('Vigência a partir de', 'effective', p.externalFeeEffective || localToday(), 'type="date" required') +
        '<p class="note">Padrão inicial é Isento (não gera obrigação de R$ 0). Alterações valem somente para novos Shows confirmados a partir da vigência, preservando Shows passados. Nunca incide sobre logística protegida.</p>';
      break;
    case 'responsibility': {
      const currentTeamId = p.teamId || artistTeamId(state, artist);
      body =
        '<input type="hidden" name="teamId" value="' +
        esc(currentTeamId) +
        '">' +
        '<p class="note">Equipe vinculada atual: <strong>' +
        esc(teamName(state, currentTeamId)) +
        '</strong>. Para transferir o artista para outra equipe preservando o histórico, use a ação <strong>Transferir gestão</strong>.</p>' +
        select('Produção', 'production', scopes, p.production) +
        select('Financeiro', 'finance', scopes, p.finance) +
        (financeAccess(role, state)
          ? '<div class="two">' +
            field('Fee padrão para novos Shows (%)', 'defaultFee', p.defaultFee ?? '', 'inputmode="decimal" placeholder="Ex.: 10"') +
            field('Comissão padrão para novos Shows (%)', 'defaultCommission', p.defaultCommission ?? '', 'inputmode="decimal" placeholder="Ex.: 10"') +
            '</div><p class="note">Taxas padrão valem somente para novos Shows confirmados a partir de agora. Shows já confirmados mantêm suas condições originais.</p>'
          : '');
      break;
    }
    case 'transfer-team': {
      const currentTeamId = p.teamId || artistTeamId(state, artist);
      const destinations = teamsOf(state).filter((t) => t.participating !== false && t.id !== currentTeamId);
      if (!destinations.length) {
        body = '<p class="note">Cadastre outra equipe participante antes de transferir a gestão deste artista.</p>';
        break;
      }
      const firstDest = destinations[0];
      const defaultScope = firstDest.id === NINE_TEAM_ID ? 'internal' : 'external';
      const destEntries = Object.fromEntries(destinations.map((t) => [t.id, t.name]));
      body =
        '<div class="p-rate-summary"><small>Artista · equipe atual</small><strong>' +
        esc((p.name || artist) + ' · ' + teamName(state, currentTeamId)) +
        '</strong><small>A transferência versiona o perfil futuro e registra motivo auditável no histórico de gestão.</small></div>' +
        select('Nova equipe de gestão', 'toTeamId', destEntries, firstDest.id) +
        field('Motivo da transferência', 'reason', '', 'required placeholder="Ex.: Mudança contratual de escritório para 2027"') +
        '<div class="two">' +
        select('Produção para novos Shows', 'production', scopes, defaultScope) +
        select('Financeiro para novos Shows', 'finance', scopes, defaultScope) +
        '</div>' +
        '<div class="note" data-transfer-preview>' +
        '<strong>Prévia do efeito:</strong><br>' +
        '• <b>Novos Shows futuros:</b> herdarão a nova equipe e o novo perfil versionado.<br>' +
        '• <b>Histórico preservado:</b> Shows já cadastrados ou confirmados (abertos, em trânsito, futuros já contratados ou fechados), contratos, recebimentos, pagamentos, repasses, Taxa Nine, autorias e PDFs permanecem na equipe histórica sem reatribuição.' +
        '</div>';
      break;
    }
    case 'show-scope': {
      const extTeams = Object.fromEntries(
        teamsOf(state)
          .filter((t) => t.participating !== false)
          .map((t) => [t.id, t.name]),
      );
      body =
        select(
          'Produção',
          'assignment',
          { ...productionModes, ...Object.fromEntries(Object.entries(ROLES).filter(([, entry]) => entry.producer).map(([k, entry]) => [k, entry.name])) },
          show.productionAssignment,
        ) +
        select('Financeiro', 'finance', scopes, show.financeScope ?? show.economicTerms?.at(-1)?.scope) +
        select('Equipe financeira (quando externa)', 'financeTeamId', extTeams, show.financeTeamId || artistTeamId(state, show.artist));
      break;
    }
    case 'show-rider':
      body = field('Adaptação do rider técnico para este Show', 'note') + profileFile();
      break;
    case 'show-camarim-rider':
      body = field('Adaptação do rider de camarim para este Show', 'note') + profileFile();
      break;
    case 'ack':
      body = '<p>Registrar ciência do cachê abaixo do mínimo para este Show?</p>';
      break;
    case 'shares':
      body =
        '<p class="subtitle">Configuração para vendas futuras. As vendas anteriores mantêm a versão acordada.</p><div data-shares></div><button type="button" class="small" data-add>+ Adicionar participante</button><p class="note" data-total aria-live="polite"></p>' +
        field('Vigência a partir de', 'effective', localToday(), 'type="date" required');
      break;
    default:
      return;
  }
  const dialog = openOverlay(
    trigger,
    'r1-modal',
    'r1-title',
    '<div class="row"><h2 id="r1-title">' +
      sections[section] +
      '</h2><button class="ghost small" data-action="close-overlay" aria-label="Fechar">×</button></div><form>' +
      body +
      '<p role="alert" hidden></p><div class="modalfoot"><button type="button" data-action="close-overlay">Cancelar</button><button class="primary">Salvar</button></div></form>',
  );
  const form = dialog.querySelector('form');
  const rows = () =>
    [...form.querySelectorAll('[data-member]')].map((el) => ({
      name: el.querySelector('[name=member]').value,
      percent: el.querySelector('[name=percent]').value,
      pix: el.querySelector('[name=pix]').value,
      own: el.querySelector('[name=own]').checked,
    }));
  if (section === 'shares') {
    const total = () => {
      try {
        const units = rows().reduce((n, r) => n + (percentUnits(r.percent) || 0), 0);
        form.querySelector('[data-total]').textContent =
          'Total ' +
          percentText(units) +
          '% · ' +
          (units > 1000000 ? 'Excesso ' : 'Restante ') +
          percentText(Math.abs(1000000 - units)) +
          '%';
      } catch (e) {
        form.querySelector('[data-total]').textContent = e.message;
      }
    };
    const add = (who = {}, share = {}, own = false) => {
      const el = document.createElement('div');
      el.dataset.member = '';
      el.innerHTML =
        '<div class="editline"><input name="member" aria-label="Beneficiário" required value="' +
        esc(who.name) +
        '"><input name="percent" aria-label="Percentual" required inputmode="decimal" value="' +
        percentText(share.units) +
        '"><button type="button" aria-label="Remover participante">×</button></div><input name="pix" placeholder="Pix" aria-label="Pix do beneficiário" value="' +
        esc(who.destination) +
        '"><label><input type="radio" name="own" ' +
        (own ? 'checked' : '') +
        '> Participação própria do artista</label>';
      form.querySelector('[data-shares]').append(el);
      el.querySelector('button').onclick = () => {
        el.remove();
        total();
      };
      total();
    };
    const version = current(state, artist);
    for (const s of version?.shares || [])
      add(person(state, s.personId), s, s.personId === version.artistPayee);
    form.querySelector('[data-add]').onclick = () => add();
    form.oninput = total;
    total();
  }
  if (section === 'transfer-team') {
    const destSelect = form.querySelector('[name="toTeamId"]');
    if (destSelect) {
      destSelect.onchange = () => {
        const nextScope = destSelect.value === NINE_TEAM_ID ? 'internal' : 'external';
        const prodSel = form.querySelector('[name="production"]');
        const finSel = form.querySelector('[name="finance"]');
        if (prodSel) prodSel.value = nextScope;
        if (finSel) finSel.value = nextScope;
      };
    }
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    try {
      data.file = await readProfileFile(data.file, section === 'identity');
      await saveChange(
        (next) => {
          if (section === 'transfer-team') {
            return transferArtistTeam(next, role, artist, data.toTeamId, {
              reason: data.reason,
              production: data.production,
              finance: data.finance,
            });
          }
          if (section === 'shares') return saveShares(next, artist, role, rows(), data.effective);
          if (section === 'show-scope') {
            return changeScopes(next, target, role, data, commercialConfirmation(form, event.submitter));
          }
          if (section === 'show-rider') return adaptRider(next, target, role, data.note, data.file, 'technical');
          if (section === 'show-camarim-rider') return adaptRider(next, target, role, data.note, data.file, 'camarim');
          if (section === 'ack') {
            const s = findShow(next, target).show,
              { minimum, base, below } = minimumComparison(next, s);
            if (!isAdmin(role) || !below) throw new Error('Confira o valor atual e a alçada de ADMIN.');
            s.minimumSeen = { base, minimum, by: role, at: new Date().toISOString() };
            s.history.push({ ...s.minimumSeen, label: 'Ciência do cachê abaixo do mínimo' });
            return;
          }
          saveProfile(next, artist, role, section, data);
        },
        { valid: () => form.isConnected && trigger.isConnected },
      );
      dialog.close();
      update('Alteração registrada.');
    } catch (e) {
      const box = form.querySelector('[role=alert]');
      if (showCommercialImpact(form, box, e)) return;
      box.hidden = false;
      box.textContent = e.message;
    }
  };
}
