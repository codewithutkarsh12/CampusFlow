import type { Dataset, Disruption, Session, Score, Plan, Result, Status } from './types.js';
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const signature = (sessions: Session[]) => JSON.stringify(sessions.map(s => [s.id, s.facultyId, s.roomId, s.slotIds]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
export function detectAffected(sessions: Session[], d: Disruption) { return sessions.filter(s => (d.resourceType === 'faculty' ? s.facultyId : s.roomId) === d.resourceId && s.slotIds.some(i => d.slotIds.includes(i))); }
export function validateDisruption(ds: Dataset, d: Disruption): boolean { return !!d && typeof d.id === 'string' && ['faculty', 'room'].includes(d.resourceType) && Array.isArray(d.slotIds) && d.slotIds.length > 0 && new Set(d.slotIds).size === d.slotIds.length && d.slotIds.every(i => ds.slots.some(s => s.id === i)) && (d.resourceType === 'faculty' ? ds.faculty : ds.rooms).some(r => r.id === d.resourceId); }
// Full validator intentionally traverses the entire timetable, independently of solver occupancy indexes.
export function validateSchedule(ds: Dataset, sessions: Session[], d?: Disruption): string[] {
    const errors: string[] = [];
    const occupied = new Set<string>();
    const ids = new Set<string>();
    for (const s of sessions) {
        if (ids.has(s.id))
            errors.push(`Duplicate session ${s.id}`);
        ids.add(s.id);
        const f = ds.faculty.find(x => x.id === s.facultyId), r = ds.rooms.find(x => x.id === s.roomId), g = ds.groups.find(x => x.id === s.groupId), sub = ds.subjects.find(x => x.id === s.subjectId);
        if (!f || !r || !g || !sub) {
            errors.push(`Invalid reference: ${s.id}`);
            continue;
        }
        const slots = s.slotIds.map(i => ds.slots.find(t => t.id === i));
        if (slots.length !== sub.duration || slots.some((t, i) => !t || (i > 0 && (t.day !== slots[0]?.day || t.period !== (slots[0]?.period ?? 0) + i))))
            errors.push(`Invalid duration/continuity: ${s.id}`);
        if (!f.qualified.includes(sub.id) || !sub.replacementFacultyIds.includes(f.id))
            errors.push(`Faculty not eligible: ${s.id}`);
        if (r.capacity < g.count || r.type !== sub.type || sub.equipment.some(e => !r.equipment.includes(e)))
            errors.push(`Room incompatible: ${s.id}`);
        for (const i of s.slotIds) {
            if (!f.available.includes(i) || !r.available.includes(i))
                errors.push(`Unavailable resource: ${s.id}`);
            if (d && d.slotIds.includes(i) && (d.resourceType === 'faculty' ? f.id : r.id) === d.resourceId)
                errors.push(`Disrupted resource: ${s.id}`);
            for (const key of [`f:${f.id}:${i}`, `r:${r.id}:${i}`, `g:${g.id}:${i}`]) {
                if (occupied.has(key))
                    errors.push(`Overlap ${key}`);
                occupied.add(key);
            }
        }
    }
    return errors;
}
export function validatePlan(ds: Dataset, baseline: Session[], proposed: Session[], d: Disruption): string[] {
    const errors = validateSchedule(ds, proposed, d), affected = new Set(detectAffected(baseline, d).map(s => s.id));
    if (proposed.length !== baseline.length)
        errors.push('Session count changed');
    for (const old of baseline) {
        const s = proposed.find(x => x.id === old.id);
        if (!s || s.subjectId !== old.subjectId || s.groupId !== old.groupId || s.slotIds.length !== old.slotIds.length)
            errors.push(`Session identity changed: ${old.id}`);
        else if (!affected.has(old.id) && !equal(s, old))
            errors.push(`Unaffected session changed: ${old.id}`);
    }
    return errors;
}
function gaps(ds: Dataset, sessions: Session[]): Set<string> {
    const result = new Set<string>();
    for (const g of ds.groups)
        for (let day = 0; day < 5; day++) {
            const p = sessions.filter(s => s.groupId === g.id).flatMap(s => s.slotIds).map(id => ds.slots.find(t => t.id === id)).filter(t => t?.day === day).map(t => t!.period);
            if (p.length)
                for (let i = Math.min(...p); i < Math.max(...p); i++)
                    if (!p.includes(i))
                        result.add(`${g.id}:${day}:${i}`);
        }
    return result;
}
export function scorePlan(ds: Dataset, baseline: Session[], proposed: Session[]): Score {
    const score: Score = { timeChanges: 0, dayChanges: 0, facultyChanges: 0, roomChanges: 0, additionalGaps: 0, changedSessions: 0, affectedGroups: 0, cost: 0 };
    const groups = new Set<string>();
    for (const old of baseline) {
        const s = proposed.find(x => x.id === old.id);
        if (!s || equal(old, s))
            continue;
        score.changedSessions++;
        groups.add(s.groupId);
        const a = ds.slots.find(x => x.id === old.slotIds[0])!, b = ds.slots.find(x => x.id === s.slotIds[0])!;
        score.timeChanges += Number(a.period !== b.period);
        score.dayChanges += Number(a.day !== b.day);
        score.facultyChanges += Number(old.facultyId !== s.facultyId);
        score.roomChanges += Number(old.roomId !== s.roomId);
    }
    const oldGaps = gaps(ds, baseline);
    score.additionalGaps = [...gaps(ds, proposed)].filter(x => !oldGaps.has(x)).length;
    score.affectedGroups = groups.size;
    score.cost = 50 * score.timeChanges + 40 * score.dayChanges + 30 * score.facultyChanges + 10 * score.roomChanges + 5 * score.additionalGaps;
    return score;
}
const keys = (s: Session) => s.slotIds.flatMap(i => [`f:${s.facultyId}:${i}`, `r:${s.roomId}:${i}`, `g:${s.groupId}:${i}`]);
export function recoverSchedule(ds: Dataset, baseline: Session[], d: Disruption, options: {
    ms?: number;
    nodes?: number;
    roomOnly?: boolean;
} = {}): Result {
    const start = performance.now(), limit = options.nodes ?? 20000, deadline = start + (options.ms ?? 1000);
    let nodes = 0, limited = false, affected = 0;
    const plans: Plan[] = [];
    const finish = (status: Status, errors: string[] = []): Result => ({ status, plans, affected, nodes, durationMs: performance.now() - start, errors });
    const tick = () => { if (nodes >= limit || performance.now() >= deadline) {
        limited = true;
        return false;
    } nodes++; return true; };
    const errors = validateSchedule(ds, baseline);
    if (errors.length || !validateDisruption(ds, d))
        return finish('INVALID_INPUT', errors.length ? errors : ['Invalid disruption']);
    const impacted = detectAffected(baseline, d);
    affected = impacted.length;
    if (!affected)
        return finish('NO_IMPACT');
    if (affected > 4)
        return finish('UNSUPPORTED_SCOPE');
    const impactedIds = new Set(impacted.map(s => s.id));
    const occupied = new Set(baseline.filter(s => !impactedIds.has(s.id)).flatMap(keys));
    const candidates = new Map<string, Session[]>();
    const baseCosts = new Map<Session, number>();
    // The assignment-only cost is a lower bound: new gap penalties are nonnegative.
    const assignmentCost = (old: Session, s: Session) => { const p = ds.slots.find(t => t.id === s.slotIds[0])!, o = ds.slots.find(t => t.id === old.slotIds[0])!; return 50 * Number(p.period !== o.period) + 40 * Number(p.day !== o.day) + 30 * Number(s.facultyId !== old.facultyId) + 10 * Number(s.roomId !== old.roomId); };
    for (const old of impacted) {
        const sub = ds.subjects.find(x => x.id === old.subjectId)!, g = ds.groups.find(x => x.id === old.groupId)!;
        const list: Session[] = [];
        const starts = options.roomOnly ? ds.slots.filter(s => s.id === old.slotIds[0]) : ds.slots;
        const teachers = ds.faculty.filter(f => f.qualified.includes(sub.id) && sub.replacementFacultyIds.includes(f.id) && (!options.roomOnly || f.id === old.facultyId));
        const rooms = ds.rooms.filter(r => r.capacity >= g.count && r.type === sub.type && sub.equipment.every(e => r.equipment.includes(e)));
        for (const st of starts) {
            const slotIds = Array.from({ length: sub.duration }, (_, i) => ds.slots.find(t => t.day === st.day && t.period === st.period + i)?.id);
            if (slotIds.some(i => !i))
                continue;
            const ids = slotIds as string[];
            for (const f of teachers)
                for (const r of rooms) {
                    if (!tick())
                        return finish('SEARCH_LIMIT_REACHED');
                    if (ids.some(i => !f.available.includes(i) || !r.available.includes(i) || d.slotIds.includes(i) && (d.resourceType === 'faculty' ? f.id : r.id) === d.resourceId))
                        continue;
                    const s = { ...old, facultyId: f.id, roomId: r.id, slotIds: ids };
                    if (keys(s).some(k => occupied.has(k)))
                        continue;
                    list.push(s);
                    baseCosts.set(s, assignmentCost(old, s));
                }
        }
        list.sort((a, b) => baseCosts.get(a)! - baseCosts.get(b)! || signature([a]).localeCompare(signature([b])));
        if (!list.length)
            return finish('INFEASIBLE');
        candidates.set(old.id, list);
    }
    const ordered = [...impacted].sort((a, b) => candidates.get(a.id)!.length - candidates.get(b.id)!.length || a.id.localeCompare(b.id));
    const selected = new Map<string, Session>();
    const remainingMin = Array(ordered.length + 1).fill(0) as number[];
    for (let i = ordered.length - 1; i >= 0; i--)
        remainingMin[i] = remainingMin[i + 1] + baseCosts.get(candidates.get(ordered[i].id)![0])!;
    // Prune only strictly worse costs so equal-cost tie-breaking is still exact.
    function search(depth: number, partialCost: number) {
        if (!tick())
            return;
        if (plans.length === 3 && partialCost + remainingMin[depth] > plans[2].cost)
            return;
        if (depth === ordered.length) {
            const sessions = baseline.map(s => selected.get(s.id) ?? s);
            if (validatePlan(ds, baseline, sessions, d).length)
                return;
            const sig = signature(sessions);
            if (plans.some(p => p.signature === sig))
                return;
            const score = scorePlan(ds, baseline, sessions);
            plans.push({ sessions: structuredClone(sessions), cost: score.cost, score, signature: sig });
            plans.sort((a, b) => a.cost - b.cost || a.score.changedSessions - b.score.changedSessions || a.score.affectedGroups - b.score.affectedGroups || a.signature.localeCompare(b.signature));
            if (plans.length > 3)
                plans.pop();
            return;
        }
        for (const s of candidates.get(ordered[depth].id)!) {
            if (!tick())
                return;
            const k = keys(s);
            if (k.some(i => occupied.has(i)))
                continue;
            k.forEach(i => occupied.add(i));
            selected.set(s.id, s);
            search(depth + 1, partialCost + baseCosts.get(s)!);
            selected.delete(s.id);
            k.forEach(i => occupied.delete(i));
            if (limited)
                return;
        }
    }
    search(0, 0);
    return finish(limited ? (plans.length ? 'SOLVED_LIMITED' : 'SEARCH_LIMIT_REACHED') : (plans.length ? 'SOLVED_COMPLETE' : 'INFEASIBLE'));
}
