// One lesson block → one native view (study_web_app src/lib/ui/blocks/Blocks.svelte).
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Copy, Check, Quote, ChevronRight, RotateCcw, Puzzle, Eye as EyeIcon } from 'lucide-react-native';
import type { Block } from '../../lib/api/types';
import { parse } from '../../lib/html';
import { highlightCode } from '../../lib/highlight';
import { alpha, fonts, mix, radius, useTheme, type HueSet } from '../../lib/theme';
import { DisplayMath, Grid, Html, useHtmlCtx } from '../Html';
import { CodeRuns } from '../CodeRuns';
import { HorizontalScrollFrame } from '../HorizontalScrollFrame';
import { LuminousBg, Press, T, hair } from '../ui';
import { ErrorBoundary } from '../ErrorBoundary';
import { KushiEmoji, type KushiEmojiName } from '../KushiEmoji';
import { Diagram } from './Diagram';
import { Figure } from './Figure';
import { Trace } from './Trace';
import { Plot } from './Plot';
import { Stage } from './Stage';
import { VisiblePlayback, type PlaybackViewport } from './VisiblePlayback';

type RevealStep = (step: View) => void;

export const Blocks = memo(function Blocks({ blocks, hue, viewport, onReport, onStepReveal }: { blocks: Block[]; hue: HueSet; viewport: PlaybackViewport; onReport?: (key: string, what: string) => void; onStepReveal?: RevealStep }) {
	const contentTop = useSharedValue<number | null>(null);
	const [width, setWidth] = useState(0);
	return (
		<View style={{ gap: 22 }} onLayout={({ nativeEvent }) => {
			contentTop.set(nativeEvent.layout.y);
			setWidth(nativeEvent.layout.width);
		}}>
			{blocks.map((b, i) => {
				const key = b.key ?? i;
				const onLongPress = onReport && b.type !== 'heading' ? () => onReport(b.key ?? `#${i + 1}`, KIND[b.type] ?? 'this part') : undefined;
				if ((b.type === 'trace' && b.states.length > 1) || (b.type === 'diagram' && b.steps?.length)) {
					return (
						<ErrorBoundary key={key} compact context={`block:${b.type}:${key}`}>
							<VisiblePlayback viewport={viewport} contentTop={contentTop} diagram={b.type === 'diagram'}>
								{(autoplay) => <BlockView b={b} hue={hue} width={width} autoplay={autoplay} onLongPress={onLongPress} />}
							</VisiblePlayback>
						</ErrorBoundary>
					);
				}
				return (
					<ErrorBoundary key={key} compact context={`block:${b.type}:${key}`}>
						<BlockView b={b} hue={hue} width={width} onStepReveal={onStepReveal} onLongPress={onLongPress} />
					</ErrorBoundary>
				);
			})}
		</View>
	);
});

export const KIND: Record<string, string> = { text: 'a paragraph', analogy: 'the analogy', bigidea: 'the big idea', steps: 'the worked example', compare: 'the table', diagram: 'the diagram', figure: 'the picture', formula: 'the formula', code: 'the code', think: 'the think-about-it question', mnemonic: 'the memory trick', story: 'the story', pitfall: 'the warning', widget: 'the interactive piece', trace: 'the walk-through', plot: 'the graph' };

