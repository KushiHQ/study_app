// Smart local study reminders via expo-notifications.
// Schedules up to 7 individual daily Date triggers instead of a repeating trigger
// so finishing a lesson today immediately cancels tonight's reminder without touching tomorrow's.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { prefs } from './storage';
import { useStudyPrefs, type ReminderTime } from './prefs';
import { askForNotifications } from './services';

const K_IDS = 'ks.reminderIds';
const CHANNEL_ID = 'study-reminders';

export interface ReminderContext {
	studiedToday: boolean;
	streakDays?: number;
	courseCode?: string | null;
}

function parseTime(t: ReminderTime): { hour: number; minute: number } {
	const [h, m] = t.split(':').map(Number);
	return { hour: Number.isFinite(h) ? h : 20, minute: Number.isFinite(m) ? m : 0 };
}

async function ensureChannel() {
	if (Platform.OS !== 'android') return;
	await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
		name: 'Study reminders',
		importance: Notifications.AndroidImportance.DEFAULT
	}).catch(() => {});
}

export async function cancelSmartReminders(): Promise<void> {
	if (Platform.OS === 'web') return;
	const ids = prefs.getJSON<string[]>(K_IDS) ?? [];
	for (const id of ids) {
		await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
	}
	prefs.setJSON(K_IDS, []);
}

function buildCopy(dayOffset: number, ctx: ReminderContext): { title: string; body: string } {
	const course = ctx.courseCode?.trim();
	const streak = ctx.streakDays ?? 0;

	if (dayOffset === 0 && streak > 0) {
		return {
			title: `Keep your ${streak}-day streak alive`,
			body: course
				? `One 8-minute lesson in ${course} keeps the chain going.`
				: 'Finish one quick lesson today to keep your streak going.'
		};
	}
	if (dayOffset === 0) {
		return {
			title: 'Ready for one quiet lesson?',
			body: course
				? `8 minutes in ${course} chips away at exam week.`
				: 'Open Kushi Study for one short lesson before bed.'
		};
	}
	const variants = [
		{
			title: 'Your 8-minute study check-in',
			body: course
				? `Pick up ${course} right where you left off — no cramming needed.`
				: 'Steady beats cramming — knock out one lesson today.'
		},
		{
			title: 'Ollie saved your spot',
			body: course
				? `One short lesson in ${course} keeps you ahead of exams.`
				: 'Even one quiet lesson a day builds real exam memory.'
		},
		{
			title: 'Time for a quick win',
			body: course
				? `Finish today’s ${course} lesson in under 10 minutes.`
				: 'Hit your daily lesson goal in under 10 minutes.'
		}
	];
	return variants[(dayOffset - 1) % variants.length];
}

/**
 * Re-syncs the next 7 local reminders based on current preferences and whether
 * the student has already studied today. Safe to call repeatedly.
 */
export async function syncSmartReminders(ctx: ReminderContext): Promise<void> {
	if (Platform.OS === 'web') return;
	const { reminderEnabled, reminderTime } = useStudyPrefs.getState();
	await cancelSmartReminders();
	if (!reminderEnabled) return;

	const perm = await Notifications.getPermissionsAsync().catch(() => null);
	if (!perm?.granted) return;

	await ensureChannel();
	const { hour, minute } = parseTime(reminderTime);
	const now = new Date();
	const startOffset = ctx.studiedToday ? 1 : 0;
	const scheduled: string[] = [];

	for (let offset = startOffset; offset < startOffset + 7; offset++) {
		const fireAt = new Date(now);
		fireAt.setDate(now.getDate() + offset);
		fireAt.setHours(hour, minute, 0, 0);
		if (fireAt.getTime() <= now.getTime() + 60_000) continue;

		const { title, body } = buildCopy(offset, ctx);
		try {
			const id = await Notifications.scheduleNotificationAsync({
				content: {
					title,
					body,
					sound: false,
					...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {})
				},
				trigger: {
					type: Notifications.SchedulableTriggerInputTypes.DATE,
					date: fireAt
				}
			});
			scheduled.push(id);
		} catch {
			/* ignore scheduling failure on simulator/restricted device */
		}
	}
	prefs.setJSON(K_IDS, scheduled);
}

/** Enables smart reminders (asking OS permission politely) and schedules immediately. */
export async function enableSmartReminders(
	time: ReminderTime | undefined,
	ctx: ReminderContext
): Promise<boolean> {
	const granted = await askForNotifications();
	if (!granted) {
		useStudyPrefs.getState().setReminderEnabled(false);
		return false;
	}
	if (time) useStudyPrefs.getState().setReminderTime(time);
	useStudyPrefs.getState().setReminderEnabled(true);
	await syncSmartReminders(ctx);
	return true;
}

export async function disableSmartReminders(): Promise<void> {
	useStudyPrefs.getState().setReminderEnabled(false);
	await cancelSmartReminders();
}
