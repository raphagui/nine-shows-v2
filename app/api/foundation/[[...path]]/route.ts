import { NextRequest, NextResponse } from 'next/server';
import { command, id, login, tokenPassword } from '@/domain/input';
import { cookieName, profile, readAs } from '@/server/access';
import { consumeAccountTokenPassword, recordLogout, signIn } from '@/server/auth';
import { getOwnProfileData } from '@/server/accounts';
import { audit, historical, organizations, readers } from '@/server/catalog';
import {
  getDealDetail,
  getHomeDashboard,
  getOwnCommercialHistory,
  listAgenda,
  listCommercialFormOptions, commercialPicker,
  listDeals,
} from '@/server/commercial';
import {
  getContractTemplateDetail,
  getDealContractWorkspace,
  listContractTemplates,
} from '@/server/contracts';
import { getProductionShowDetail, listProductionShows, searchAuthorizedPeople } from '@/server/production';
import {
  getArtistCareerRules,
  getOwnCommissionHistory,
  getShowFinanceDetail,
  listArtistStatements,
  listFinanceShows,
  listTeamFees,
} from '@/server/finance';
import { buildReportsCsv, getReportsPayload } from '@/server/reports';
import { listNotifications } from '@/server/notifications';
import {
  listActiveAnnouncementsForSession,
  listAnnouncementsForAdmin,
  listFeedbackReports,
} from '@/server/local-ops';
import { listCalendarSyncQueue } from '@/server/calendar-sync';
import { listPendingClientAccessRequests } from '@/server/client-access';
import { apply, reconcileIntent } from '@/server/commands';
import { Prisma } from '@/generated/prisma/client';
import { missing, Problem } from '@/server/problems';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ path?: string[] }> };

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function failed(error: unknown) {
  if (error instanceof Problem) return json({ message: error.message }, error.status);
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return json({ message: 'Já existe um cadastro com esses dados neste ambiente.' }, 409);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2028', 'P2034'].includes(error.code)) {
    return json({ message: 'O serviço está ocupado. Tente novamente em instantes.' }, 503);
  }
  console.error('E7.0: falha interna na operação', error instanceof Error ? error.name : 'Erro desconhecido');
  return json({ message: 'O serviço está indisponível no momento.' }, 500);
}

