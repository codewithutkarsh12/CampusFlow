import { demo } from './infrastructure/dataset.js';
import { detectAffected, validateSchedule } from './domain/engine.js';
import { initialState, beginDisruption, applyPlan, undo, reset, restore, serialize } from './application/state.js';
import type { Disruption, Result, Session } from './domain/types.js';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls)
    e.className = cls; return e; };
const set = (id: string, text: unknown) => { $(id).textContent = String(text); };
const select = (id: string) => $<HTMLSelectElement>(id);
const button = (id: string) => $<HTMLButtonElement>(id);
const storageKey = 'campusflow-state-v1';
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
let state = initialState(demo), result: Result | null = null, resultRevision = -1, selected = 0, busy = false, worker: Worker | null = null, storageInvalid = false;
try {
    const raw = localStorage.getItem(storageKey);
    if (raw)
        state = restore(demo, raw);
}
catch {
    storageInvalid = true;
}
function status(text: string, error = false) { set('status', text); $('status').className = 'notice' + (error ? ' error' : ''); }
function save() { try {
    localStorage.setItem(storageKey, serialize(state));
    return true;
}
catch {
    status('Storage unavailable. Changes are only in this tab.', true);
    return false;
} }
function options(id: string, items: {
    id: string;
    name: string;
}[], all = false) { const s = select(id), old = s.value; s.replaceChildren(); if (all)
    s.append(new Option('All', '')); for (const i of items)
    s.append(new Option(i.name, i.id)); if (Array.from(s.options).some(o => o.value === old))
    s.value = old; }
