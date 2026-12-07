import { recoverSchedule } from './domain/engine.js';
import { demo } from './infrastructure/dataset.js';
import type { Session, Disruption } from './domain/types.js';
self.onmessage = (e: MessageEvent<{
    sessions: Session[];
    disruption: Disruption;
    roomOnly: boolean;
}>) => { const { sessions, disruption, roomOnly } = e.data; self.postMessage(recoverSchedule(demo, sessions, disruption, { roomOnly })); };