export async function GET(req: NextRequest, context: Context) {
  const { path = [] } = await context.params;
  const [area, record] = path;
  try {
    const isReportsExport = path.length === 2 && area === 'reports' && record === 'export';
    if (path.length > 2 || (record && !isReportsExport && !id.safeParse(record).success)) throw missing();
    const token = req.cookies.get(cookieName)?.value;
    if (isReportsExport) {
      return await readAs(token, async (tx, session) => {
        const sp = req.nextUrl.searchParams;
        const { filename, csv } = await buildReportsCsv(tx, session, {
          view: sp.get('view') ?? undefined,
          scope: sp.get('scope') ?? undefined,
          period: sp.get('period') ?? undefined,
          from: sp.get('from') ?? undefined,
          to: sp.get('to') ?? undefined,
          compare: sp.get('compare') ?? undefined,
          tab: sp.get('tab') ?? undefined,
          metric: sp.get('metric') ?? undefined,
          artistId: sp.get('artistId') ?? undefined,
          sellerId: sp.get('sellerId') ?? undefined,
          teamId: sp.get('teamId') ?? undefined,
          uf: sp.get('uf') ?? undefined,
          city: sp.get('city') ?? undefined,
          venueId: sp.get('venueId') ?? undefined,
          q: sp.get('q') ?? undefined,
          groupBy: sp.get('groupBy') ?? undefined,
          rankMetric: sp.get('rankMetric') ?? undefined,
          drillMetric: sp.get('drillMetric') ?? undefined,
          drillMonth: sp.get('drillMonth') ?? undefined,
          drillGroup: sp.get('drillGroup') ?? undefined,
        });
        return new NextResponse(csv, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      });
    }
    return await readAs(token, async (tx, session) => {
      if (area === 'me' && !record) return json(profile(session));
      if (area === 'profile' && !record) return json(await getOwnProfileData(tx, session));
      if (area === 'organizations' && !record) return json(await organizations(tx, session));
      if (area === 'audit' && !record) {
        const sp = req.nextUrl.searchParams;
        return json(
          await audit(tx, session, {
            page: sp.get('page') ? Number(sp.get('page')) : undefined,
            actorId: sp.get('actorId') ?? undefined,
            from: sp.get('from') ?? undefined,
            to: sp.get('to') ?? undefined,
            action: sp.get('action') ?? undefined,
            entity: sp.get('entity') ?? undefined,
            teamId: sp.get('teamId') ?? undefined,
            q: sp.get('q') ?? undefined,
          }),
        );
      }
      if (area === 'own-history' && !record) return json(await historical(tx, session));
      if (area === 'own-deals' && !record) return json(await getOwnCommercialHistory(tx, session));
      if (area === 'own-commissions' && !record) return json(await getOwnCommissionHistory(tx, session));
      if (area === 'artist-statements' && !record) return json(await listArtistStatements(tx, session));
      if (area === 'home' && !record) return json(await getHomeDashboard(tx, session));
      if (area === 'picker' && !record) {
        const sp = req.nextUrl.searchParams;
        const query = { q: sp.get('q') ?? '', teamId: sp.get('teamId') ?? '', owner: sp.get('owner') ?? '', page: Number(sp.get('page')) };
        if (sp.get('kind') === 'client') return json(await commercialPicker(tx, session, 'client', query));
        if (sp.get('kind') === 'venue') return json(await commercialPicker(tx, session, 'venue', query));
        if (sp.get('kind') === 'person') {
          const showIdParam = sp.get('showId') ?? undefined;
          const artistIdParam = sp.get('artistId') ?? undefined;
          const teamIdParam = sp.get('teamId') ?? undefined;
          if (showIdParam && !id.safeParse(showIdParam).success) throw missing();
          if (artistIdParam && !id.safeParse(artistIdParam).success) throw missing();
          if (teamIdParam && !id.safeParse(teamIdParam).success) throw missing();
          return json(
            await searchAuthorizedPeople(tx, session, {
              showId: showIdParam,
              artistId: artistIdParam,
              teamId: teamIdParam,
              q: sp.get('q') ?? '',
              limit: Number(sp.get('limit')) || 20,
            }),
          );
        }
        throw missing();
      }
      if (area === 'form-options' && !record) return json(await listCommercialFormOptions(tx, session));
      if (area === 'agenda' && !record) {
        return json(
          await listAgenda(tx, session, {
            artistId: req.nextUrl.searchParams.get('artistId') ?? undefined,
            status: req.nextUrl.searchParams.get('status') ?? undefined,
            month: req.nextUrl.searchParams.get('month') ?? undefined,
          }),
        );
      }
      if (area === 'deals') {
        if (!record) {
          return json(
            await listDeals(tx, session, {
              q: (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 160),
              status: req.nextUrl.searchParams.get('status') ?? undefined,
              artistId: req.nextUrl.searchParams.get('artistId') ?? undefined,
              ownerId: req.nextUrl.searchParams.get('ownerId') ?? undefined,
              month: req.nextUrl.searchParams.get('month') ?? undefined,
            }),
          );
        }
        const detail = await getDealDetail(tx, session, record);
        if (!detail) throw missing();
        return json(detail);
      }
      if (area === 'production') {
        if (!record) {
          return json(
            await listProductionShows(tx, session, {
              after: req.nextUrl.searchParams.get('after') ?? undefined,
              q: (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 160),
              artistId: req.nextUrl.searchParams.get('artistId') ?? undefined,
              status: req.nextUrl.searchParams.get('status') ?? undefined,
            }),
          );
        }
        const detail = await getProductionShowDetail(tx, session, record);
        if (!detail) throw missing();
        return json(detail);
      }
      if (area === 'contracts' && record) {
        const detail = await getDealContractWorkspace(tx, session, record);
        if (!detail) throw missing();
        return json(detail);
      }
      if (area === 'contract-templates') {
        if (!record) {
          const orgParam = req.nextUrl.searchParams.get('organizationId') ?? undefined;
          if (orgParam && !id.safeParse(orgParam).success) throw missing();
          return json(await listContractTemplates(tx, session, orgParam));
        }
        const detail = await getContractTemplateDetail(tx, session, record);
        if (!detail) throw missing();
        return json(detail);
      }
      if (area === 'finance') {
        if (!record) {
          const sp = req.nextUrl.searchParams;
          return json(
            await listFinanceShows(tx, session, {
              q: (sp.get('q') ?? '').trim().slice(0, 160),
              status: sp.get('status') ?? undefined,
              artistId: sp.get('artistId') ?? undefined,
              pendingPage: sp.get('pendingPage') ? Number(sp.get('pendingPage')) : undefined,
              pendingLimit: sp.get('pendingLimit') ? Number(sp.get('pendingLimit')) : undefined,
            }),
          );
        }
        const detail = await getShowFinanceDetail(tx, session, record);
        if (!detail) throw missing();
        return json(detail);
      }
      if (area === 'reports' && !record) {
        const sp = req.nextUrl.searchParams;
        return json(
          await getReportsPayload(tx, session, {
            view: sp.get('view') ?? undefined,
            scope: sp.get('scope') ?? undefined,
            period: sp.get('period') ?? undefined,
            from: sp.get('from') ?? undefined,
            to: sp.get('to') ?? undefined,
            compare: sp.get('compare') ?? undefined,
            tab: sp.get('tab') ?? undefined,
            metric: sp.get('metric') ?? undefined,
            artistId: sp.get('artistId') ?? undefined,
            sellerId: sp.get('sellerId') ?? undefined,
            teamId: sp.get('teamId') ?? undefined,
            uf: sp.get('uf') ?? undefined,
            city: sp.get('city') ?? undefined,
            venueId: sp.get('venueId') ?? undefined,
            q: sp.get('q') ?? undefined,
            groupBy: sp.get('groupBy') ?? undefined,
            rankMetric: sp.get('rankMetric') ?? undefined,
          }),
        );
      }
      if (area === 'notifications' && !record) {
        const sp = req.nextUrl.searchParams;
        return json(
          await listNotifications(tx, session, {
            filter: sp.get('filter') ?? undefined,
            category: sp.get('category') ?? undefined,
            q: sp.get('q') ?? undefined,
          }),
        );
      }
      if (area === 'feedback' && !record) {
        return json(
          await listFeedbackReports(tx, session, {
            status: req.nextUrl.searchParams.get('status') ?? undefined,
          }),
        );
      }
      if (area === 'announcements' && !record) {
        const scope = req.nextUrl.searchParams.get('scope');
        if (scope === 'admin') {
          return json(await listAnnouncementsForAdmin(tx, session));
        }
        return json(await listActiveAnnouncementsForSession(tx, session));
      }
      if (area === 'calendar-sync' && !record) {
        return json(await listCalendarSyncQueue(tx, session));
      }
      if (area === 'client-access-requests' && !record) {
        if (!session.identity.nineAdmin) throw new Problem(403, 'Acesso indisponível.');
        const sp = req.nextUrl.searchParams;
        return json(
          await listPendingClientAccessRequests(tx, session, {
            page: sp.get('page') ? Number(sp.get('page')) : undefined,
            limit: sp.get('limit') ? Number(sp.get('limit')) : undefined,
          }),
        );
      }
      if (area === 'team-fees' && !record) {
        return json(
          await listTeamFees(tx, session, {
            q: (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 160),
            status: req.nextUrl.searchParams.get('status') ?? undefined,
          }),
        );
      }
      if (area === 'career-rules' && record) {
        const rules = await getArtistCareerRules(tx, session, record);
        if (!rules) throw missing();
        return json(rules);
      }
      const reader = Object.hasOwn(readers, area) ? readers[area as keyof typeof readers] : null;
      if (!reader) throw missing();
      if (!record) {
        const sp = req.nextUrl.searchParams;
        const q = (sp.get('q') ?? '').trim().slice(0, 160);
        if (area === 'people') {
          return json(
            await readers.people.list(tx, session, q, undefined, {
              status: sp.get('status') ?? undefined,
              role: sp.get('role') ?? undefined,
              teamId: sp.get('teamId') ?? undefined,
              artistId: sp.get('artistId') ?? undefined,
            }),
          );
        }
        return json(await reader.list(tx, session, q));
      }
      const result = await reader.detail(tx, session, record);
      if (!result) throw missing();
      return json(result);
    });
  } catch (error) {
    return failed(error);
  }
}

const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/' } as const;
async function body(req: NextRequest) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new Problem(415, 'Formato inválido.');
  if (!req.body) throw new Problem(422, 'Confira os dados enviados.');
  const stream = req.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > 262144) {
      await stream.cancel();
      throw new Problem(413, 'Solicitação muito longa.');
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch {
    throw new Problem(422, 'Confira os dados enviados.');
  }
}

