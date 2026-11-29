import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createApp} from '../server/app';
import {createMonitorHandler} from '../server/monitor/handler';
import {MemoryMonitorStore, recordKey, type Projection} from '../server/monitor/store';
import type {DrawerMovement} from '../shared/drawer-movements';
import type {OfflineCloudState, OfflineCloudCommit} from '../shared/offline-cloud';
import type {Shift, Snapshot, User} from '../shared/types';
import {CloudOfflineReplica, type OfflineCloudRequest} from '../src/lib/cloud-offline';
import {getLocalUser, loginLocal, logoutLocal} from '../src/lib/local/auth';
import {buildBackupPayload} from '../src/lib/local/backup';
import {createLocalApi} from '../src/lib/local/core';
import {LocalDatabase} from '../src/lib/local/db';
import {initializeLocalWorkspace} from '../src/lib/local/seed';

const commandId = () => crypto.randomUUID();
const entry = (direction: DrawerMovement['direction'], amount: number, reason: string) => ({commandId: commandId(), direction, amount, reason});

test('a local staff account can move drawer cash with a note and reconcile exactly once', async () => {
  const db = new LocalDatabase(`drawer-${commandId()}`);
  const api = createLocalApi(db);
  try {
    await initializeLocalWorkspace({businessName: 'Test register', ownerName: 'Test owner', pin: '78165293'}, db);
    const {shift} = await api<{shift: Shift}>('/shifts/open', {commandId: commandId(), branchId: 'b1', openingFloat: 100000});
    await api('/staff', {commandId: commandId(), name: 'Test Cashier', phone: '', pin: '31962784', role: 'cashier', branchId: 'b1'});
    await logoutLocal(db);
    const staff = await loginLocal('31962784', undefined, db);
    assert.equal(staff.role, 'cashier');
    const path = `/shifts/${shift.id}/drawer-movements`;
    await assert.rejects(api(path, entry('in', 10000, '  ')), {status: 400});
    await assert.rejects(api(path, entry('out', 100001, 'Above balance')), {code: 'INSUFFICIENT_CASH'});
    const deposit = entry('in', 25999, ' Change float ');
    const one = await api<{shift: Shift; movement: DrawerMovement}>(path, deposit);
    assert.equal(one.shift.expectedCash, 125999);
    assert.equal(one.movement.reason, 'Change float');
    assert.equal(one.movement.createdBy, staff.id);
    assert.deepEqual(await api(path, deposit), one);
    assert.equal((await api<{shift: Shift}>(path, entry('out', 55000, 'Bank drop'))).shift.expectedCash, 70999);
    const saved = await api<Snapshot>('/bootstrap');
    assert.equal(saved.drawerMovements?.length, 2);
    assert.equal(saved.expenses.length, 0);
    assert.equal(saved.orders.length, 0);
    const closed = await api<{shift: Shift}>(`/shifts/${shift.id}/close`, {commandId: commandId(), countedCash: 70999});
    assert.equal(closed.shift.variance, 0);
    await assert.rejects(api(path, entry('in', 100, 'Closed shift')), {code: 'SHIFT_CLOSED'});
    await logoutLocal(db);
    await loginLocal('78165293', undefined, db);
    assert.equal((await getLocalUser(db))?.role, 'owner');
    const backup = await buildBackupPayload(db);
    assert.equal(backup.tables.records.filter(row => row.kind === 'drawerMovement').length, 2);
  } finally {
    await db.delete();
  }
});

