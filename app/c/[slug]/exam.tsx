// University-style timed mock exam with OpenRouter Decision-model rubric marking,
// unit/lesson strength diagnostics with direct lesson links, and permanent attempt history.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, Check, Clock } from 'lucide-react-native';
import { COURSE, MOCK_EXAM_ATTEMPT, MOCK_EXAM_HISTORY, START_MOCK_EXAM, SUBMIT_MOCK_EXAM } from '../../../lib/api/queries';
import type { CourseOutline } from '../../../lib/api/types';
import { errorCode, errorText, gql } from '../../../lib/api/client';
import { lessonHref } from '../../../lib/nav';
import { shortDate } from '../../../lib/study/ids';
import { alpha, fonts, radius, useTheme, useTint } from '../../../lib/theme';
import { Button, Card, ErrorBox, Eyebrow, Loading, Meter, Press, T, TopGlow, hair } from '../../../components/ui';
import { TopBar } from '../../../components/TopBar';

interface StrengthEntry {
	id: string;
	title: string;
	unitTitle?: string;
	earned: number;
	possible: number;
	pct: number;
	level: 'strong' | 'shaky' | 'weak';
}
interface AttemptSummary {
	id: string;
	mode: string;
	elapsedSeconds: number;
	score: number;
	maxScore: number;
	pct: number;
	grade: string;
	strength: { units: StrengthEntry[]; lessons: StrengthEntry[] };
	graderModel: string;
	createdAt: string;
}
interface GradedPart {
	partId: string;
	questionNumber: number;
	label: string;
	prompt: string;
	studentAnswer: string;
	modelAnswer: string;
	lessonId: string;
	lessonTitle: string;
	earned: number;
	maxMarks: number;
	rubricResults: { id: string; text: string; marks: number; earned: number; status: 'credited' | 'partial' | 'missed' }[];
}
interface AttemptDetail extends AttemptSummary {
	gradedParts: GradedPart[];
}
interface ExamPaper {
	id: string;
	title: string;
	instructions: string;
	durationMinutes: number;
	requiredCount: number;
	maxScore: number;
	questions: {
		number: number;
		title: string;
		totalMarks: number;
		parts: { id: string; label: string; prompt: string; marks: number; unitTitle: string; lessonId: string; lessonTitle: string }[];
	}[];
}

function fmtClock(sec: number): string {
	const s = Math.max(0, Math.floor(sec));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = s % 60;
	const p = (n: number) => String(n).padStart(2, '0');
	return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}