function resources() { options('resource', select('type').value === 'faculty' ? demo.faculty : demo.rooms); preview(); }
function draft(): Disruption { return { id: `scenario-${state.revision + 1}`, resourceType: select('type').value as Disruption['resourceType'], resourceId: select('resource').value, slotIds: Array.from(document.querySelectorAll<HTMLInputElement>('#periods input:checked')).map(x => `${select('day').value}-${x.value}`) }; }
function preview() { const d = state.disruption ?? draft(); const n = detectAffected(state.sessions, d).length; set('preview', state.phase === 'applied' ? 'Plan applied. Reset to start a new scenario.' : `${n} affected session${n === 1 ? '' : 's'}${n > 4 ? ' · exceeds supported scope (4)' : ''}`); }
function assignment(s: Session) { const slot = demo.slots.find(x => x.id === s.slotIds[0])!, last = demo.slots.find(x => x.id === s.slotIds.at(-1))!; return `${days[slot.day]}, ${slot.start}–${last.end} · ${demo.rooms.find(x => x.id === s.roomId)!.name} · ${demo.faculty.find(x => x.id === s.facultyId)!.name}`; }
const subject = (s: Session) => demo.subjects.find(x => x.id === s.subjectId)!.name;
function renderCalendar() { const container = $('calendar'); container.replaceChildren(); const active = state.disruption ? new Set(detectAffected(state.sessions, state.disruption).map(s => s.id)) : new Set<string>(); for (let day = 0; day < 5; day++) {
    const col = el('div', '', 'day-col');
    col.append(el('h3', days[day]));
    const sessions = state.sessions.filter(s => s.slotIds[0].startsWith(`${day}-`) && (!select('group-filter').value || s.groupId === select('group-filter').value) && (!select('faculty-filter').value || s.facultyId === select('faculty-filter').value) && (!select('room-filter').value || s.roomId === select('room-filter').value)).sort((a, b) => a.slotIds[0].localeCompare(b.slotIds[0]) || a.id.localeCompare(b.id));
    if (!sessions.length)
        col.append(el('p', 'No sessions', 'empty'));
    for (const s of sessions) {
        const changed = state.previous?.some(p => p.id === s.id && JSON.stringify(p) !== JSON.stringify(s));
        const card = el('article', '', 'session-card' + (active.has(s.id) ? ' disrupted' : changed ? ' recovered' : ''));
        const st = demo.slots.find(t => t.id === s.slotIds[0])!, en = demo.slots.find(t => t.id === s.slotIds.at(-1))!;
        card.append(el('small', `${st.start}–${en.end}`), el('strong', subject(s)), el('span', demo.rooms.find(r => r.id === s.roomId)!.name), el('span', demo.groups.find(g => g.id === s.groupId)!.name), el('span', active.has(s.id) ? 'Disrupted' : changed ? 'Recovered' : demo.faculty.find(f => f.id === s.facultyId)!.name, 'tag'));
        col.append(card);
    }
    container.append(col);
} }
function renderPlans() { const c = $('comparison'), plans = $('plans'), diff = $('diff'); plans.replaceChildren(); diff.replaceChildren(); c.hidden = !result?.plans.length || state.phase !== 'pending'; if (c.hidden || !result)
    return; set('search-summary', `${result.plans.length} valid alternatives · ${result.durationMs.toFixed(1)} ms · ${result.nodes} search steps · ${result.status === 'SOLVED_COMPLETE' ? 'Complete search within scope' : 'Search limited; optimality not guaranteed'}`); result.plans.forEach((p, i) => { const box = el('article', '', 'plan' + (i === selected ? ' selected' : '')); box.append(el('span', i === 0 ? 'Lowest cost found' : `Alternative ${i + 1}`, 'eyebrow green'), el('h3', `${p.score.changedSessions} changed session(s)`), el('strong', String(p.cost), 'cost'), el('span', ' cost points'), el('p', `${p.score.roomChanges} room · ${p.score.facultyChanges} faculty · ${p.score.timeChanges} time · ${p.score.dayChanges} day · ${p.score.additionalGaps} new gap(s)`)); const b = el('button', i === selected ? 'Selected plan' : 'Review plan', 'secondary'); b.type = 'button'; b.setAttribute('aria-pressed', String(i === selected)); b.onclick = () => { selected = i; renderPlans(); }; box.append(b); plans.append(box); }); const p = result.plans[selected]; diff.append(el('h3', 'Selected plan — before and after'), el('p', 'Complete recovery · 0 hard-constraint violations in this proposed schedule.', 'preview')); for (const old of state.sessions) {
    const next = p.sessions.find(s => s.id === old.id)!;
    if (JSON.stringify(next) === JSON.stringify(old))
        continue;
    const change = el('article', '', 'change');
    change.append(el('h3', subject(old)));
    const grid = el('div', '', 'change-grid');
    grid.append(el('div', 'Before: ' + assignment(old), 'before'), el('div', 'After: ' + assignment(next), 'after'));
    const reason = `The previous assignment uses the disrupted resource. The new assignment meets faculty eligibility, availability, room capacity, equipment and non-overlap constraints.`;
    change.append(grid, el('p', reason));
    diff.append(change);
} const apply = el('button', 'Apply selected plan', 'primary'); apply.id = 'apply'; apply.onclick = () => { try {
    state = applyPlan(demo, state, p, resultRevision, state.disruption!.id);
    result = null;
    status('Recovery applied. All hard constraints satisfied.');
    save();
    render();
}
catch (e) {
    status(String(e), true);
} }; diff.append(apply); }
function render() { set('session-count', state.sessions.length); set('faculty-count', demo.faculty.length); const count = state.disruption ? detectAffected(state.sessions, state.disruption).length : 0; set('impacted-count', count); set('impact-label', state.phase === 'applied' ? 'Recovery applied' : state.disruption ? 'Current disruption' : 'No active scenario'); set('conflict-count', validateSchedule(demo, state.sessions, state.disruption ?? undefined).length); set('conflict-label', 'Current validation violations'); const frozen = state.phase !== 'ready' || busy || storageInvalid; for (const id of ['type', 'resource', 'day'])
    select(id).disabled = frozen; document.querySelectorAll<HTMLInputElement>('#periods input').forEach(i => i.disabled = frozen); $<HTMLInputElement>('room-only').disabled = busy || state.phase === 'applied' || storageInvalid; button('generate').disabled = busy || state.phase === 'applied' || storageInvalid; button('generate').textContent = busy ? 'Searching valid assignments…' : state.phase === 'pending' ? 'Regenerate recovery plans' : 'Generate recovery plans →'; button('undo').hidden = state.phase !== 'applied'; preview(); renderCalendar(); renderPlans(); const h = $('history-list'); h.replaceChildren(); if (!state.history.length)
    h.append(el('p', 'No recovery applied in this scenario yet.', 'muted')); for (const entry of state.history) {
    const row = el('div', '', 'resource-row');
    row.append(el('span', `${entry.changes} recovered session(s)`), el('span', `${entry.cost} cost points`));
    h.append(row);
} }
function stopWorker() { worker?.terminate(); worker = null; busy = false; }
function generate(e: SubmitEvent) { e.preventDefault(); if (busy || storageInvalid)
    return; try {
    if (state.phase === 'ready') {
        const d = draft();
        if (!d.slotIds.length) {
            status('Choose at least one affected period.', true);
            return;
        }
        state = beginDisruption(state, demo, d);
        save();
    }
    if (state.phase !== 'pending' || !state.disruption)
        return;
    result = null;
    resultRevision = state.revision;
    selected = 0;
    busy = true;
    status('Searching compatible faculty, rooms and time slots…');
    render();
    const rev = state.revision;
    const currentWorker = new Worker('solver.worker.js', { type: 'module' });
    worker = currentWorker;
    currentWorker.onmessage = (event: MessageEvent<Result>) => { if (worker !== currentWorker || rev !== state.revision)
        return; stopWorker(); result = event.data; const messages: Record<Result['status'], string> = { SOLVED_COMPLETE: 'Valid recovery plans found. Review and apply an option.', SOLVED_LIMITED: 'Valid plans found before search limit; optimality is not guaranteed.', INFEASIBLE: 'No valid plan exists within the supported search scope.', SEARCH_LIMIT_REACHED: 'Search limit reached. No valid plan found yet.', INVALID_INPUT: 'Invalid input. Reset and try again.', UNSUPPORTED_SCOPE: 'More than four sessions affected. Reset and select a smaller disruption.', NO_IMPACT: 'No sessions affected. Reset to try another disruption.' }; status(messages[result.status], !result.plans.length && result.status !== 'NO_IMPACT'); render(); if (result.plans.length)
        $('comparison').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' }); };
    currentWorker.onerror = () => { if (worker !== currentWorker)
        return; stopWorker(); status('Recovery worker failed. Reset or try again.', true); render(); };
    currentWorker.postMessage({ sessions: state.sessions, disruption: state.disruption, roomOnly: $<HTMLInputElement>('room-only').checked });
}
catch (err) {
    stopWorker();
    status(String(err), true);
    render();
} }
function syncForm() { if (!state.disruption)
    return; select('type').value = state.disruption.resourceType; resources(); select('resource').value = state.disruption.resourceId; select('day').value = state.disruption.slotIds[0].split('-')[0]; document.querySelectorAll<HTMLInputElement>('#periods input').forEach(i => i.checked = state.disruption!.slotIds.includes(`${select('day').value}-${i.value}`)); }
options('group-filter', demo.groups, true);
select('group-filter').value = 'g1';
options('faculty-filter', demo.faculty, true);
options('room-filter', demo.rooms, true);
options('day', days.map((name, i) => ({ id: String(i), name })));
for (const s of demo.slots.filter(x => x.day === 0)) {
    const label = el('label'), input = document.createElement('input');
    input.type = 'checkbox';
    input.value = String(s.period);
    input.checked = s.period === 0;
    input.setAttribute('aria-label', `${s.start} to ${s.end}`);
    label.append(input, el('span', `${s.start}–${s.end}`));
    $('periods').append(label);
}
resources();
syncForm();
for (const id of ['group-filter', 'faculty-filter', 'room-filter'])
    select(id).addEventListener('change', renderCalendar);
select('type').onchange = resources;
select('resource').onchange = preview;
select('day').onchange = preview;
$('periods').onchange = preview;
$('disruption-form').addEventListener('submit', generate as EventListener);
button('undo').onclick = () => { try {
    state = undo(state);
    result = null;
    if (save())
        status('Undo restored the original timetable. The disruption remains pending.');
    render();
}
catch (e) {
    status(String(e), true);
} };
button('reset').onclick = () => { stopWorker(); state = reset(demo, state); storageInvalid = false; result = null; if (save())
    status('Synthetic baseline restored.'); render(); };
window.addEventListener('storage', e => { if (e.key !== storageKey && e.key !== null)
    return; stopWorker(); result = null; try {
    state = e.newValue ? restore(demo, e.newValue) : initialState(demo);
    syncForm();
    status('Another tab updated the demo. Local plans invalidated.');
    storageInvalid = false;
}
catch {
    storageInvalid = true;
    status('Saved data changed unexpectedly. Reset required.', true);
} render(); });
const directory = $('resource-list');
for (const item of [{ name: 'Faculty', value: `${demo.faculty.length} teaching staff` }, { name: 'Classrooms', value: String(demo.rooms.filter(r => r.type === 'theory').length) }, { name: 'Laboratories', value: String(demo.rooms.filter(r => r.type === 'lab').length) }, { name: 'Student groups', value: String(demo.groups.length) }, { name: 'Subjects', value: String(demo.subjects.length) }]) {
    const row = el('div', '', 'resource-row');
    row.append(el('span', item.name), el('span', item.value));
    directory.append(row);
}
if (storageInvalid)
    status('Saved data is invalid. Select Reset demo to restore it.', true);
render();
