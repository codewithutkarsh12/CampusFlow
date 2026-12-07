import type { Dataset, Disruption, Session, Plan } from '../domain/types.js';
import { validateDisruption, validatePlan, validateSchedule, scorePlan } from '../domain/engine.js';
export type State = {
    schema: 1;
    revision: number;
    phase: 'ready' | 'pending' | 'applied';
    sessions: Session[];
    disruption: Disruption | null;
    previous: Session[] | null;
    history: {
        id: string;
        cost: number;
        changes: number;
    }[];
};
export const initialState = (ds: Dataset): State => ({ schema: 1, revision: 0, phase: 'ready', sessions: structuredClone(ds.sessions), disruption: null, previous: null, history: [] });
export function beginDisruption(s: State, ds: Dataset, d: Disruption): State { if (s.phase !== 'ready')
    throw Error('Reset the current scenario before creating another.'); if (!validateDisruption(ds, d))
    throw Error('Invalid disruption'); return { ...s, revision: s.revision + 1, phase: 'pending', disruption: structuredClone(d) }; }
export function applyPlan(ds: Dataset, s: State, p: Plan, revision: number, id: string): State { if (s.revision !== revision || s.disruption?.id !== id || s.phase !== 'pending')
    throw Error('Stale recovery plan. Generate again.'); const errors = validatePlan(ds, s.sessions, p.sessions, s.disruption); if (errors.length)
    throw Error('Invalid recovery plan: ' + errors[0]); const score = scorePlan(ds, s.sessions, p.sessions); return { ...s, revision: s.revision + 1, phase: 'applied', previous: structuredClone(s.sessions), sessions: structuredClone(p.sessions), history: [...s.history, { id, cost: score.cost, changes: score.changedSessions }] }; }
export function undo(s: State): State { if (s.phase !== 'applied' || !s.previous)
    throw Error('No applied plan to undo'); return { ...s, revision: s.revision + 1, phase: 'pending', sessions: s.previous, previous: null, history: s.history.slice(0, -1) }; }
export function reset(ds: Dataset, s: State): State { return { ...initialState(ds), revision: s.revision + 1 }; }
export const serialize = (s: State) => JSON.stringify(s);
export function restore(ds: Dataset, raw: string): State {
    if (raw.length > 250000)
        throw Error('Stored data too large');
    const s = JSON.parse(raw) as State;
    const invalid = () => { throw Error('Invalid saved state'); };
    if (!s || s.schema !== 1 || !Number.isSafeInteger(s.revision) || s.revision < 0 || s.revision >= Number.MAX_SAFE_INTEGER - 2 || !['ready', 'pending', 'applied'].includes(s.phase) || !Array.isArray(s.sessions) || s.sessions.length !== ds.sessions.length || !Array.isArray(s.history) || s.history.length > 1)
        invalid();
    const shape = (a: unknown): a is Session[] => Array.isArray(a) && a.length === ds.sessions.length && a.every(x => x && ['id', 'subjectId', 'facultyId', 'roomId', 'groupId'].every(k => typeof x[k] === 'string') && Array.isArray(x.slotIds) && x.slotIds.every((i: unknown) => typeof i === 'string'));
    if (!shape(s.sessions) || validateSchedule(ds, s.sessions).length)
        invalid();
    if (s.phase === 'ready') {
        if (s.disruption !== null || s.previous !== null || s.history.length || JSON.stringify(s.sessions) !== JSON.stringify(ds.sessions))
            invalid();
    }
    else {
        if (!s.disruption || !validateDisruption(ds, s.disruption))
            invalid();
        if (s.phase === 'pending') {
            if (s.previous !== null || s.history.length || JSON.stringify(s.sessions) !== JSON.stringify(ds.sessions))
                invalid();
        }
        else {
            if (!shape(s.previous) || JSON.stringify(s.previous) !== JSON.stringify(ds.sessions) || validatePlan(ds, ds.sessions, s.sessions, s.disruption!).length || s.history.length !== 1)
                invalid();
            const score = scorePlan(ds, ds.sessions, s.sessions);
            const h = s.history[0];
            if (!h || h.id !== s.disruption!.id || h.cost !== score.cost || h.changes !== score.changedSessions)
                invalid();
        }
    }
    return s;
}
