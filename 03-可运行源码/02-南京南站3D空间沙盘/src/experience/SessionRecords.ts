import {createContext} from 'react';
import type {TeachingRecord} from './teachingRecord';
export const SessionRecordsContext = createContext<{
  roundId: string;
  notes: Record<string, string>;
  setNote: (id: string, note: string) => void;
  record: (id: string, record: TeachingRecord) => void;
} | null>(null);
