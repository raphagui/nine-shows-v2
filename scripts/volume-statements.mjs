// Laboratório E73 já exercitado, exclusivamente em MariaDB sintético isolado.
import assert from 'node:assert/strict';
import { database } from '../src/server/db.ts';
import { signIn } from '../src/server/auth.ts';
import { readAs } from '../src/server/access.ts';
import { apply } from '../src/server/commands.ts';
import { listArtistStatements } from '../src/server/finance.ts';
import { workspace, artist } from './fixture-ids.mjs';

assert.equal(process.env.E7_VOLUME,'local-only');
assert.equal(process.env.E7_SYNTHETIC,'yes');
assert(!process.env.E7_HOSTINGER_HOMOLOGATION);
assert.notEqual(process.env.E7_DB_PORT,'33307');
const db = await database();
try {
  const login = async name => (await signIn(name+'@nine.example',process.env.E7_FIXTURE_PASSWORD)).token;
  const finance = await login('financeiro');
  const performer = await login('artista');
  const original = await db.showFinancialClosure.findFirstOrThrow({
    where:{teamId:workspace.nine,version:1,show:{artistId:artist.nine,title:{startsWith:'Virada de Gestão '}}},
    include:{artistDocument:true},orderBy:{closedAt:'desc'},
  });
  const context = workspace.nine;
  const showId = original.showId;
  const last = await db.showFinancialClosure.count({where:{showId,teamId:context}});
  for (let version=last+1; version<=105; version++) {
    await apply(finance,{context,showId,action:'finance.show.review.open',reason:'Laboratório de versões e acesso ao acervo'});
    const next = await apply(finance,{context,showId,action:'finance.show.close'});
    assert.equal(next.version,version);
  }
  const archive = await readAs(performer,listArtistStatements);
  const index = archive.findIndex(s=>s.closureId===original.id);
  assert(index>=100);
  assert.equal(archive[index].document.sha256,original.artistDocument.sha256);
  console.log('Extrato do artista, versão original na posição',index+1,'de',archive.length,'com hash preservado.');
} finally { await db.$disconnect(); }
