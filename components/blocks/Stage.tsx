// 2D Spatial Animated Stepper (long division, CRC, binary arithmetic, matrix ops,
// packet encapsulation, chemical balancing, T-accounts, etc.).
// Renders crisp integer-grid tokens, exact-length drawn arrows, and staggered cause→effect
// beats (0 -> 1 -> 2) natively at 60fps using Reanimated + react-native-svg.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, {
	Easing,
	ReduceMotion,
	useAnimatedProps,
	useAnimatedStyle,
	useSharedValue,
	withDelay,
	withSequence,
	withTiming
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, Line, Marker, Path, Polygon, Rect, Text as SText } from 'react-native-svg';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react-native';
import type { StageArrow, StageBlock, StageDecor, StageStep, StageToken, StageTone } from '../../lib/api/types';
import { alpha, fonts, mix, radius, useTheme, type HueSet, type Palette } from '../../lib/theme';
import { useStudyPrefs, type AnimSpeed } from '../../lib/prefs';
import { Html } from '../Html';
import { HorizontalScrollFrame } from '../HorizontalScrollFrame';
import { LuminousBg, Press, T, hair } from '../ui';
import { Eye } from './Blocks';

const AnimatedLine = Animated.createAnimatedComponent(Line);
const SPEEDS: AnimSpeed[] = [0.75, 1, 1.25, 1.5, 2];
const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

const BEAT_DELAY_MS: Record<0 | 1 | 2, number> = { 0: 0, 1: 150, 2: 260 };

function toneColors(tone: StageTone | undefined, t: Palette): { bg: string; border: string; fg: string; accent: string; dashed?: boolean } {
	const dark = t.name === 'night';
	switch (tone) {
		case 'blue':
			return { bg: '#3B82F6', border: '#3B82F6', fg: '#FFFFFF', accent: '#3B82F6' };
		case 'amber':
			return { bg: '#F59E0B', border: '#F59E0B', fg: '#0B1020', accent: '#F59E0B' };
		case 'purple':
			return { bg: '#8B5CF6', border: '#8B5CF6', fg: '#FFFFFF', accent: '#8B5CF6' };
		case 'green':
			return { bg: '#10B981', border: '#10B981', fg: '#052E16', accent: '#10B981' };
		case 'rose':
			return { bg: '#F43F5E', border: '#F43F5E', fg: '#FFFFFF', accent: '#F43F5E' };
		case 'muted':
			return {
				bg: dark ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.12)',
				border: dark ? 'rgba(148,163,184,0.28)' : 'rgba(100,116,139,0.28)',
				fg: t.muted,
				accent: t.muted
			};
		case 'dashed':
			return {
				bg: 'transparent',
				border: dark ? 'rgba(148,163,184,0.34)' : 'rgba(100,116,139,0.36)',
				fg: t.muted,
				accent: t.muted,
				dashed: true
			};
		default:
			return {
				bg: dark ? '#1E293B' : '#E2E8F0',
				border: dark ? '#334155' : '#CBD5E1',
				fg: t.fg,
				accent: t.accent
			};
	}
}

const words = (st: StageStep) => (st.title + ' ' + st.html.replace(/<[^>]+>/g, ' ')).trim().split(/\s+/).filter(Boolean).length;
const stepDur = (st: StageStep) => Math.max(950, Math.min(2400, 620 + 50 * words(st)));