export async function POST(req: NextRequest, context: Context) {
  try {
    const origin = process.env.E7_ORIGIN;
    if (!origin || req.headers.get('origin') !== origin || req.headers.get('sec-fetch-site') === 'cross-site') {
      throw new Problem(403, 'Recarregue a página e tente novamente.');
    }
    const secure = new URL(origin).protocol === 'https:';
    const { path = [] } = await context.params;
    if (path.length !== 1) throw missing();
    const token = req.cookies.get(cookieName)?.value;
    if (path[0] === 'login') {
      const parsed = login.safeParse(await body(req));
      if (!parsed.success) throw new Problem(401, 'E-mail ou senha inválidos.');
      const result = await signIn(parsed.data.email, parsed.data.password, token);
      if (!result) throw new Problem(401, 'E-mail ou senha inválidos.');
      if ('limited' in result) throw new Problem(429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
      const response = json({ ok: true });
      response.cookies.set(cookieName, result.token, { ...cookieOptions, expires: result.expiresAt, secure });
      return response;
    }
    if (path[0] === 'logout') {
      await recordLogout(token);
      const response = json({ ok: true });
      response.cookies.set(cookieName, '', { ...cookieOptions, maxAge: 0, secure });
      return response;
    }
    if (path[0] === 'token-password') {
      const parsed = tokenPassword.safeParse(await body(req));
      if (!parsed.success) {
        throw new Problem(422, 'Link inválido ou senha com menos de 10 caracteres.');
      }
      const res = await consumeAccountTokenPassword(parsed.data.token, parsed.data.password);
      if (res.status !== 200) throw new Problem(res.status, res.message);
      return json({ ok: true, purpose: res.purpose });
    }
    const intent = req.headers.get('x-command-intent') ?? undefined;
    if (intent !== undefined && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(intent)) throw missing();
    if (path[0] === 'reconcile' && intent) return json(await reconcileIntent(token, intent));
    if (path[0] !== 'command') throw missing();
    const parsed = command.safeParse(await body(req));
    if (!parsed.success) throw new Problem(422, 'Confira os campos e tente novamente.');
    return json(await apply(token, parsed.data, intent));
  } catch (error) {
    return failed(error);
  }
}
