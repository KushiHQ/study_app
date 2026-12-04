import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { CheckCircle2, Paperclip, Upload, X } from 'lucide-react-native';
import { AccountField, AccountPage } from '../components/AccountPage';
import { Button, Card, Chip, ErrorBox, Meter, Press, T, hair } from '../components/ui';
import { DEPARTMENTS_LEVELS, REQUEST_COURSE, SUBMIT_MATERIAL } from '../lib/api/queries';
import { errorText, gql } from '../lib/api/client';
import type { Department, Level } from '../lib/api/types';
import { MAX_FILES, MAX_TOTAL, selectedFile, uploadMaterialFile, type SelectedFile } from '../lib/materialUpload';
import { useSession } from '../lib/session';
import { alpha, fonts, useTheme } from '../lib/theme';

export default function RequestCourse() {
	const t = useTheme();
	const router = useRouter();
	const user = useSession((state) => state.user);
	const { title: suggested } = useLocalSearchParams<{ title?: string }>();
	const [{ data, fetching, error: optionsError }, reload] = useQuery<{ departments: Department[]; levels: Level[] }>({ query: DEPARTMENTS_LEVELS });
	const [title, setTitle] = useState(suggested?.slice(0, 160) ?? '');
	const [school, setSchool] = useState(user?.school ?? '');
	const [code, setCode] = useState('');
	const [phone, setPhone] = useState('');
	const [department, setDepartment] = useState(user?.department?.id ?? '');
	const [other, setOther] = useState('');
	const [level, setLevel] = useState(user?.level?.code ?? '');
	const [note, setNote] = useState('');
	const [files, setFiles] = useState<SelectedFile[]>([]);
	const [progress, setProgress] = useState<{ name: string; fraction: number } | null>(null);
	const [sent, setSent] = useState<{ title: string; fileCount: number } | null>(null);
	const [error, setError] = useState('');
	const [busy, setBusy] = useState(false);
	const sending = useRef(false);

	const pickFiles = async () => {
		if (sending.current) return;
		setError('');
		try {
			const selected = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, base64: false });
			if (selected.canceled) return;
			const next = [...files];
			let total = next.reduce((sum, item) => sum + item.size, 0);
			for (const asset of selected.assets) {
				try {
					const file = selectedFile(asset);
					if (next.some((item) => item.key === file.key)) continue;
					if (next.length >= MAX_FILES || total + file.size > MAX_TOTAL) {
						setError('You can attach up to 20 files and 200 MB.');
						break;
					}
					next.push(file);
					total += file.size;
				} catch (e) {
					setError(errorText(e));
				}
			}
			setFiles(next);
		} catch (e) {
			setError(errorText(e));
		}
	};

	const submit = async () => {
		const courseTitle = title.trim();
		if (sending.current || !courseTitle || (department === 'other' && !other.trim())) return;
		sending.current = true;
		setBusy(true);
		setError('');
		try {
			const deptName =
				department === 'other'
					? other.trim()
					: (data?.departments.find((d) => d.id === department)?.name ?? null);

			let uploadedCount = 0;
			if (files.length > 0 && user) {
				const uploaded = [];
				for (const file of files) {
					let driveId = file.driveId;
					if (!driveId) {
						setProgress({ name: file.asset.name, fraction: 0 });
						driveId = await uploadMaterialFile(file, [code.trim(), courseTitle].filter(Boolean).join(' '), (bytes) => {
							setProgress({ name: file.asset.name, fraction: bytes / file.size });
						});
						const savedId = driveId;
						setFiles((items) => items.map((item) => (item.key === file.key ? { ...item, driveId: savedId } : item)));
					}
					uploaded.push({ driveId, name: file.asset.name.slice(0, 200), size: file.size, mime: file.asset.mimeType ?? null });
				}
				setProgress(null);
				await gql<{ submitMaterial: string }>(SUBMIT_MATERIAL, {
					input: {
						courseTitle,
						courseCode: code.trim().slice(0, 12) || null,
						departmentText: deptName,
						school: school.trim() || null,
						levelCode: level || null,
						note: note.trim() || 'Attached with course request',
						kinds: ['course_material'],
						files: uploaded
					}
				});
				uploadedCount = uploaded.length;
			}

			const result = await gql<{ requestCourse: boolean }>(REQUEST_COURSE, {
				input: {
					courseTitle,
					phone: phone.trim() || null,
					school: school.trim() || null,
					schoolCode: code.trim() || null,
					departmentId: department === 'other' ? null : department || null,
					departmentText: department === 'other' ? other.trim() : null,
					levelCode: level || null,
					note: note.trim() || null
				}
			});
			if (!result.requestCourse) throw new Error('The request could not be sent. Try again.');
			setSent({ title: courseTitle, fileCount: uploadedCount });
		} catch (e) {
			setError(errorText(e));
		} finally {
			sending.current = false;
			setProgress(null);
			setBusy(false);
		}
	};

	return (
		<AccountPage title="Request a course" description="Tell us what you’re studying. Attach notes or a course outline if you have any — it helps us write the course much faster.">
			{sent ? (
				<Card style={{ gap: 12 }}>
					<CheckCircle2 size={24} color={t.success} />
					<T v="h2">Request sent</T>
					<T>{sent.title}</T>
					{sent.fileCount > 0 ? (
						<T v="small" color={t.success}>
							{sent.fileCount} {sent.fileCount === 1 ? 'file' : 'files'} also uploaded to Student Material (you’ll earn credits once approved).
						</T>
					) : (
						<T v="small">Have lecture notes or a syllabus later? Send them anytime to speed up your course and earn credits.</T>
					)}
					<View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
						{sent.fileCount === 0 ? (
							<Button small title="Send course material" onPress={() => router.push('/contribute')} />
						) : null}
						<Button
							small
							kind="ghost"
							title="Request another course"
							onPress={() => {
								setSent(null);
								setTitle('');
								setCode('');
								setNote('');
								setFiles([]);
							}}
						/>
					</View>
				</Card>
			) : (
				<Card style={{ gap: 14 }}>
					<AccountField label="Course title" value={title} onChangeText={setTitle} placeholder="e.g. Human Physiology II" maxLength={160} editable={!busy} />
					<AccountField label="Your school’s course code (optional)" value={code} onChangeText={setCode} placeholder="e.g. PHS 202" maxLength={30} editable={!busy} />
					<AccountField label="School (optional)" value={school} onChangeText={setSchool} maxLength={80} editable={!busy} />
					<AccountField
						label="Phone / WhatsApp (optional)"
						value={phone}
						onChangeText={setPhone}
						placeholder="e.g. 0801 234 5678"
						keyboardType="phone-pad"
						maxLength={32}
						editable={!busy}
					/>
					<T v="small" style={{ marginTop: -8 }}>Optional — lets our team reach out quickly if we need your course outline or notes.</T>

					<T v="bodyStrong">Department</T>
					{optionsError ? <ErrorBox message={errorText(optionsError)} onRetry={() => reload({ requestPolicy: 'network-only' })} /> : null}
					{fetching && !data ? <T v="small">Loading departments and levels…</T> : null}
					<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
						{(data?.departments ?? []).map((item) => (
							<Chip key={item.id} label={item.name} active={department === item.id} onPress={() => setDepartment(department === item.id ? '' : item.id)} />
						))}
						<Chip label="Other" active={department === 'other'} onPress={() => setDepartment(department === 'other' ? '' : 'other')} />
					</View>
					{department === 'other' ? <AccountField label="Department name" value={other} onChangeText={setOther} maxLength={80} editable={!busy} /> : null}

					{data?.levels?.length ? (
						<>
							<T v="bodyStrong">Level</T>
							<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
								{data.levels.map((item) => (
									<Chip key={item.code} label={item.name} active={level === item.code} onPress={() => setLevel(level === item.code ? '' : item.code)} />
								))}
							</View>
						</>
					) : null}

					{/* Optional Course Material Attachment */}
					{user ? (
						<View
							style={{
								gap: 10,
								padding: 14,
								borderRadius: 16,
								backgroundColor: alpha(t.amber, t.name === 'night' ? 0.1 : 0.08),
								borderWidth: hair,
								borderColor: alpha(t.amber, 0.3)
							}}
						>
							<View style={{ gap: 3 }}>
								<T v="bodyStrong">Attach course materials (optional)</T>
								<T v="small">Have lecture notes, slides, a course outline, or past questions? Attach them here — we’ll build the course much faster and reward you with Kushi credits.</T>
							</View>
							{files.length > 0 ? (
								<View style={{ gap: 6 }}>
									{files.map((f) => (
										<View
											key={f.key}
											style={{
												flexDirection: 'row',
												alignItems: 'center',
												gap: 8,
												paddingHorizontal: 10,
												paddingVertical: 8,
												borderRadius: 10,
												backgroundColor: t.surface,
												borderWidth: hair,
												borderColor: t.line
											}}
										>
											<Paperclip size={14} color={t.accent} />
											<Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.body, fontSize: 13, color: t.fg }}>
												{f.asset.name}
											</Text>
											<Press
												onPress={() => setFiles((prev) => prev.filter((x) => x.key !== f.key))}
												disabled={busy}
												hitSlop={8}
												accessibilityLabel={`Remove ${f.asset.name}`}
											>
												<X size={15} color={t.muted} />
											</Press>
										</View>
									))}
								</View>
							) : null}
							{progress ? (
								<View style={{ gap: 5 }}>
									<T v="small">Uploading {progress.name}…</T>
									<Meter value={progress.fraction} color={t.amber} height={5} />
								</View>
							) : null}
							<Button
								small
								kind="solid"
								title={files.length ? 'Add more files' : 'Attach PDF, slides, or notes'}
								icon={<Upload size={14} color={t.fg} />}
								onPress={() => void pickFiles()}
								disabled={busy}
								style={{ alignSelf: 'flex-start' }}
							/>
						</View>
					) : null}

					<AccountField label="Topics or extra details (optional)" value={note} onChangeText={setNote} placeholder="Course outline topics, exam date, or textbook used…" multiline maxLength={1000} editable={!busy} />
					{error ? <ErrorBox message={error} /> : null}
					<Button
						title={files.length ? `Send request + ${files.length} ${files.length === 1 ? 'file' : 'files'}` : 'Send request'}
						busy={busy}
						disabled={!title.trim() || (department === 'other' && !other.trim())}
						onPress={() => void submit()}
					/>
				</Card>
			)}
		</AccountPage>
	);
}