function BlockView({ b, hue, width, autoplay, onLongPress, onStepReveal }: { b: Block; hue: HueSet; width: number; autoplay?: boolean; onLongPress?: () => void; onStepReveal?: RevealStep }) {
	const t = useTheme();
	const body = (() => {
		switch (b.type) {
			case 'text':
				return <Html html={b.html} hue={hue} />;
			case 'heading':
				return <T style={{ fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: t.fg, marginTop: 8 }}>{b.text}</T>;
			case 'analogy':
				return <Callout emoji="bulb" eyebrow="Think of it like…" title={b.title} html={b.html} hue={hue} tint={t.hues.honey.base} eyebrowColor={t.hues.honey.ink} />;
			case 'story':
				return <Callout emoji="book" eyebrow="A true story" title={b.title} html={b.html} hue={hue} tint={t.hues.sky.base} eyebrowColor={t.hues.sky.ink} />;
			case 'mnemonic':
				return <Callout emoji="brain" eyebrow="Memory trick" html={b.html} hue={hue} tint={t.hues.lilac.base} eyebrowColor={t.hues.lilac.ink} />;
			case 'pitfall':
				return <Callout emoji="warning" eyebrow="Common trap" html={b.html} hue={hue} tint={t.danger} eyebrowColor={t.danger} />;
			case 'bigidea':
				return (
					<View style={{ borderLeftWidth: 4, borderLeftColor: hue.base, paddingLeft: 16, paddingVertical: 4, gap: 6 }}>
						<Quote size={22} color={hue.base} />
						<Html html={b.html} hue={hue} style={{ fontFamily: fonts.serif, fontSize: 20, lineHeight: 29 }} />
					</View>
				);
			case 'steps':
				return <Steps title={b.title} intro={b.intro} steps={b.steps} hue={hue} onStepReveal={onStepReveal} />;
			case 'compare':
				return <Compare title={b.title} headers={b.headers} rows={b.rows} hue={hue} />;
			case 'formula':
				return (
					<Box hue={hue}>
						<Eye hue={hue}>{b.title}</Eye>
						<DisplayMath tex={b.tex} color={t.fg} size={19} hue={hue} />
						<Html html={b.html} hue={hue} style={{ fontSize: 16, lineHeight: 25 }} />
					</Box>
				);
			case 'code':
				return <Code lang={b.lang} code={b.code} html={b.html} caption={b.caption} hue={hue} />;
			case 'think':
				return <Think prompt={b.prompt} answer={b.answer} hue={hue} />;
			case 'diagram':
				return width > 0 ? <Diagram svg={b.svg} caption={b.caption} parts={b.parts} steps={b.steps} hue={hue} width={width} autoplay={autoplay} /> : null;
			case 'figure':
				return width > 0 ? <Figure block={b} hue={hue} width={width} /> : null;
			case 'trace':
				return width > 0 ? <Trace block={b} hue={hue} width={width} autoplay={autoplay} /> : null;
			case 'plot':
				return width > 0 ? <Plot block={b} hue={hue} width={width} /> : null;
			case 'stage':
				return width > 0 ? <Stage block={b} hue={hue} width={width} autoplay={autoplay} /> : null;
			case 'widget':
				return <Widget kind={b.kind} title={b.title} config={b.config} caption={b.caption} hue={hue} />;
			default:
				return null;
		}
	})();
	if (!onLongPress) return body;
	return (
		<Press onLongPress={onLongPress} delayLongPress={450} accessibilityHint="Long-press to report a problem with this part">
			{body}
		</Press>
	);
}

export function Box({ children, hue, bg, style }: { children: ReactNode; hue?: HueSet; bg?: string; style?: object }) {
	const t = useTheme();
	const tint = hue?.base;
	return (
		<View
			style={[
				{
					backgroundColor: bg ?? t.surface,
					borderRadius: radius.md,
					padding: 16,
					gap: 10,
					borderWidth: hair,
					borderColor: tint ? alpha(tint, 0.24) : t.line,
					overflow: 'hidden'
				},
				style
			]}
		>
			{!bg ? (
				<LuminousBg
					from={tint ? mix(tint, t.name === 'night' ? 8 : 5, t.surface) : t.name === 'night' ? mix('#b4caff', 4.5, t.surface) : mix('#6374af', 2.5, t.surface)}
					to={t.surface}
					borderRadius={radius.md}
				/>
			) : null}
			{children}
		</View>
	);
}

export function Eye({ children, hue, color }: { children: ReactNode; hue?: HueSet; color?: string }) {
	const t = useTheme();
	return <Text style={{ fontFamily: fonts.readHeavy, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: color ?? hue?.ink ?? t.accent }}>{typeof children === 'string' ? children.replace(/<[^>]+>/g, '').replace(/\$/g, '') : children}</Text>;
}

