import type { Dataset, Session, Slot } from '../domain/types.js';
const times = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00'];
const slots: Slot[] = Array.from({ length: 5 }, (_, day) => Array.from({ length: 6 }, (_, period) => ({ id: `${day}-${period}`, day, period, start: times[period], end: times[period + 1] }))).flat();
const available = slots.map(s => s.id);
const names = ['Software Engineering', 'Database Systems', 'Web Development', 'Computer Networks', 'Applied Mathematics', 'Programming'];
const groups = names.map((_, i) => ({ id: `g${i + 1}`, name: `${['BCA', 'BCA', 'BBA', 'CS', 'IT', 'CS'][i]} ${['I-A', 'I-B', 'II-A', 'II-B', 'III-A', 'III-B'][i]}`, count: 40 + i * 3 }));
const subjects = names.flatMap((name, i) => [{ id: `s${i + 1}`, name, type: 'theory' as const, equipment: [], duration: 1, replacementFacultyIds: [`f${i + 1}`, `f${i + 7}`] }, { id: `l${i + 1}`, name: `${name} Lab`, type: 'lab' as const, equipment: ['computers'], duration: 2, replacementFacultyIds: [`f${i + 1}`, `f${i + 7}`] }]);
const faculty = Array.from({ length: 12 }, (_, i) => ({ id: `f${i + 1}`, name: `Faculty ${String(i + 1).padStart(2, '0')}`, qualified: [`s${i % 6 + 1}`, `l${i % 6 + 1}`], available: [...available] }));
const rooms = Array.from({ length: 10 }, (_, i) => ({ id: `r${i + 1}`, name: i < 7 ? `Room ${201 + i}` : `Lab ${String.fromCharCode(65 + i - 7)}`, type: i < 7 ? 'theory' as const : 'lab' as const, capacity: 70, equipment: i < 7 ? [] : ['computers'], available: [...available] }));
const sessions: Session[] = [];
for (let day = 0; day < 5; day++)
    for (let g = 0; g < 6; g++)
        for (let n = 0; n < 2; n++) {
            const lab = day === 2 && n === 1;
            const p = lab ? (g % 3) * 2 : day === 2 ? (g % 3 === 0 ? 2 : 0) : n * 2;
            sessions.push({ id: `session-${day}-${g}-${n}`, subjectId: `${lab ? 'l' : 's'}${g + 1}`, facultyId: `f${g + 1}`, roomId: `r${lab ? 8 + Math.floor(g / 3) : g + 1}`, groupId: `g${g + 1}`, slotIds: lab ? [`${day}-${p}`, `${day}-${p + 1}`] : [`${day}-${p}`] });
        }
export const demo: Dataset = { slots, faculty, rooms, groups, subjects, sessions };
