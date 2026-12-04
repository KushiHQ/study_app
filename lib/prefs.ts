// Persistent user preferences synced across Lesson Reader, Diagrams, Traces, Focus Timer, Reminders, and Settings.
import { create } from 'zustand';
import { prefs } from './storage';
import { addDays, lagosToday } from './study/srs';

const K_ANIM_SPEED = 'ks.animSpeed';
const K_STEP_SPEED = 'ks.stepSpeed';
const K_SCALE = 'ks.textScale';
const K_SOUNDS = 'ks.sounds';
const K_OLLIE = 'ks.showOllie';
const K_FOCUS_MIN = 'ks.focusMinutes';
const K_BREAK_MIN = 'ks.breakMinutes';
const K_DAILY_GOAL = 'ks.dailyGoal';
const K_REMINDER_ON = 'ks.reminderOn';
const K_REMINDER_TIME = 'ks.reminderTime';
const K_STUDY_LOG = 'ks.studyLog';

export type DailyGoal = 1 | 2 | 3;
export type ReminderTime = '07:00' | '13:00' | '18:00' | '20:00' | '21:30';

export const REMINDER_TIMES: { value: ReminderTime; label: string }[] = [
	{ value: '07:00', label: '7 AM' },
	{ value: '13:00', label: '1 PM' },
	{ value: '18:00', label: '6 PM' },
	{ value: '20:00', label: '8 PM' },
	{ value: '21:30', label: '9:30 PM' }
];

export function formatReminderTime(time: ReminderTime): string {
	return REMINDER_TIMES.find((x) => x.value === time)?.label ?? '8 PM';
}

function readDailyGoal(): DailyGoal {
	const n = Number(prefs.get(K_DAILY_GOAL));
	return n === 2 || n === 3 ? n : 1;
}
function readReminderOn(): boolean {
	return prefs.get(K_REMINDER_ON) === '1';
}
function readReminderTime(): ReminderTime {
	const raw = prefs.get(K_REMINDER_TIME);
	if (raw === '07:00' || raw === '13:00' || raw === '18:00' || raw === '20:00' || raw === '21:30') return raw;
	return '20:00';
}
function readStudyLog(): Record<string, number> {
	return prefs.getJSON<Record<string, number>>(K_STUDY_LOG) ?? {};
}
function pruneStudyLog(log: Record<string, number>): Record<string, number> {
	const cutoff = addDays(lagosToday(), -21);
	const next: Record<string, number> = {};
	for (const [k, v] of Object.entries(log)) {
		if (k >= cutoff && v > 0) next[k] = v;
	}
	return next;
}

const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export interface WeekDayDot {
	day: string;
	label: string;
	done: boolean;
	isToday: boolean;
}

/** Builds the last 7 Lagos days ending today, merging local completions with server streak state. */
export function buildWeekStrip(
	studyLog: Record<string, number>,
	streakDays: number,
	studiedToday: boolean
): WeekDayDot[] {
	const today = lagosToday();
	const inferred = new Set<string>();
	if (studiedToday) inferred.add(today);
	if (streakDays > 0) {
		const startOffset = studiedToday ? 0 : 1;
		for (let i = 0; i < Math.min(streakDays, 7); i++) {
			inferred.add(addDays(today, -(startOffset + i)));
		}
	}
	const dots: WeekDayDot[] = [];
	for (let offset = 6; offset >= 0; offset--) {
		const day = addDays(today, -offset);
		const [y, m, d] = day.split('-').map(Number);
		const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
		const done = (studyLog[day] ?? 0) > 0 || inferred.has(day);
		dots.push({
			day,
			label: WEEKDAY_LETTERS[dow] ?? '·',
			done,
			isToday: offset === 0
		});
	}
	return dots;
}

function clampStep(v: number, min: number, max: number, step: number, fallback: number): number {
	if (!Number.isFinite(v)) return fallback;
	const clamped = Math.max(min, Math.min(max, v));
	return Math.round(clamped / step) * step;
}

