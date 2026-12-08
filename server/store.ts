import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AppState, createSeedState } from './study-logic';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, 'data.json');

function isValidState(parsed: unknown): parsed is AppState {
  if (!parsed || typeof parsed !== 'object') return false;
  const obj = parsed as Record<string, unknown>;
  return Array.isArray(obj.goals);
}

export function loadState(): AppState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (isValidState(parsed)) {
        return {
          goals: parsed.goals || [],
          activePlan: parsed.activePlan ?? null,
          focusSessions: Array.isArray(parsed.focusSessions) ? parsed.focusSessions : [],
          quizzes: Array.isArray(parsed.quizzes) ? parsed.quizzes : [],
        };
      }
    }
  } catch (err) {
    console.warn('Could not read server/data.json, re-seeding initial study data:', (err as Error).message);
  }

  const seeded = createSeedState();
  saveState(seeded);
  return seeded;
}

export function saveState(state: AppState): void {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tempFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tempFile, DATA_FILE);
}

export function updateState<T>(mutator: (state: AppState) => T): { state: AppState; result: T } {
  const state = loadState();
  const result = mutator(state);
  saveState(state);
  return { state, result };
}