export default function MockExamScreen() {
	const { slug } = useLocalSearchParams<{ slug: string }>();
	const t = useTheme();
	const hue = useTint(slug);
	const router = useRouter();
	const insets = useSafeAreaInsets();

	const [{ data: cd }] = useQuery<{ course: CourseOutline }>({ query: COURSE, variables: { slug, signedIn: true, preview: null } });
	const [{ data: hd, fetching, error }, refetchHistory] = useQuery<{ mockExamHistory: AttemptSummary[] }>({
		query: MOCK_EXAM_HISTORY,
		variables: { slug },
		requestPolicy: 'cache-and-network'
	});

	const [mode, setMode] = useState<'standard' | 'quick'>('standard');
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState('');
	const [paper, setPaper] = useState<ExamPaper | null>(null);
	const [attempt, setAttempt] = useState<AttemptDetail | null>(null);
	const [selected, setSelected] = useState<number[]>([]);
	const [activeQ, setActiveQ] = useState(1);
	const [answers, setAnswers] = useState<Record<string, string>>({});
	const [remainingSec, setRemainingSec] = useState(0);
	const [showModel, setShowModel] = useState<Record<string, boolean>>({});
	const startedAt = useRef(0);
	const submittingRef = useRef(false);

	useEffect(() => {
		if (!paper) return;
		const id = setInterval(() => {
			setRemainingSec((s) => {
				if (s <= 1) {
					clearInterval(id);
					void handleSubmit(true);
					return 0;
				}
				return s - 1;
			});
		}, 1000);
		return () => clearInterval(id);
	}, [paper?.id]);

	const startExam = async (forceNew = false) => {
		setBusy(true);
		setErr('');
		try {
			const res = await gql<{ startMockExam: ExamPaper }>(START_MOCK_EXAM, { slug, mode, forceNew });
			const p = res.startMockExam;
			setPaper(p);
			setAttempt(null);
			setSelected(p.questions.slice(0, p.requiredCount).map((q) => q.number));
			setActiveQ(p.questions[0]?.number ?? 1);
			setAnswers({});
			setRemainingSec(p.durationMinutes * 60);
			startedAt.current = Date.now();
		} catch (e) {
			setErr(errorText(e));
		} finally {
			setBusy(false);
		}
	};

	const openPastAttempt = async (id: string) => {
		setBusy(true);
		setErr('');
		try {
			const res = await gql<{ mockExamAttempt: AttemptDetail | null }>(MOCK_EXAM_ATTEMPT, { id });
			if (res.mockExamAttempt) setAttempt(res.mockExamAttempt);
		} catch (e) {
			setErr(errorText(e));
		} finally {
			setBusy(false);
		}
	};

	const handleSubmit = async (auto = false) => {
		if (!paper || submittingRef.current) return;
		if (!auto) {
			Alert.alert('Submit exam for marking?', `Your ${selected.length} selected questions will be marked against the rubric.`, [
				{ text: 'Keep writing', style: 'cancel' },
				{ text: 'Submit & mark', onPress: () => void handleSubmit(true) }
			]);
			return;
		}
		submittingRef.current = true;
		setBusy(true);
		setErr('');
		try {
			const elapsedSeconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
			const res = await gql<{ submitMockExam: AttemptDetail }>(SUBMIT_MOCK_EXAM, {
				slug,
				paperId: paper.id,
				selectedQuestions: selected,
				answersJson: JSON.stringify(answers),
				elapsedSeconds
			});
			setPaper(null);
			setAttempt(res.submitMockExam);
			refetchHistory({ requestPolicy: 'network-only' });
		} catch (e) {
			setErr(errorText(e));
		} finally {
			submittingRef.current = false;
			setBusy(false);
		}
	};

	const currentQ = useMemo(() => paper?.questions.find((q) => q.number === activeQ) ?? null, [paper, activeQ]);
	const history = hd?.mockExamHistory ?? [];
	const levelColor = (lvl: string) => (lvl === 'strong' ? t.success : lvl === 'shaky' ? t.amber : t.danger);

	if (errorCode(error) === 'PAYWALL') {
		return (
			<View style={{ flex: 1, backgroundColor: t.bg, padding: 20, paddingTop: insets.top + 12, gap: 14 }}>
				<TopBar backLabel={cd?.course?.card.code || 'Course'} onBack={() => router.back()} showProfile={false} />
				<T v="title">University Mock Exams come with a plan.</T>
				<T v="small">Sit timed multi-layered papers with instant AI rubric marking and lesson strength maps.</T>
				<Button title="See the plan" onPress={() => router.push('/plan')} />
			</View>
		);
	}

	return (
		<KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
			<TopGlow color={hue.base} height={240} />
			<ScrollView
				contentContainerStyle={{
					paddingTop: insets.top + 8,
					paddingBottom: insets.bottom + 40,
					paddingHorizontal: 18,
					maxWidth: 680,
					width: '100%',
					alignSelf: 'center',
					gap: 16
				}}
			>
				<TopBar
					backLabel={paper || attempt ? 'Exam lobby' : cd?.course?.card.code || 'Course'}
					onBack={() => {
						if (paper || attempt) {
							setPaper(null);
							setAttempt(null);
						} else {
							router.back();
						}
					}}
					showProfile={false}
					right={
						paper ? (
							<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: alpha(t.amber, 0.16) }}>
								<Clock size={13} color={t.accent} />
								<Text style={{ fontFamily: fonts.mono, fontSize: 12, color: t.fg }}>{fmtClock(remainingSec)}</Text>
							</View>
						) : undefined
					}
				/>

				{err ? <ErrorBox message={err} /> : null}
				{!hd && fetching && !paper && !attempt ? <Loading /> : null}

				{paper && currentQ ? (
					<>
						<Card style={{ padding: 14, borderRadius: 16, gap: 6 }}>
							<T v="bodyStrong">{paper.title}</T>
							<T v="small">{paper.instructions}</T>
						</Card>

						<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
							{paper.questions.map((q) => {
								const isSel = selected.includes(q.number);
								const active = activeQ === q.number;
								return (
									<Press
										key={q.number}
										haptic
										onPress={() => setActiveQ(q.number)}
										style={{
											paddingHorizontal: 14,
											paddingVertical: 9,
											borderRadius: 12,
											backgroundColor: active ? alpha(hue.base, 0.18) : t.surface,
											borderWidth: active ? 1.5 : hair,
											borderColor: active ? hue.base : isSel ? t.success : t.line,
											flexDirection: 'row',
											alignItems: 'center',
											gap: 6
										}}
									>
										<Text style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: t.fg }}>Q{q.number}</Text>
										{isSel ? <Check size={12} color={t.success} /> : null}
									</Press>
								);
							})}
						</ScrollView>

						<Card style={{ padding: 16, borderRadius: 20, gap: 16 }}>
							<View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
								<View style={{ flex: 1 }}>
									<Eyebrow>Question {currentQ.number} · {currentQ.totalMarks} marks</Eyebrow>
									<T v="bodyStrong">{currentQ.title}</T>
								</View>
								<Button
									small
									kind={selected.includes(currentQ.number) ? 'hue' : 'solid'}
									hue={hue}
									title={selected.includes(currentQ.number) ? 'Selected' : 'Select'}
									onPress={() => {
										if (selected.includes(currentQ.number)) {
											if (selected.length > 1) setSelected(selected.filter((n) => n !== currentQ.number));
										} else if (selected.length < paper.requiredCount) {
											setSelected([...selected, currentQ.number].sort((a, b) => a - b));
										}
									}}
								/>
							</View>

							{currentQ.parts.map((pt) => (
								<View key={pt.id} style={{ gap: 8, paddingTop: 12, borderTopWidth: hair, borderColor: t.line }}>
									<Text style={{ fontFamily: fonts.bodySemi, fontSize: 14.5, lineHeight: 21, color: t.fg }}>
										({pt.label}) {pt.prompt} [{pt.marks}m]
									</Text>
									<TextInput
										multiline
										value={answers[pt.id] ?? ''}
										onChangeText={(txt) => {
											setAnswers((prev) => ({ ...prev, [pt.id]: txt }));
											if (!selected.includes(currentQ.number) && selected.length < paper.requiredCount) {
												setSelected((prev) => [...prev, currentQ.number].sort((a, b) => a - b));
											}
										}}
										placeholder="Type your answer here…"
										placeholderTextColor={t.muted}
										style={{
											minHeight: 110,
											padding: 12,
											borderRadius: 12,
											backgroundColor: t.bg,
											borderWidth: hair,
											borderColor: t.line2,
											color: t.fg,
											fontFamily: fonts.body,
											fontSize: 14.5,
											textAlignVertical: 'top'
										}}
									/>
								</View>
							))}

							<Button title={busy ? 'Marking script…' : 'Submit & mark exam'} busy={busy} onPress={() => void handleSubmit(false)} />
						</Card>
					</>
				) : attempt ? (
					<>
						<Card tint={t.amber} tintStrength={10} style={{ padding: 18, borderRadius: 22, gap: 6 }}>
							<Eyebrow>Grade {attempt.grade} · {Math.round(attempt.pct)}%</Eyebrow>
							<T v="title">{attempt.score} / {attempt.maxScore} marks</T>
							<T v="small">Marked by {attempt.graderModel} · {shortDate(attempt.createdAt.slice(0, 10))}</T>
						</Card>

						<Card style={{ padding: 16, borderRadius: 20, gap: 12 }}>
							<Eyebrow>Lesson strength (weakest first)</Eyebrow>
							{attempt.strength.lessons.map((l) => (
								<View key={l.id} style={{ gap: 6, paddingBottom: 10, borderBottomWidth: hair, borderColor: t.line }}>
									<View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
										<Text style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 14, color: t.fg }}>{l.title}</Text>
										<Text style={{ fontFamily: fonts.mono, fontSize: 12, color: levelColor(l.level) }}>
											{Math.round(l.pct)}% ({l.earned}/{l.possible})
										</Text>
									</View>
									<Meter value={l.pct / 100} color={levelColor(l.level)} height={6} />
									<Press onPress={() => router.push(lessonHref(slug, l.id))}>
										<Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: t.accent }}>Study this lesson →</Text>
									</Press>
								</View>
							))}
						</Card>

						{attempt.gradedParts.map((gp) => (
							<Card key={gp.partId} style={{ padding: 16, borderRadius: 20, gap: 10 }}>
								<View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
									<Text style={{ flex: 1, fontFamily: fonts.bodyBold, fontSize: 14, color: t.fg }}>
										Q{gp.questionNumber}({gp.label}) · {gp.lessonTitle}
									</Text>
									<Text style={{ fontFamily: fonts.mono, fontSize: 13, color: t.accent }}>
										{gp.earned}/{gp.maxMarks}
									</Text>
								</View>
								<T v="small">{gp.prompt}</T>
								{gp.rubricResults.map((rp) => (
									<View key={rp.id} style={{ flexDirection: 'row', gap: 8 }}>
										<Text style={{ color: rp.status === 'credited' ? t.success : rp.status === 'partial' ? t.amber : t.danger, fontWeight: '700' }}>
											{rp.status === 'credited' ? '✓' : rp.status === 'partial' ? '◐' : '✗'}
										</Text>
										<Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 13, color: t.fg }}>{rp.text}</Text>
										<Text style={{ fontFamily: fonts.mono, fontSize: 11.5, color: t.muted }}>{rp.earned}/{rp.marks}</Text>
									</View>
								))}
								<View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4 }}>
									<Press onPress={() => setShowModel((prev) => ({ ...prev, [gp.partId]: !prev[gp.partId] }))}>
										<Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: t.accent }}>
											{showModel[gp.partId] ? 'Hide model answer' : 'Model answer'}
										</Text>
									</Press>
									<Press onPress={() => router.push(lessonHref(slug, gp.lessonId))}>
										<Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: t.accent }}>Study lesson →</Text>
									</Press>
								</View>
								{showModel[gp.partId] ? <T v="small">{gp.modelAnswer}</T> : null}
							</Card>
						))}
					</>
				) : (
					<>
						<View style={{ gap: 4 }}>
							<Eyebrow>{cd?.course?.card.code || 'Mock Exam'}</Eyebrow>
							<T v="title">University Mock Exam</T>
							<T v="small">Timed multi-layered theory papers with rubric marking and lesson-level strength links.</T>
						</View>

						<Card style={{ padding: 16, borderRadius: 20, gap: 12 }}>
							<View style={{ flexDirection: 'row', gap: 10 }}>
								{([['standard', 'Standard', '4 of 6 · 2 hrs'], ['quick', 'Quick', '2 of 3 · 45m']] as const).map(([val, lbl, sub]) => (
									<Press
										key={val}
										haptic
										onPress={() => setMode(val)}
										style={{
											flex: 1,
											padding: 12,
											borderRadius: 14,
											backgroundColor: mode === val ? alpha(t.amber, 0.14) : t.surface2,
											borderWidth: mode === val ? 1.5 : hair,
											borderColor: mode === val ? t.amber : t.line,
											gap: 2
										}}
									>
										<Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: t.fg }}>{lbl}</Text>
										<Text style={{ fontFamily: fonts.mono, fontSize: 11, color: t.muted }}>{sub}</Text>
									</Press>
								))}
							</View>
							<Button title={busy ? 'Preparing paper…' : 'Start timed exam'} icon={<ArrowRight size={15} color={t.onAmber} />} busy={busy} onPress={() => void startExam(false)} />
						</Card>

						<View style={{ gap: 10 }}>
							<Eyebrow>Your exam history</Eyebrow>
							{history.length ? (
								history.map((h) => (
									<Card key={h.id} onPress={() => void openPastAttempt(h.id)} style={{ padding: 14, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
										<View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: alpha(t.amber, 0.16), alignItems: 'center', justifyContent: 'center' }}>
											<Text style={{ fontFamily: fonts.display, fontSize: 18, color: t.accent }}>{h.grade}</Text>
										</View>
										<View style={{ flex: 1, gap: 2 }}>
											<Text style={{ fontFamily: fonts.bodyBold, fontSize: 14.5, color: t.fg }}>
												{h.score} / {h.maxScore} ({Math.round(h.pct)}%)
											</Text>
											<Text style={{ fontFamily: fonts.mono, fontSize: 11, color: t.muted }}>
												{h.mode === 'quick' ? 'Quick' : 'Standard'} · {shortDate(h.createdAt.slice(0, 10))}
											</Text>
										</View>
										<ArrowRight size={15} color={t.muted} />
									</Card>
								))
							) : (
								<T v="small">No exam attempts yet. Start your first timed paper above.</T>
							)}
						</View>
					</>
				)}
			</ScrollView>
		</KeyboardAvoidingView>
	);
}