function readAnimSpeed(): number {
	const raw = prefs.get(K_ANIM_SPEED);
	if (raw == null) return 1;
	return clampStep(Number(raw), 0.5, 2.0, 0.25, 1);
}
function readStepSpeed(): number {
	const raw = prefs.get(K_STEP_SPEED);
	if (raw == null) return 1;
	return clampStep(Number(raw), 0.5, 2.5, 0.25, 1);
}
function readScale(): number {
	const raw = prefs.get(K_SCALE);
	if (raw == null) return 1;
	return clampStep(Number(raw), 0.9, 1.3, 0.05, 1);
}
function readSounds(): boolean {
	return prefs.get(K_SOUNDS) !== '0';
}
function readShowOllie(): boolean {
	return prefs.get(K_OLLIE) !== '0';
}
function readFocusMinutes(): number {
	const raw = prefs.get(K_FOCUS_MIN);
	if (raw == null) return 25;
	return clampStep(Number(raw), 5, 60, 5, 25);
}
function readBreakMinutes(): number {
	const raw = prefs.get(K_BREAK_MIN);
	if (raw == null) return 5;
	return clampStep(Number(raw), 1, 20, 1, 5);
}

export type AnimSpeed = number;

export const useStudyPrefs = create<{
	/** Motion speed multiplier for transitions/springs (0.5× – 2.0×). */
	animSpeed: number;
	/** Step pacing multiplier for auto-playing traces & diagrams (0.5× – 2.5×). */
	stepSpeed: number;
	textScale: number;
	sounds: boolean;
	showOllie: boolean;
	focusMinutes: number;
	breakMinutes: number;
	dailyGoal: DailyGoal;
	reminderEnabled: boolean;
	reminderTime: ReminderTime;
	studyLog: Record<string, number>;
	setAnimSpeed(v: number): void;
	setStepSpeed(v: number): void;
	setTextScale(v: number): void;
	setSounds(v: boolean): void;
	setShowOllie(v: boolean): void;
	setFocusMinutes(v: number): void;
	setBreakMinutes(v: number): void;
	setDailyGoal(v: DailyGoal): void;
	setReminderEnabled(v: boolean): void;
	setReminderTime(v: ReminderTime): void;
	recordLessonToday(): void;
}>((set, get) => ({
	animSpeed: readAnimSpeed(),
	stepSpeed: readStepSpeed(),
	textScale: readScale(),
	sounds: readSounds(),
	showOllie: readShowOllie(),
	focusMinutes: readFocusMinutes(),
	breakMinutes: readBreakMinutes(),
	dailyGoal: readDailyGoal(),
	reminderEnabled: readReminderOn(),
	reminderTime: readReminderTime(),
	studyLog: readStudyLog(),
	setAnimSpeed(v) {
		const next = clampStep(v, 0.5, 2.0, 0.25, 1);
		prefs.set(K_ANIM_SPEED, String(next));
		set({ animSpeed: next });
	},
	setStepSpeed(v) {
		const next = clampStep(v, 0.5, 2.5, 0.25, 1);
		prefs.set(K_STEP_SPEED, String(next));
		set({ stepSpeed: next });
	},
	setTextScale(v) {
		const next = clampStep(v, 0.9, 1.3, 0.05, 1);
		prefs.set(K_SCALE, String(next));
		set({ textScale: next });
	},
	setSounds(v) {
		prefs.set(K_SOUNDS, v ? '1' : '0');
		set({ sounds: v });
	},
	setShowOllie(v) {
		prefs.set(K_OLLIE, v ? '1' : '0');
		set({ showOllie: v });
	},
	setFocusMinutes(v) {
		const next = clampStep(v, 5, 60, 5, 25);
		prefs.set(K_FOCUS_MIN, String(next));
		set({ focusMinutes: next });
	},
	setBreakMinutes(v) {
		const next = clampStep(v, 1, 20, 1, 5);
		prefs.set(K_BREAK_MIN, String(next));
		set({ breakMinutes: next });
	},
	setDailyGoal(v) {
		const next: DailyGoal = v === 2 || v === 3 ? v : 1;
		prefs.set(K_DAILY_GOAL, String(next));
		set({ dailyGoal: next });
	},
	setReminderEnabled(v) {
		prefs.set(K_REMINDER_ON, v ? '1' : '0');
		set({ reminderEnabled: v });
	},
	setReminderTime(v) {
		prefs.set(K_REMINDER_TIME, v);
		set({ reminderTime: v });
	},
	recordLessonToday() {
		const today = lagosToday();
		const next = pruneStudyLog({ ...get().studyLog, [today]: (get().studyLog[today] ?? 0) + 1 });
		prefs.setJSON(K_STUDY_LOG, next);
		set({ studyLog: next });
	}
}));