function Callout({ emoji, eyebrow, title, html, hue, tint, eyebrowColor }: { emoji: KushiEmojiName; eyebrow: string; title?: string; html: string; hue: HueSet; tint: string; eyebrowColor?: string }) {
	const t = useTheme();
	const from = mix(tint, t.name === 'night' ? 18 : 13, t.surface);
	return (
		<View
			style={{
				flexDirection: 'row',
				gap: 14,
				backgroundColor: t.surface,
				borderRadius: radius.md,
				padding: 16,
				borderWidth: hair,
				borderColor: alpha(tint, t.name === 'night' ? 0.34 : 0.28),
				overflow: 'hidden'
			}}
		>
			<LuminousBg from={from} to={t.surface} borderRadius={radius.md} />
			<View style={{ paddingTop: 2 }}>
				<KushiEmoji name={emoji} size={26} />
			</View>
			<View style={{ flex: 1, gap: 6 }}>
				<Eye hue={hue} color={eyebrowColor}>
					{eyebrow}
				</Eye>
				{title ? <Html html={title} hue={hue} style={{ fontFamily: fonts.serif, fontSize: 18, lineHeight: 24 }} /> : null}
				<Html html={html} hue={hue} style={{ fontSize: 16, lineHeight: 25, color: t.fg }} />
			</View>
		</View>
	);
}

const stepEase = Easing.bezier(0.16, 1, 0.3, 1);
const stepProgressTiming = { duration: 200, easing: stepEase, reduceMotion: ReduceMotion.Never };
const stepRevealTiming = { duration: 220, easing: stepEase, reduceMotion: ReduceMotion.Never };

function StepRow({
	index,
	title,
	html,
	hue,
	animate,
	isLast,
	onNewestLayout
}: {
	index: number;
	title: string;
	html: string;
	hue: HueSet;
	animate: boolean;
	isLast: boolean;
	onNewestLayout?: (view: View) => void;
}) {
	const t = useTheme();
	const ref = useRef<View>(null);
	const opacity = useSharedValue(animate ? 0 : 1);
	const ty = useSharedValue(animate ? 10 : 0);

	useEffect(() => {
		if (!animate) return;
		const raf = requestAnimationFrame(() => {
			opacity.value = withTiming(1, stepRevealTiming);
			ty.value = withTiming(0, stepRevealTiming);
		});
		return () => cancelAnimationFrame(raf);
	}, [animate, opacity, ty]);

	const animStyle = useAnimatedStyle(() => ({
		opacity: opacity.value,
		transform: [{ translateY: ty.value }]
	}));

	return (
		<Animated.View
			ref={ref}
			collapsable={false}
			onLayout={isLast && onNewestLayout ? () => ref.current && onNewestLayout(ref.current) : undefined}
			style={[{ flexDirection: 'row', gap: 12, paddingVertical: 14, borderTopWidth: hair, borderStyle: 'dashed', borderColor: t.line }, animStyle]}
		>
			<View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: hue.base, alignItems: 'center', justifyContent: 'center' }}>
				<Text style={{ fontFamily: fonts.readHeavy, fontSize: 13, color: t.onHue }}>{index + 1}</Text>
			</View>
			<View style={{ flex: 1, gap: 4 }}>
				<Html html={title} hue={hue} style={{ fontFamily: fonts.readHeavy, fontSize: 16 }} />
				<Html html={html} hue={hue} style={{ fontSize: 16, lineHeight: 25 }} />
			</View>
		</Animated.View>
	);
}

function Steps({ title, intro, steps, hue, onStepReveal }: { title: string; intro?: string; steps: { title: string; html: string }[]; hue: HueSet; onStepReveal?: RevealStep }) {
	const t = useTheme();
	const [shown, setShown] = useState(1);
	const pendingScroll = useRef<number | null>(null);
	const all = shown >= steps.length;
	return (
		<Box hue={hue}>
			<View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
				<View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: hue.soft, alignItems: 'center', justifyContent: 'center' }}>
					<KushiEmoji name="write" size={21} />
				</View>
				<View style={{ flex: 1 }}>
					<Eye hue={hue}>Worked example</Eye>
					<Html html={title} hue={hue} style={{ fontFamily: fonts.serif, fontSize: 18, lineHeight: 24 }} />
				</View>
			</View>
			{intro ? <Html html={intro} hue={hue} style={{ fontSize: 16, lineHeight: 25 }} /> : null}
			<View>
				{steps.slice(0, shown).map((s, i) => (
					<StepRow
						key={i}
						index={i}
						title={s.title}
						html={s.html}
						hue={hue}
						animate={i > 0}
						isLast={i === shown - 1}
						onNewestLayout={(v) => {
							if (pendingScroll.current !== i) return;
							pendingScroll.current = null;
							onStepReveal?.(v);
						}}
					/>
				))}
			</View>
			<View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingTop: 12, borderTopWidth: hair, borderStyle: 'dashed', borderColor: t.line }}>
				<View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, flexGrow: 1 }}>
					{steps.map((_, i) => (
						<StepDot key={i} shown={i < shown} activeColor={hue.base} inactiveColor={t.line2} />
					))}
				</View>
				{!all ? (
					<>
						<SmallBtn label="Show all" onPress={() => { pendingScroll.current = null; setShown(steps.length); }} />
						<SmallBtn
							label="Next step"
							strong
							hue={hue}
							icon={<ChevronRight size={16} color={hue.ink} />}
							onPress={() => {
								pendingScroll.current = shown;
								setShown(shown + 1);
							}}
						/>
					</>
				) : (
					<>
						<View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
							<KushiEmoji name="sparkles" size={16} />
							<T v="bodyStrong" color={hue.ink}>That’s the whole thing</T>
						</View>
						<SmallBtn label="Replay" icon={<RotateCcw size={14} color={t.fg2} />} onPress={() => { pendingScroll.current = null; setShown(1); }} />
					</>
				)}
			</View>
		</Box>
	);
}

