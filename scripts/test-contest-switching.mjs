import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';

const require=createRequire(import.meta.url);
function load(path){const exports={};runInNewContext(ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:(id)=>id==='../src/contestSchedule'?load('../src/contestSchedule.ts'):require(id),Request,Response,URL,Date,console,crypto});return exports;}
const worker=load('../worker/index.ts').default;
const db=new DatabaseSync(':memory:');
for(const name of ['0001_initial.sql','0002_price_imports.sql','0003_contest_stocks.sql','0004_contest_prizes.sql']) db.exec(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8'));
const env={DB:{prepare(sql){
  let values=[];
  return {
    bind(...args){values=args;return this},
    async first(){return db.prepare(sql).get(...values)??null},
    async all(){return {results:db.prepare(sql).all(...values)}},
    run(){const result=db.prepare(sql).run(...values);return {meta:{changes:result.changes,last_row_id:result.lastInsertRowid}}}
  };
},async batch(statements){return statements.map(statement=>statement.run())}}};
const get=async(path)=>{const response=await worker.fetch(new Request(`https://test.example${path}`),env);assert.equal(response.status,200);return response.json()};
for(const id of [1,2,3]) db.prepare("INSERT INTO contests(id,name,entry_start,entry_end,contest_start,contest_end,status) VALUES (?,?, '2020-01-01','2099-12-31','2026-01-01','2099-12-31',?)").run(id,`大会${id}`,id===3?'draft':'open');
for(let i=1;i<=6;i++) db.prepare("INSERT INTO stocks(code,company_name) VALUES (?,?)").run(`100${i}`,`銘柄${i}`);
db.exec("INSERT INTO contest_stocks(contest_id,stock_code,source_date) SELECT 1,code,'2026-01-01' FROM stocks WHERE code!='1006'; INSERT INTO contest_stocks(contest_id,stock_code,source_date) SELECT 2,code,'2026-01-01' FROM stocks WHERE code!='1001'");
for(const [id,contest,rate] of [[1,1,20],[2,2,10],[3,2,0]]){
  db.prepare("INSERT INTO entries(id,contest_id,entry_public_id,email,nickname,index_name) VALUES (?,?,?,?,?,?)").run(id,contest,`ENTRY${id}`,`test${id}@example.com`,`参加者${id}`,`指数${id}`);
  db.prepare('INSERT INTO entry_stocks(entry_id,stock_code,weight) SELECT ?,stock_code,20 FROM contest_stocks WHERE contest_id=?').run(id,contest);
  db.prepare("INSERT INTO index_daily_values(entry_id,date,index_value,return_rate,rank) VALUES (?,'2026-10-20',?,?,99)").run(id,100+rate,rate);
}
db.exec("INSERT INTO index_daily_values(entry_id,date,index_value,return_rate,rank) VALUES (1,'2026-10-21',125,25,1)");
db.exec(readFileSync(new URL('../migrations/0005_contest_rank_scope.sql',import.meta.url),'utf8'));
for (const name of ['0006_unique_contest_email.sql', '0007_winner_notifications.sql', '0008_entry_contacts.sql']) {
  db.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
}
assert.equal(db.prepare('SELECT contact FROM entries WHERE id=1').get().contact, 'test1@example.com');
db.exec("UPDATE entries SET contact='@public_user' WHERE id=2");
assert.equal((await get('/api/contest')).contest.id,2);
db.exec("UPDATE contests SET status='running', prize_1_amount=1200 WHERE id=1");
db.exec("UPDATE contests SET prize_1_amount=2300 WHERE id=2");
const overlapping = await get('/api/contest');
assert.equal(overlapping.contest.id,2);
assert.equal(overlapping.contest.participantCount,2);
assert.equal(overlapping.contest.prize1Amount,2300);
assert.equal(overlapping.rankingContest.id,1);
assert.equal(overlapping.rankingContest.prize1Amount,1200);
const participants = await get('/api/contests/2/participants');
assert.equal(participants.contestName,'大会2');
assert.equal(participants.total,2);
assert.deepEqual(participants.items.map(row=>row.entryPublicId),['ENTRY3','ENTRY2']);
assert.deepEqual(Object.keys(participants.items[0]).sort(),['entryPublicId','indexName','nickname']);
assert.equal((await get('/api/entries/ENTRY2')).contestName,'大会2');
assert.deepEqual((await get('/api/rankings')).items.map(row=>row.entryPublicId),['ENTRY1']);
db.exec("UPDATE contests SET status='finished' WHERE id=1");
assert.equal((await get('/api/contest')).rankingContest.id,2);
const stocks=await get('/api/stocks');assert.equal(stocks.items.length,5);assert.ok(stocks.items.every(s=>s.code!=='1001'));
const ranking=await get('/api/rankings');assert.equal(ranking.asOf,'2026-10-20');assert.deepEqual(ranking.items.map(x=>[x.entryPublicId,x.rank]),[['ENTRY2',1],['ENTRY3',2]]);assert.equal(ranking.totalPages,1);assert.ok(!JSON.stringify(ranking).includes('@public_user'));
assert.equal(db.prepare("SELECT rank FROM index_daily_values WHERE entry_id=1 AND date='2026-10-20'").get().rank,1);
assert.deepEqual((await get('/api/rankings?q='+encodeURIComponent('参加者2')+'&field=nickname')).items.map(x=>x.entryPublicId),['ENTRY2']);
assert.deepEqual((await get('/api/rankings?q='+encodeURIComponent('指数3')+'&field=indexName')).items.map(x=>[x.entryPublicId,x.rank]),[['ENTRY3',2]]);
assert.equal((await get('/api/rankings?q='+encodeURIComponent('参加者1'))).items.length,0);
assert.equal((await get('/api/rankings?q=%25')).items.length,0);
assert.equal((await get('/api/rankings?q=_')).items.length,0);
assert.equal((await get('/api/rankings?q='+encodeURIComponent("' OR 1=1 --"))).items.length,0);
const response=await worker.fetch(new Request('https://test.example/api/entries',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contestId:1,contact:'a@example.com',nickname:'テスト',indexName:'指数',stocks:['1002','1003','1004','1005','1006'].map(code=>({code,weight:20}))})}),env);
assert.equal(response.status,409);assert.match((await response.json()).error,/大会が切り替わりました/);
const submitContact = (contact) => worker.fetch(new Request('https://test.example/api/entries', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ contestId: 2, contact, nickname: '連絡先テスト', indexName: '指数',
    stocks: ['1002', '1003', '1004', '1005', '1006'].map(code => ({ code, weight: 20 })) }),
}), env);
assert.equal((await submitContact(' TEST3@EXAMPLE.COM ')).status, 409);
assert.equal((await submitContact(' PUBLIC_USER ')).status, 409);
assert.equal((await submitContact('not a contact')).status, 400);
assert.equal((await submitContact('@New_User')).status, 201);
assert.equal((await submitContact(' new_USER ')).status, 409);
db.exec("UPDATE contests SET status='open' WHERE id=3");
assert.equal((await get('/api/contest')).contest.id,3);
assert.equal((await get('/api/stocks')).items.length,0);
const empty=await get('/api/rankings');assert.deepEqual(empty.items,[]);assert.equal(empty.asOf,null);
db.exec("UPDATE contests SET status='finished'");
assert.equal((await get('/api/contest')).contest,null);assert.equal((await get('/api/rankings')).items.length,0);
assert.equal(db.prepare('SELECT COUNT(*) n FROM entries').get().n,4);
db.close();console.log('大会切替：銘柄・最新日・順位・空大会・終了状態・旧大会への送信拒否・過去データ保持を確認しました。');
