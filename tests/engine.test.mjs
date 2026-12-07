import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSchedule, detectAffected, recoverSchedule, scorePlan, validatePlan } from '../dist/domain/engine.js';
import { demo } from '../dist/infrastructure/dataset.js';
const copy = x => structuredClone(x);
const d = () => copy(demo);
const disruption = (resourceType = 'room', resourceId = 'r1', slotIds = ['0-0']) => ({ id: 'D1', resourceType, resourceId, slotIds });
const first = () => demo.sessions[0];
const change = (f) => { const ds = d(); f(ds); return validateSchedule(ds, ds.sessions).length; };
test('valid synthetic baseline', () => assert.deepEqual(validateSchedule(demo, demo.sessions), []));
test('faculty disruption finds every overlapping session', () => { const f = first(); const x = disruption('faculty', f.facultyId, f.slotIds); assert.deepEqual(detectAffected(demo.sessions, x).map(s => s.id), demo.sessions.filter(s => s.facultyId === f.facultyId && s.slotIds.some(i => f.slotIds.includes(i))).map(s => s.id)); });
for (const [kind, label] of [['f', 'faculty'], ['r', 'room'], ['g', 'group']])
    test(`${label} overlap rejected in isolation`, () => { const ds = d(), s = ds.sessions[0]; const duplicate = { ...s, id: 'duplicate', facultyId: kind === 'f' ? s.facultyId : 'f7', roomId: kind === 'r' ? s.roomId : 'r7', groupId: kind === 'g' ? s.groupId : 'g2' }; ds.sessions = [s, duplicate]; const errors = validateSchedule(ds, ds.sessions); assert.deepEqual(errors, [`Overlap ${kind}:${kind === 'f' ? s.facultyId : kind === 'r' ? s.roomId : s.groupId}:${s.slotIds[0]}`]); });
test('capacity violation rejected', () => assert.ok(change(ds => { ds.rooms.find(r => r.id === first().roomId).capacity = 1; }) > 0));
test('wrong laboratory equipment rejected', () => assert.ok(change(ds => { const s = ds.sessions.find(x => ds.subjects.find(y => y.id === x.subjectId).equipment.length); ds.rooms.find(r => r.id === s.roomId).equipment = []; }) > 0));
test('room type mismatch rejected', () => assert.ok(change(ds => { ds.rooms.find(r => r.id === first().roomId).type = 'lab'; }) > 0));
test('unqualified replacement rejected', () => assert.ok(change(ds => { ds.faculty.find(f => f.id === first().facultyId).qualified = []; }) > 0));
test('faculty availability enforced', () => assert.ok(change(ds => { ds.faculty.find(f => f.id === first().facultyId).available = []; }) > 0));
test('room availability enforced', () => assert.ok(change(ds => { ds.rooms.find(r => r.id === first().roomId).available = []; }) > 0));
test('bad references rejected', () => assert.ok(change(ds => { ds.sessions[0].roomId = 'missing'; }) > 0));
test('duplicate session ids rejected', () => assert.ok(change(ds => { ds.sessions[1].id = ds.sessions[0].id; }) > 0));
test('room closure is invalid before repair', () => assert.ok(validateSchedule(demo, demo.sessions, disruption()).length));
test('room closure produces valid distinct alternatives sorted by cost', () => { const x = disruption(); const r = recoverSchedule(demo, demo.sessions, x, { ms: 5000, nodes: 500000 }); assert.ok(r.plans.length); assert.equal(new Set(r.plans.map(p => JSON.stringify(p.sessions))).size, r.plans.length); assert.deepEqual(r.plans.map(p => p.cost), r.plans.map(p => p.cost).sort((a, b) => a - b)); for (const p of r.plans)
    assert.deepEqual(validatePlan(demo, demo.sessions, p.sessions, x), []); });
test('faculty absence produces valid alternatives', () => { const s = first(), x = disruption('faculty', s.facultyId, s.slotIds); const r = recoverSchedule(demo, demo.sessions, x); assert.ok(r.plans.length); for (const p of r.plans)
    assert.deepEqual(validatePlan(demo, demo.sessions, p.sessions, x), []); });
test('laboratory closure preserves contiguous slots', () => { const s = demo.sessions.find(s => s.slotIds.length === 2); const x = disruption('room', s.roomId, s.slotIds); const r = recoverSchedule(demo, demo.sessions, x); assert.ok(r.plans.length); for (const p of r.plans)
    assert.deepEqual(validatePlan(demo, demo.sessions, p.sessions, x), []); });