function StepDot({ shown, activeColor, inactiveColor }: { shown: boolean; activeColor: string; inactiveColor: string }) {
	const style = useAnimatedStyle(() => ({
		width: withTiming(shown ? 18 : 8, stepProgressTiming),
		backgroundColor: withTiming(shown ? activeColor : inactiveColor, stepProgressTiming)
	}));
	return <Animated.View style={[{ height: 8, borderRadius: 4 }, style]} />;
}

export function SmallBtn({ label, onPress, strong, hue, icon }: { label: string; onPress: () => void; strong?: boolean; hue?: HueSet; icon?: ReactNode }) {
	const t = useTheme();
	return (
		<Press
			haptic
			onPress={onPress}
			accessibilityRole="button"
			style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, height: 36, borderRadius: radius.pill, backgroundColor: strong ? (hue?.soft ?? t.accentSoft) : 'transparent', borderWidth: strong ? 0 : hair, borderColor: t.line2 }}
		>
			<Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: strong ? (hue?.ink ?? t.accent) : t.fg2 }}>{label}</Text>
			{icon}
		</Press>
	);
}

function Compare({ title, headers, rows, hue }: { title: string; headers: string[]; rows: string[][]; hue: HueSet }) {
	const c = useHtmlCtx(hue);
	const grid = useMemo(
		() => [headers.map((h) => ({ head: true, nodes: parse(h) })), ...rows.map((r) => r.map((cell) => ({ head: false, nodes: parse(cell) })))],
		[headers, rows]
	);
	return (
		<View style={{ gap: 8 }}>
			<Eye hue={hue}>{title}</Eye>
			<Grid rows={grid} c={c} />
		</View>
	);
}

function Code({ lang, code, html, caption, hue }: { lang: string; code: string; html?: string; caption?: string; hue: HueSet }) {
	const t = useTheme();
	const [copied, setCopied] = useState(false);
	const runs = useMemo(() => highlightCode(code.replace(/^\n+|\s+$/g, ''), lang, html ? parse(html) : undefined), [code, lang, html]);
	return (
		<View style={{ gap: 8 }}>
			<View style={{ backgroundColor: t.name === 'night' ? '#0b1122' : '#f6f8fc', borderRadius: radius.md, borderWidth: hair, borderColor: t.line2, overflow: 'hidden' }}>
				<View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 10 }}>
					<T v="micro" style={{ flex: 1 }}>
						{lang || 'code'}
					</T>
					<Press
						onPress={async () => {
							await Clipboard.setStringAsync(code);
							Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
							setCopied(true);
							setTimeout(() => setCopied(false), 1600);
						}}
						accessibilityLabel="Copy the code"
						hitSlop={10}
					>
						{copied ? <Check size={16} color={t.success} /> : <Copy size={16} color={t.muted} />}
					</Press>
				</View>
				<HorizontalScrollFrame hue={hue} controlsInset={12} contentContainerStyle={{ padding: 14 }}>
					<Text selectable style={{ fontFamily: fonts.mono, fontSize: 13, lineHeight: 20, color: t.fg }}>
						<CodeRuns runs={runs} palette={t} />
					</Text>
				</HorizontalScrollFrame>
				<View style={{ height: 4 }} />
			</View>
			{caption ? <Html html={caption} hue={hue} style={{ fontSize: 14, lineHeight: 21, color: t.muted }} /> : null}
		</View>
	);
}