test('cloud cashier can upload two offline movements through the admin lock and keeps a verified ledger', async () => {
  const timestamp = new Date().toISOString();
  const branch = {id: 'b1', name: 'Test register', code: 'TEST', address: '', phone: ''};
  const user: User = {id: 'cloud-owner', name: 'Cloud owner', initials: 'CO', role: 'owner', branchId: null};
  const shift: Shift = {id: 'shift-1', branchId: 'b1', openedBy: user.id, openedAt: timestamp,
    openingFloat: 100000, status: 'open', expectedCash: 100000, closedAt: null, countedCash: null, variance: null};
  const sourceId = 'shop';
  const initial: Projection = {revision: 1, commands: {}, source: {sourceId, workspaceId: 'cash-qa', businessName: branch.name, deviceName: branch.name,
    epoch: 'epoch', sequence: 0, ready: true, shared: true, revoked: false, updatedAt: timestamp, lastSeenAt: timestamp},
    metadata: {settings: {businessName: branch.name}, deviceId: sourceId, activeBranchId: branch.id}, records: {
      [recordKey('branch', branch.id)]: {kind: 'branch', id: branch.id, branchId: null, value: branch},
      [recordKey('shift', shift.id)]: {kind: 'shift', id: shift.id, branchId: branch.id, value: {...shift}},
    }};
  const store = new MemoryMonitorStore();
  await store.replace(sourceId, null, initial);
  const handler = createMonitorHandler({store, env: {CLOUD_POS_PIN: '78165293', CLOUD_ADMIN_PIN: '10982736', CLOUD_SESSION_SECRET: 'x'.repeat(64)}});
  const origin = 'https://drawer.test';
  const headers = {'Origin': origin, 'Content-Type': 'application/json'};
  const login = await handler(new Request(origin + '/api/cloud?action=pos-login', {method:'POST', headers, body: JSON.stringify({pin:'78165293'})}));
  assert.equal(login.status, 200);
  const authenticated = {...headers, Cookie: login.headers.get('set-cookie')!.split(';')[0]};
  const request = (action: string, body?: unknown) => handler(new Request(origin + '/api/cloud?action=' + action, {
    method: body === undefined ? 'GET' : 'POST', headers: authenticated, body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const call: OfflineCloudRequest = async <T>(action: string, body?: unknown) => {
    const result = await request(action, body);
    const value = await result.json();
    if (!result.ok) throw Object.assign(new Error(value.error), {status: result.status, code: value.code});
    return value as T;
  };
  const state = async () => (await call<Snapshot & {offlineState: OfflineCloudState}>('bootstrap&sourceId=shop&includeOffline=1')).offlineState;
  const dbs = [new LocalDatabase(`drawer-one-${commandId()}`), new LocalDatabase(`drawer-two-${commandId()}`)];
  const [a, b] = dbs.map(db => new CloudOfflineReplica(sourceId, db));
  const path = `/shifts/${shift.id}/drawer-movements`;
  try {
    const first = await state();
    await Promise.all([a.cache(first, user), b.cache(first, user)]);
    const deposit = entry('in', 25000, 'Till change');
    const withdraw = entry('out', 60000, 'Safe deposit');
    await a.api(path, deposit, 'POST', {offline:true});
    await b.api(path, withdraw, 'POST', {offline:true});
    const outbox = (await dbs[1].metadata.toArray()).find(row => row.key.startsWith('cloudOffline:outbox:'))!.value as {commit: OfflineCloudCommit};
    const tampered = structuredClone(outbox.commit);
    tampered.changes.find(row => row.kind === 'shift')!.after!.expectedCash = 0;
    const rejected = await request('offline-commit', tampered);
    assert.equal(rejected.status, 409);
    assert.equal((await rejected.json()).code, 'INVALID_OFFLINE_RECORD');
    const results = await Promise.all([a.sync(call), b.sync(call)]);
    assert.deepEqual(results.map(result => result.pending), [0, 0]);
    const replay = await request('offline-commit', outbox.commit);
    assert.equal(replay.status, 200);
    const snapshot = await call<Snapshot>('bootstrap&sourceId=shop');
    assert.equal(snapshot.shifts[0].expectedCash, 65000);
    assert.deepEqual(snapshot.drawerMovements?.map(value => value.reason).sort(), ['Safe deposit', 'Till change']);
    assert.equal(snapshot.expenses.length, 0);
  } finally {
    await Promise.all(dbs.map(db => db.delete()));
  }
});

test('hub routes allow the branch cashier to adjust cash but reject closed shifts', async () => {
  const app = await createApp({databasePath: ':memory:', seed: true});
  try {
    const login = await app.inject({method: 'POST', url: '/api/login', payload: {pin: '1234'}});
    assert.equal(login.statusCode, 200);
    const cookie = login.cookies[0];
    const ownerHeaders = {cookie: cookie.name + '=' + cookie.value};
    const staff = await app.inject({method:'POST', url:'/api/staff', headers:ownerHeaders,
      payload:{commandId:commandId(), name:'Test Cashier', phone:'', pin:'31962784', role:'cashier', branchId:'b1'}});
    assert.equal(staff.statusCode, 200, staff.body);
    const cashierLogin = await app.inject({method:'POST', url:'/api/login', payload:{pin:'31962784'}});
    assert.equal(cashierLogin.statusCode, 200, cashierLogin.body);
    const cashier = cashierLogin.cookies[0];
    const headers = {cookie: cashier.name + '=' + cashier.value};
    const before = (await app.inject({url:'/api/bootstrap', headers})).json<Snapshot>();
    const shift = before.shifts.find(row => row.status === 'open')!;
    assert.equal(before.user.role, 'cashier');
    const path = `/api/shifts/${shift.id}/drawer-movements`;
    const payload = entry('in', 10000, 'Counter change');
    const inserted = await app.inject({method:'POST', url:path, payload, headers});
    assert.equal(inserted.statusCode, 200, inserted.body);
    assert.equal(inserted.json().shift.expectedCash, shift.expectedCash + 10000);
    const after = (await app.inject({url:'/api/bootstrap', headers})).json<Snapshot>();
    assert.equal(after.drawerMovements?.length, 1);
    assert.deepEqual(after.expenses, before.expenses);
    const closed = await app.inject({method:'POST', url:`/api/shifts/${shift.id}/close`, headers,
      payload:{commandId:commandId(), countedCash:shift.expectedCash + 10000}});
    assert.equal(closed.statusCode, 200, closed.body);
    assert.equal(closed.json().shift.variance, 0);
    const rejected = await app.inject({method:'POST', url:path, headers, payload:entry('out', 5000, 'Closed drawer')});
    assert.equal(rejected.statusCode, 409);
    assert.equal(rejected.json().code, 'SHIFT_CLOSED');
  } finally {await app.close();}
});