function AnimatedTokenCell({
	tok,
	cell,
	stepX,
	stepY,
	padX,
	padY,
	speed,
	t
}: {
	tok: StageToken;
	cell: number;
	stepX: number;
	stepY: number;
	padX: number;
	padY: number;
	speed: number;
	t: Palette;
}) {
	const colors = toneColors(tok.tone, t);
	const span = tok.span ?? 1;
	const w = span * cell + (span - 1) * (stepX - cell);
	const x = padX + tok.col * stepX;
	const y = padY + tok.row * stepY;

	const startDx = tok.from ? (tok.from[0] - tok.col) * stepX : 0;
	const startDy = tok.from ? (tok.from[1] - tok.row) * stepY : 0;
	const beat = tok.beat ?? 0;
	const delay = Math.round(BEAT_DELAY_MS[beat] / Math.max(0.5, Math.min(2, speed)));
	const dur = Math.round((tok.from ? 260 : 150) / Math.max(0.5, Math.min(2, speed)));
	const targetOp = tok.opacity ?? 1;

	const tx = useSharedValue(startDx);
	const ty = useSharedValue(startDy);
	const op = useSharedValue(tok.from || beat > 0 ? 0 : targetOp);
	const sc = useSharedValue(1);

	useEffect(() => {
		if (tok.from || beat > 0) {
			tx.value = startDx;
			ty.value = startDy;
			op.value = 0;
			op.value = withDelay(delay, withTiming(targetOp, { duration: Math.min(180, dur), easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
			tx.value = withDelay(delay, withTiming(0, { duration: dur, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
			ty.value = withDelay(delay, withTiming(0, { duration: dur, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
		} else {
			tx.value = 0;
			ty.value = 0;
			op.value = targetOp;
		}
		if (tok.pulse) {
			const pulseDelay = Math.round(340 / Math.max(0.5, Math.min(2, speed)));
			sc.value = withDelay(
				pulseDelay,
				withSequence(
					withTiming(1.12, { duration: 180, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }),
					withTiming(1, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })
				)
			);
		} else {
			sc.value = 1;
		}
	}, [tok, startDx, startDy, delay, dur, targetOp, speed, tx, ty, op, sc]);

	const animStyle = useAnimatedStyle(() => ({
		opacity: op.value,
		transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: sc.value }]
	}));

	return (
		<Animated.View
			style={[
				{
					position: 'absolute',
					left: x,
					top: y,
					width: w,
					height: cell,
					borderRadius: 8,
					backgroundColor: colors.bg,
					borderWidth: colors.dashed ? 1.5 : 1.5,
					borderColor: colors.border,
					borderStyle: colors.dashed ? 'dashed' : 'solid',
					alignItems: 'center',
					justifyContent: 'center',
					paddingHorizontal: span > 1 ? 6 : 0
				},
				animStyle
			]}
		>
			<Text
				numberOfLines={1}
				style={{
					fontFamily: fonts.mono,
					fontSize: cell >= 32 ? 15 : 13,
					fontWeight: '800',
					color: colors.fg,
					textDecorationLine: tok.strike ? 'line-through' : 'none'
				}}
			>
				{tok.text}
			</Text>
		</Animated.View>
	);
}

function AnimatedStageArrow({
	arrow,
	cell,
	stepX,
	stepY,
	padX,
	padY,
	speed,
	t,
	markerPrefix
}: {
	arrow: StageArrow;
	cell: number;
	stepX: number;
	stepY: number;
	padX: number;
	padY: number;
	speed: number;
	t: Palette;
	markerPrefix: string;
}) {
	const x1 = padX + arrow.from[0] * stepX + cell / 2;
	const y1 = padY + arrow.from[1] * stepY + cell / 2;
	const x2 = padX + arrow.to[0] * stepX + cell / 2;
	const y2 = padY + arrow.to[1] * stepY + cell / 2;
	const dx = x2 - x1;
	const dy = y2 - y1;
	const dist = Math.hypot(dx, dy) || 1;
	const trim = cell * 0.54;
	const sx = x1 + (dx / dist) * trim;
	const sy = y1 + (dy / dist) * trim;
	const ex = x2 - (dx / dist) * (trim + 3);
	const ey = y2 - (dy / dist) * (trim + 3);
	const len = Math.max(8, Math.hypot(ex - sx, ey - sy));

	const tone = arrow.tone ?? 'green';
	const color = toneColors(tone, t).accent;
	const beat = arrow.beat ?? 0;
	const delay = Math.round(BEAT_DELAY_MS[beat] / Math.max(0.5, Math.min(2, speed)));
	const dur = Math.round(210 / Math.max(0.5, Math.min(2, speed)));

	// Explicit arrowhead triangle at (ex, ey) pointing along (dx, dy) — 100% reliable on Android & iOS Fabric!
	const ux = dx / dist;
	const uy = dy / dist;
	const headLen = 9;
	const headW = 5;
	const tipX = ex + ux * 2;
	const tipY = ey + uy * 2;
	const baseX = tipX - ux * headLen;
	const baseY = tipY - uy * headLen;
	const leftX = baseX - uy * headW;
	const leftY = baseY + ux * headW;
	const rightX = baseX + uy * headW;
	const rightY = baseY - ux * headW;
	const headPoints = `${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`;

	const dashOffset = useSharedValue(len);
	const op = useSharedValue(0);

	useEffect(() => {
		if (arrow.dashed && (arrow.opacity ?? 1) < 0.6) {
			dashOffset.value = 0;
			op.value = arrow.opacity ?? 0.35;
			return;
		}
		dashOffset.value = len;
		op.value = 0;
		op.value = withDelay(delay, withTiming(arrow.opacity ?? 1, { duration: 75, reduceMotion: ReduceMotion.Never }));
		dashOffset.value = withDelay(delay, withTiming(0, { duration: dur, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
	}, [arrow, len, delay, dur, dashOffset, op]);

	const animatedProps = useAnimatedProps(() => ({
		strokeDashoffset: arrow.dashed ? 0 : dashOffset.value,
		opacity: op.value
	}));

	return (
		<>
			<AnimatedLine
				x1={sx}
				y1={sy}
				x2={baseX}
				y2={baseY}
				stroke={color}
				strokeWidth={arrow.dashed ? 1.5 : 2.5}
				strokeDasharray={arrow.dashed ? '4 4' : `${len}`}
				animatedProps={animatedProps}
			/>
			<Polygon points={headPoints} fill={color} opacity={arrow.opacity ?? 1} />
		</>
	);
}

export function Stage({ block, hue, width, autoplay }: { block: StageBlock; hue: HueSet; width: number; autoplay?: boolean }) {
	const t = useTheme();
	const stepSpeed = useStudyPrefs((s) => s.stepSpeed);
	const setStepSpeed = useStudyPrefs((s) => s.setStepSpeed);
	const steps = block.steps ?? [];
	const [cur, setCur] = useState(0);
	const [playing, setPlaying] = useState(false);
	const interacted = useRef(false);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const markerPrefix = useRef(`st-${Math.random().toString(36).slice(2, 7)}`).current;

	const s = steps[Math.min(cur, Math.max(0, steps.length - 1))];
	const stepDurationMs = s ? Math.round(stepDur(s) / stepSpeed) : 2000;

	const segFill = useSharedValue(1);
	useEffect(() => {
		if (!playing) {
			segFill.value = 1;
			return;
		}
		segFill.value = 0;
		const raf = requestAnimationFrame(() => {
			segFill.value = withTiming(1, { duration: stepDurationMs, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
		});
		return () => cancelAnimationFrame(raf);
	}, [playing, cur, stepDurationMs, segFill]);

	const segFillStyle = useAnimatedStyle(() => ({ width: `${segFill.value * 100}%` }));

	useEffect(() => {
		if (!autoplay || interacted.current || steps.length < 2) return;
		interacted.current = true;
		setCur(0);
		setPlaying(true);
	}, [autoplay, steps.length]);

	useEffect(() => {
		if (!playing) return;
		if (cur >= steps.length - 1) {
			setPlaying(false);
			return;
		}
		timer.current = setTimeout(() => setCur((c) => Math.min(steps.length - 1, c + 1)), stepDurationMs);
		return () => clearTimeout(timer.current);
	}, [playing, cur, steps.length, stepDurationMs]);

	const go = (n: number) => {
		interacted.current = true;
		setPlaying(false);
		setCur(Math.max(0, Math.min(steps.length - 1, n)));
		Haptics.selectionAsync().catch(() => {});
	};

	const togglePlay = () => {
		interacted.current = true;
		Haptics.selectionAsync().catch(() => {});
		if (playing) setPlaying(false);
		else {
			if (cur >= steps.length - 1) setCur(0);
			setPlaying(true);
		}
	};

	const cycleSpeed = () => {
		Haptics.selectionAsync().catch(() => {});
		const nextIdx = SPEEDS.findIndex((v) => v > stepSpeed);
		setStepSpeed(SPEEDS[nextIdx >= 0 ? nextIdx : 0]);
	};

	const allDecor: StageDecor[] = useMemo(() => [...(block.decor ?? []), ...(s?.decor ?? [])], [block.decor, s]);
	const maxRow = useMemo(() => {
		let m = 1;
		for (const tk of s?.tokens ?? []) m = Math.max(m, tk.row);
		for (const d of allDecor) m = Math.max(m, d.row, d.rowEnd ?? d.row);
		for (const a of s?.arrows ?? []) m = Math.max(m, a.from[1], a.to[1]);
		return m;
	}, [s, allDecor]);

	if (!s) return null;

	const cols = Math.max(4, block.cols);
	const padX = 14;
	const padY = 14;
	const innerW = Math.max(260, width - 32);
	const idealCell = Math.floor((innerW - padX * 2) / cols) - 5;
	const cell = Math.max(28, Math.min(34, idealCell));
	const gapX = 5;
	const gapY = 10;
	const stepX = cell + gapX;
	const stepY = cell + gapY;
	const stageW = padX * 2 + cols * stepX - gapX;
	const stageH = padY * 2 + (maxRow + 1) * stepY - gapY + 6;

	// Render static tokens first, flying (`from`) tokens last so moving tiles glide ON TOP.
	const staticTokens = s.tokens.filter((tk) => !tk.from);
	const movingTokens = s.tokens.filter((tk) => !!tk.from);
	const accentColor = s.tone ? toneColors(s.tone, t).accent : hue.base;
	const bracketStroke = t.name === 'night' ? '#94A3B8' : '#334155';

	const renderDecor = (d: StageDecor, idx: number) => {
		const x = padX + d.col * stepX;
		const y = padY + d.row * stepY;
		const xEnd = padX + ((d.colEnd ?? d.col) + 1) * stepX - gapX;
		const yEnd = padY + ((d.rowEnd ?? d.row) + 1) * stepY - gapY;
		const stroke = d.tone ? toneColors(d.tone, t).accent : bracketStroke;
		const op = d.opacity ?? 1;

		switch (d.kind) {
			case 'bracket': {
				const topY = y - 6;
				const leftX = x - 8;
				return (
					<Path
						key={`dec-${idx}`}
						d={`M ${leftX} ${topY} L ${xEnd + 6} ${topY} M ${leftX} ${topY} Q ${leftX + 8} ${y + cell / 2} ${leftX - 3} ${y + cell + 4}`}
						fill="none"
						stroke={stroke}
						strokeWidth={2.25}
						strokeLinecap="round"
						opacity={op}
					/>
				);
			}
			case 'hline': {
				const ly = y + cell + gapY / 2;
				return <Line key={`dec-${idx}`} x1={x - 2} y1={ly} x2={xEnd + 2} y2={ly} stroke={stroke} strokeWidth={2.25} strokeLinecap="round" opacity={op} />;
			}
			case 'vline': {
				const vx = x - gapX / 2;
				return <Line key={`dec-${idx}`} x1={vx} y1={y - 2} x2={vx} y2={yEnd + 2} stroke={stroke} strokeWidth={2} strokeLinecap="round" opacity={op} />;
			}
			case 'box': {
				return (
					<Rect
						key={`dec-${idx}`}
						x={x - 4}
						y={y - 4}
						width={Math.max(cell + 8, xEnd - x + 8)}
						height={Math.max(cell + 8, yEnd - y + 8)}
						rx={10}
						fill={alpha(stroke, 0.08)}
						stroke={alpha(stroke, 0.45)}
						strokeWidth={1.5}
						opacity={op}
					/>
				);
			}
			case 'label': {
				const cx = d.colEnd !== undefined ? (x + xEnd) / 2 : x + cell / 2;
				const cy = y + cell / 2 + 5;
				return (
					<SText
						key={`dec-${idx}`}
						x={cx}
						y={cy}
						textAnchor="middle"
						fontFamily={fonts.mono}
						fontSize={12}
						fontWeight="700"
						fill={d.tone ? stroke : t.muted}
						opacity={op}
					>
						{d.text ?? ''}
					</SText>
				);
			}
		}
	};

	const stageCanvas = (
		<View
			style={{
				width: stageW,
				height: stageH,
				backgroundColor: 'transparent',
				position: 'relative'
			}}
		>
			<Svg width={stageW} height={stageH} style={{ position: 'absolute', left: 0, top: 0 }}>
				<Defs>
					{(['blue', 'amber', 'purple', 'green', 'rose', 'neutral', 'muted', 'dashed'] as StageTone[]).map((tn) => (
						<Marker
							key={tn}
							id={`${markerPrefix}-${tn}`}
							viewBox="0 0 10 10"
							refX="7"
							refY="5"
							markerWidth="6"
							markerHeight="6"
							orient="auto-start-reverse"
						>
							<Path d="M 0 1 L 10 5 L 0 9 z" fill={toneColors(tn, t).accent} />
						</Marker>
					))}
				</Defs>
				{allDecor.map(renderDecor)}
			</Svg>

			{/* Static tokens */}
			{staticTokens.map((tk, i) => (
				<AnimatedTokenCell
					key={`s-${cur}-${tk.col}-${tk.row}-${i}`}
					tok={tk}
					cell={cell}
					stepX={stepX}
					stepY={stepY}
					padX={padX}
					padY={padY}
					speed={stepSpeed}
					t={t}
				/>
			))}

			{/* Drawn arrows on top of static tokens */}
			{(s.arrows?.length ?? 0) > 0 ? (
				<Svg width={stageW} height={stageH} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
					{s.arrows!.map((a, i) => (
						<AnimatedStageArrow
							key={`a-${cur}-${i}`}
							arrow={a}
							cell={cell}
							stepX={stepX}
							stepY={stepY}
							padX={padX}
							padY={padY}
							speed={stepSpeed}
							t={t}
							markerPrefix={markerPrefix}
						/>
					))}
				</Svg>
			) : null}

			{/* Moving / flying tokens on top of everything */}
			{movingTokens.map((tk, i) => (
				<AnimatedTokenCell
					key={`m-${cur}-${tk.col}-${tk.row}-${i}`}
					tok={tk}
					cell={cell}
					stepX={stepX}
					stepY={stepY}
					padX={padX}
					padY={padY}
					speed={stepSpeed}
					t={t}
				/>
			))}
		</View>
	);

	return (
		<View
			style={{
				backgroundColor: t.surface,
				borderRadius: radius.md,
				padding: 16,
				gap: 12,
				borderWidth: hair,
				borderColor: alpha(hue.base, 0.28),
				overflow: 'hidden'
			}}
		>
			<LuminousBg from={mix(hue.base, t.name === 'night' ? 9 : 6, t.surface)} to={t.surface} borderRadius={radius.md} />

			{/* Header (hint stacks cleanly underneath so title never squeezes vertically) */}
			<View style={{ gap: 8 }}>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
					<View
						style={{
							width: 30,
							height: 30,
							borderRadius: 9,
							backgroundColor: alpha(hue.base, 0.16),
							borderWidth: hair,
							borderColor: alpha(hue.base, 0.35),
							alignItems: 'center',
							justifyContent: 'center'
						}}
					>
						<Play size={14} color={hue.ink} />
					</View>
					<View style={{ flex: 1 }}>
						<Eye hue={hue}>Step by step</Eye>
						<T v="h3" style={{ marginTop: 2 }}>
							{block.title}
						</T>
					</View>
				</View>
				{block.hint ? (
					<View
						style={{
							alignSelf: 'flex-start',
							paddingHorizontal: 10,
							paddingVertical: 4,
							borderRadius: radius.pill,
							backgroundColor: alpha(t.fg, 0.05),
							borderWidth: hair,
							borderColor: t.line2
						}}
					>
						<Text style={{ fontFamily: fonts.mono, fontSize: 11, color: t.muted }}>{block.hint}</Text>
					</View>
				) : null}
			</View>

			{/* 2D Animated Stage (wrapped in HorizontalScrollFrame when wider than screen) */}
			{stageW > innerW ? (
				<HorizontalScrollFrame hue={hue}>{stageCanvas}</HorizontalScrollFrame>
			) : (
				<View style={{ alignItems: 'center' }}>{stageCanvas}</View>
			)}

			{/* Active Step Explanation Card */}
			<View
				style={{
					backgroundColor: t.surface2,
					borderRadius: 12,
					borderLeftWidth: 3.5,
					borderLeftColor: accentColor,
					borderWidth: hair,
					borderColor: t.line2,
					padding: 12,
					gap: 6
				}}
			>
				<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
					<T v="bodyStrong" style={{ flex: 1, fontSize: 14 }}>
						{s.title}
					</T>
					{s.tag ? (
						<View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: alpha(accentColor, 0.18) }}>
							<Text style={{ fontFamily: fonts.mono, fontSize: 10, fontWeight: '700', color: accentColor, textTransform: 'uppercase' }}>{s.tag}</Text>
						</View>
					) : null}
				</View>
				{s.html ? <Html html={s.html} hue={hue} read={false} /> : null}
			</View>

			{/* Playback Controls + Tappable Scrubber */}
			<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
				<Press
					haptic
					onPress={togglePlay}
					accessibilityLabel={playing ? 'Pause animation' : 'Play animation'}
					style={{
						width: 34,
						height: 34,
						borderRadius: radius.pill,
						backgroundColor: hue.base,
						alignItems: 'center',
						justifyContent: 'center'
					}}
				>
					{playing ? <Pause size={15} color="#080D1C" /> : <Play size={15} color="#080D1C" />}
				</Press>

				<Press
					haptic
					disabled={cur === 0}
					onPress={() => go(cur - 1)}
					accessibilityLabel="Previous step"
					style={{
						width: 30,
						height: 30,
						borderRadius: radius.pill,
						backgroundColor: t.surface2,
						borderWidth: hair,
						borderColor: t.line2,
						alignItems: 'center',
						justifyContent: 'center',
						opacity: cur === 0 ? 0.35 : 1
					}}
				>
					<ChevronLeft size={16} color={t.fg} />
				</Press>

				<View style={{ flex: 1, flexDirection: 'row', gap: 3, alignItems: 'center' }}>
					{steps.map((_, i) => (
						<Press key={i} onPress={() => go(i)} style={{ flex: 1, height: 18, justifyContent: 'center' }}>
							<View style={{ height: 5, borderRadius: 99, backgroundColor: t.line2, overflow: 'hidden' }}>
								{i < cur ? (
									<View style={{ flex: 1, backgroundColor: alpha(hue.base, 0.65) }} />
								) : i === cur ? (
									<Animated.View style={[{ height: '100%', backgroundColor: hue.base, borderRadius: 99 }, segFillStyle]} />
								) : null}
							</View>
						</Press>
					))}
				</View>

				<Press
					haptic
					disabled={cur >= steps.length - 1}
					onPress={() => go(cur + 1)}
					accessibilityLabel="Next step"
					style={{
						width: 30,
						height: 30,
						borderRadius: radius.pill,
						backgroundColor: t.surface2,
						borderWidth: hair,
						borderColor: t.line2,
						alignItems: 'center',
						justifyContent: 'center',
						opacity: cur >= steps.length - 1 ? 0.35 : 1
					}}
				>
					<ChevronRight size={16} color={t.fg} />
				</Press>

				<Text style={{ fontFamily: fonts.mono, fontSize: 11, color: t.muted, minWidth: 32, textAlign: 'right' }}>
					{cur + 1}/{steps.length}
				</Text>

				<Press
					haptic
					onPress={cycleSpeed}
					style={{
						paddingHorizontal: 8,
						paddingVertical: 4,
						borderRadius: radius.pill,
						backgroundColor: t.surface2,
						borderWidth: hair,
						borderColor: t.line2
					}}
				>
					<Text style={{ fontFamily: fonts.mono, fontSize: 11, color: t.fg }}>{stepSpeed}×</Text>
				</Press>
			</View>

			{block.caption ? <Html html={block.caption} hue={hue} read={false} /> : null}
		</View>
	);
}