function Think({ prompt, answer, hue }: { prompt: string; answer: string; hue: HueSet }) {
	const t = useTheme();
	const [open, setOpen] = useState(false);
	const pop = useSharedValue(1);
	const ansOp = useSharedValue(0);
	const ansY = useSharedValue(10);

	useEffect(() => {
		if (open) {
			pop.value = 0.85;
			ansOp.value = 0;
			ansY.value = 6;
			const raf = requestAnimationFrame(() => {
				pop.value = withSpring(1, { damping: 16, stiffness: 250, mass: 0.85, reduceMotion: ReduceMotion.Never });
				ansOp.value = withTiming(1, { duration: 220, easing: stepEase, reduceMotion: ReduceMotion.Never });
				ansY.value = withTiming(0, { duration: 220, easing: stepEase, reduceMotion: ReduceMotion.Never });
			});
			return () => cancelAnimationFrame(raf);
		}
	}, [open, pop, ansOp, ansY]);

	const emStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
	const ansStyle = useAnimatedStyle(() => ({ opacity: ansOp.value, transform: [{ translateY: ansY.value }] }));

	return (
		<Box hue={hue}>
			<View style={{ flexDirection: 'row', gap: 12 }}>
				<Animated.View collapsable={false} style={[{ paddingTop: 2 }, emStyle]}>
					<KushiEmoji name={open ? 'bulb' : 'think'} size={27} />
				</Animated.View>
				<View style={{ flex: 1, gap: 6 }}>
					<Eye hue={hue}>Pause &amp; think</Eye>
					<Html html={prompt} hue={hue} style={{ fontSize: 16, lineHeight: 25 }} />
				</View>
			</View>
			{open ? (
				<>
					<Animated.View style={[{ backgroundColor: t.surface2, borderRadius: 14, padding: 14, gap: 6, borderWidth: hair, borderColor: t.line }, ansStyle]}>
						<Html html={answer} hue={hue} style={{ fontSize: 16, lineHeight: 25 }} />
					</Animated.View>
					<View style={{ flexDirection: 'row' }}>
						<SmallBtn label="Hide answer" strong hue={hue} onPress={() => setOpen(false)} />
					</View>
				</>
			) : (
				<View style={{ flexDirection: 'row' }}>
					<SmallBtn
						label="I’ve had a think. Show me"
						strong
						hue={hue}
						icon={<EyeIcon size={15} color={hue.ink} />}
						onPress={() => setOpen(true)}
					/>
				</View>
			)}
		</Box>
	);
}

function Widget({ kind, title, config, caption, hue }: { kind: string; title?: string; config: Record<string, unknown>; caption?: string; hue: HueSet }) {
	const t = useTheme();
	const steps = Array.isArray(config?.steps) ? (config.steps as unknown[]).map(String) : [];
	const [shown, setShown] = useState(0);
	const NAMES: Record<string, string> = { 'slider-formula': 'Formula explorer', 'graph-search': 'Search walk-through', 'sort-steps': 'Sorting, step by step', 'truth-table': 'Truth table builder', 'reveal-steps': 'Step-by-step reveal' };
	return (
		<Box hue={hue}>
			<View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
				<Puzzle size={18} color={hue.base} />
				<View style={{ flex: 1 }}>
					<Eye hue={hue}>{`Interactive · ${NAMES[kind] ?? kind}`}</Eye>
					{title ? <T v="h3">{title}</T> : null}
				</View>
			</View>
			{steps.length ? (
				<>
					{steps.slice(0, shown + 1).map((s, i) => (
						<Html key={i} html={s} hue={hue} style={{ fontSize: 16, lineHeight: 25 }} />
					))}
					{shown < steps.length - 1 ? <SmallBtn label="Next" strong hue={hue} onPress={() => setShown(shown + 1)} /> : null}
				</>
			) : null}
			{caption ? <Html html={caption} hue={hue} style={{ fontSize: 14, lineHeight: 21, color: t.muted }} /> : null}
		</Box>
	);
}
