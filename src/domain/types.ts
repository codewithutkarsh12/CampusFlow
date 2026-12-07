export type Slot = {
    id: string;
    day: number;
    period: number;
    start: string;
    end: string;
};
export type Faculty = {
    id: string;
    name: string;
    qualified: string[];
    available: string[];
};
export type Room = {
    id: string;
    name: string;
    type: 'theory' | 'lab';
    capacity: number;
    equipment: string[];
    available: string[];
};
export type Group = {
    id: string;
    name: string;
    count: number;
};
export type Subject = {
    id: string;
    name: string;
    type: Room['type'];
    equipment: string[];
    duration: number;
    replacementFacultyIds: string[];
};
export type Session = {
    id: string;
    subjectId: string;
    facultyId: string;
    roomId: string;
    groupId: string;
    slotIds: string[];
};
export type Dataset = {
    faculty: Faculty[];
    rooms: Room[];
    groups: Group[];
    subjects: Subject[];
    slots: Slot[];
    sessions: Session[];
};
export type Disruption = {
    id: string;
    resourceType: 'faculty' | 'room';
    resourceId: string;
    slotIds: string[];
};
export type Score = {
    timeChanges: number;
    dayChanges: number;
    facultyChanges: number;
    roomChanges: number;
    additionalGaps: number;
    changedSessions: number;
    affectedGroups: number;
    cost: number;
};
export type Plan = {
    sessions: Session[];
    cost: number;
    score: Score;
    signature: string;
};
export type Status = 'SOLVED_COMPLETE' | 'SOLVED_LIMITED' | 'INFEASIBLE' | 'SEARCH_LIMIT_REACHED' | 'INVALID_INPUT' | 'UNSUPPORTED_SCOPE' | 'NO_IMPACT';
export type Result = {
    status: Status;
    plans: Plan[];
    affected: number;
    nodes: number;
    durationMs: number;
    errors: string[];
};
