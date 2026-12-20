// Somente na base descartável já preenchida pelo volume-finance.mjs.
import assert from 'node:assert/strict';
import { database } from '../src/server/db.ts';
import { signIn } from '../src/server/auth.ts';
import { readAs } from '../src/server/access.ts';
import { getOwnCommissionHistory, getShowFinanceDetail } from '../src/server/finance.ts';
import { getReportsPayload } from '../src/server/reports.ts';
import { artist, key } from './fixture-ids.mjs';

assert.equal(process.env.E7_VOLUME, 'local-only');
assert.equal(process.env.E7_SYNTHETIC, 'yes');
assert(!process.env.E7_HOSTINGER_HOMOLOGATION);
assert.notEqual(process.env.E7_DB_PORT, '33307');
const db = await database();
try {
  const shows = await db.show.findMany({
    where: {title: {startsWith:'Volume V86 '}, artistId: artist.nine},
    select: {id:true, title:true}, orderBy:[{createdAt:'asc'},{id:'asc'}],
  });
  assert.equal(shows.length,2000);
  assert.equal(await db.deal.count(),2003);
  const reason = 'V88 · ensaio de virada civil';
  if (!await db.artistCareerRule.count({where:{reason}})) {
    await db.$transaction(async tx => {
      const latest = await tx.artistCareerRule.findFirst({where:{artistId:artist.nine},orderBy:{version:'desc'}});
      for (const [i,effectiveDate] of ['2026-12-31','2027-01-01'].entries()) {
        await tx.artistCareerRule.create({data:{
          artistId:artist.nine, version:(latest?.version??0)+i+1, effectiveDate,
          defaultCommissionUnits: i ? 100000n : 50000n, shares:[{name:'Artista',personId:key(103),units:'1000000'}],
          artistPayeePersonId:key(103), createdByAccountId:key(201),createdByPersonId:key(101),reason,
        }});
      }
      await tx.show.updateMany({where:{title:{startsWith:'Volume V86 '}},data:{confirmedAt:new Date('2027-01-01T03:00:00Z')}});
      await tx.show.update({where:{id:shows[0].id},data:{confirmedAt:new Date('2027-01-01T02:59:59.999Z')}});
    });
  }
  const login = async name => (await signIn(name+'@nine.example',process.env.E7_FIXTURE_PASSWORD)).token;
  const admin = await login('admin');
  const seller = await login('vendedor');
  const history = await readAs(seller,getOwnCommissionHistory);
  const items = history.filter(x=>x.title.startsWith('Volume V86 '));
  assert.equal(items.length,2000);
  assert.equal(items.reduce((v,r)=>v+BigInt(r.dueCents),0n),19995000n);
  const report = await readAs(admin,(tx,s)=>getReportsPayload(tx,s,{view:'admin',scope:'all',period:'all'}));
  for (const [i,day,commission] of [[0,'2026-12-31','5000'],[1,'2027-01-01','10000'],[100,'2027-01-01','10000']]) {
    const id = shows[i].id;
    const detail = await readAs(admin,(tx,s)=>getShowFinanceDetail(tx,s,id));
    assert.equal(detail.terms.soldDate,day);
    assert.equal(detail.economics.commissionCents,commission);
    assert.equal(items.find(x=>x.showId===id).dueCents,commission);
    assert.equal(String(report.metrics.commDue.entries.find(r=>r.showId===id).amountCents),commission);
    console.log('Financeiro, comissão própria e D07',i+1,day,commission,'centavos');
  }
  console.log('2.000 comissões próprias, 19.995.000 centavos, inclusive a mais antiga.');
} finally { await db.$disconnect(); }