test('duration and slot continuity checked', () => assert.ok(change(ds => { const s = ds.sessions.find(s => s.slotIds.length === 2); s.slotIds = ['0-0', '0-2']; }) > 0));
test('unaffected sessions remain unchanged and input immutable', () => { const ds = d(), before = copy(ds), x = disruption(); const r = recoverSchedule(ds, ds.sessions, x); assert.deepEqual(ds, before); assert.ok(r.plans.length); for (const p of r.plans)
    for (const s of ds.sessions.filter(s => !detectAffected(ds.sessions, x).some(a => a.id === s.id)))
        assert.deepEqual(p.sessions.find(a => a.id === s.id), s); });
test('impossible exhaustive room-only scenario', () => { const ds = d(), s = ds.sessions[0]; ds.rooms = ds.rooms.filter(r => r.id === s.roomId || ds.sessions.some(x => x.roomId === r.id)); const x = disruption('room', s.roomId, s.slotIds); for (const room of ds.rooms)
    if (room.id !== s.roomId)
        room.available = room.available.filter(i => !s.slotIds.includes(i) || ds.sessions.some(a => a.roomId === room.id && a.slotIds.includes(i))); const r = recoverSchedule(ds, ds.sessions, x, { roomOnly: true, ms: 5000, nodes: 500000 }); assert.equal(r.status, 'INFEASIBLE'); });
test('node limit during candidate generation is not infeasible', () => assert.equal(recoverSchedule(demo, demo.sessions, disruption(), { nodes: 0 }).status, 'SEARCH_LIMIT_REACHED'));
test('invalid disruption returns INVALID_INPUT', () => assert.equal(recoverSchedule(demo, demo.sessions, disruption('room', 'missing')).status, 'INVALID_INPUT'));
test('unused room has NO_IMPACT', () => assert.equal(recoverSchedule(demo, demo.sessions, disruption('room', 'r10', ['4-5'])).status, 'NO_IMPACT'));
test('scope beyond four sessions is explicitly rejected', () => { const ds = d(); const f = ds.faculty.find(f => ds.sessions.filter(s => s.facultyId === f.id).length > 4); assert.equal(recoverSchedule(ds, ds.sessions, disruption('faculty', f.id, ds.slots.map(s => s.id))).status, 'UNSUPPORTED_SCOPE'); });
test('tampered subject or missing session rejected by independent plan validation', () => { const x = disruption(), r = recoverSchedule(demo, demo.sessions, x); const p = copy(r.plans[0].sessions); p.pop(); assert.ok(validatePlan(demo, demo.sessions, p, x).length); });
test('known room-only optimum costs ten', () => { const r = recoverSchedule(demo, demo.sessions, disruption(), { roomOnly: true }); assert.equal(r.status, 'SOLVED_COMPLETE'); assert.equal(r.plans[0].cost, 10); });
test('completed search deterministic ranking', () => { const opt = { roomOnly: true, ms: 5000, nodes: 500000 }; assert.deepEqual(recoverSchedule(demo, demo.sessions, disruption(), opt).plans, recoverSchedule(demo, demo.sessions, disruption(), opt).plans); });
test('score distinguishes day and time changes', () => { const s = first(); const p = copy(demo.sessions); p[0].slotIds = s.slotIds.map(i => i.replace(/^0-/, '4-')); const result = scorePlan(demo, demo.sessions, p); assert.equal(result.dayChanges, 1); assert.equal(result.timeChanges, 0); });
test('two disrupted sessions complete within deterministic node budget', () => { const x = disruption('room', 'r1', ['0-0', '0-2']); const r = recoverSchedule(demo, demo.sessions, x, { ms: 10000, nodes: 3000 }); assert.equal(r.status, 'SOLVED_COMPLETE'); assert.equal(r.plans[0].cost, 20); for (const p of r.plans)
    assert.deepEqual(validatePlan(demo, demo.sessions, p.sessions, x), []); });
test('four-session search returns only valid complete alternatives even when limited', () => { const x = disruption('faculty', 'f1', ['0-0', '0-2', '1-0', '1-2']); const r = recoverSchedule(demo, demo.sessions, x, { ms: 10000, nodes: 10000 }); assert.equal(r.affected, 4); assert.ok(r.plans.length); for (const p of r.plans)
    assert.deepEqual(validatePlan(demo, demo.sessions, p.sessions, x), []); });
