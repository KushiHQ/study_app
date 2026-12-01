import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
	runOnJS,
	scrollTo,
	useAnimatedRef,
	useAnimatedScrollHandler,
	useAnimatedStyle,
	useSharedValue,
	withTiming
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { alpha, radius, useTheme, type HueSet } from '../lib/theme';
import { hair } from './ui';

export interface HorizontalScrollFrameProps {
	children: ReactNode;
	style?: StyleProp<ViewStyle>;
	contentContainerStyle?: StyleProp<ViewStyle>;
	hue?: HueSet;
	/** Extra horizontal padding on the controls bar (e.g. inside bordered cards). */
	controlsInset?: number;
}

const MIN_THUMB_W = 40;

/**
 * Horizontal ScrollView with:
 * - Zero JS re-renders during scroll (driven on the UI thread via Reanimated)
 * - Sleek, draggable & tap-to-jump scrollbar thumb that locks out vertical page scroll
 * - Crisp, non-overlapping Left / Right arrow buttons that always respond cleanly
 */
export function HorizontalScrollFrame({ children, style, contentContainerStyle, hue, controlsInset = 0 }: HorizontalScrollFrameProps) {
	const t = useTheme();
	const scrollRef = useAnimatedRef<Animated.ScrollView>();

	// UI-thread shared values so scrolling/scrubbing never re-renders the table children.
	const scrollX = useSharedValue(0);
	const containerW = useSharedValue(0);
	const contentW = useSharedValue(0);
	const trackW = useSharedValue(0);
	const dragging = useSharedValue(false);
	const dragStartScroll = useSharedValue(0);
	const dragGrabbedThumb = useSharedValue(false);
	const edgeLeft = useSharedValue(false);
	const edgeRight = useSharedValue(false);

	// Track whether overflow exists (changes at most once on layout) and edge flags
	// (only flip at the start/end endpoints, never mid-scroll).
	const [canScroll, setCanScroll] = useState(false);
	const [canLeft, setCanLeft] = useState(false);
	const [canRight, setCanRight] = useState(false);
	const edgesRef = useRef({ canScroll: false, canLeft: false, canRight: false });
	const pendingTargetRef = useRef<{ x: number; at: number } | null>(null);

	const syncEdges = useCallback((x: number, cw: number, vw: number) => {
		const max = Math.max(0, cw - vw);
		const overflow = vw > 0 && max > 6;
		const left = overflow && x > 2;
		const right = overflow && x < max - 2;
		edgeLeft.value = left;
		edgeRight.value = right;
		const prev = edgesRef.current;
		if (prev.canScroll !== overflow) {
			prev.canScroll = overflow;
			setCanScroll(overflow);
		}
		if (prev.canLeft !== left) {
			prev.canLeft = left;
			setCanLeft(left);
		}
		if (prev.canRight !== right) {
			prev.canRight = right;
			setCanRight(right);
		}
	}, [edgeLeft, edgeRight]);

	const onScroll = useAnimatedScrollHandler({
		onScroll: (e) => {
			const x = e.contentOffset.x;
			scrollX.value = x;
			const max = Math.max(0, contentW.value - containerW.value);
			const left = max > 6 && x > 2;
			const right = max > 6 && x < max - 2;
			if (left !== edgeLeft.value || right !== edgeRight.value) {
				edgeLeft.value = left;
				edgeRight.value = right;
				runOnJS(syncEdges)(x, contentW.value, containerW.value);
			}
		}
	});

	const triggerHaptic = useCallback(() => {
		Haptics.selectionAsync().catch(() => {});
	}, []);

	const nudge = useCallback(
		(dir: -1 | 1) => {
			const vw = containerW.value;
			const cw = contentW.value;
			const max = Math.max(0, cw - vw);
			if (max <= 6 || !scrollRef.current) return;

			// If the user taps rapidly while a previous animated scroll is still settling,
			// step from the pending target so double-taps never stall.
			const now = Date.now();
			const base =
				pendingTargetRef.current && now - pendingTargetRef.current.at < 260
					? pendingTargetRef.current.x
					: scrollX.value;
			const step = Math.max(120, Math.round(vw * 0.65));
			const next = Math.max(0, Math.min(max, base + dir * step));

			pendingTargetRef.current = { x: next, at: now };
			triggerHaptic();
			scrollRef.current.scrollTo({ x: next, y: 0, animated: true });
			syncEdges(next, cw, vw);
		},
		[containerW, contentW, scrollRef, scrollX, syncEdges, triggerHaptic]
	);

	// Interactive scrollbar gestures: drag thumb smoothly or tap anywhere on track to jump.
	const trackGesture = useMemo(() => {
		const pan = Gesture.Pan()
			.activeOffsetX([-3, 3])
			.failOffsetY([-28, 28])
			.onBegin((e) => {
				'worklet';
				const max = Math.max(0, contentW.value - containerW.value);
				const tw = trackW.value;
				if (max <= 6 || tw <= 0) return;

				const thumbW = Math.max(MIN_THUMB_W, Math.min(tw, (containerW.value / contentW.value) * tw));
				const avail = Math.max(1, tw - thumbW);
				const curLeft = (Math.max(0, Math.min(max, scrollX.value)) / max) * avail;

				dragging.value = true;
				runOnJS(triggerHaptic)();

				// If touch landed on (or within 10px of) the thumb, preserve exact grab offset.
				// Otherwise jump the thumb center to the touch point and scrub from there.
				if (e.x >= curLeft - 10 && e.x <= curLeft + thumbW + 10) {
					dragGrabbedThumb.value = true;
					dragStartScroll.value = scrollX.value;
				} else {
					dragGrabbedThumb.value = false;
					const targetLeft = Math.max(0, Math.min(avail, e.x - thumbW / 2));
					const targetX = (targetLeft / avail) * max;
					dragStartScroll.value = targetX;
					scrollX.value = targetX;
					scrollTo(scrollRef, targetX, 0, false);
					runOnJS(syncEdges)(targetX, contentW.value, containerW.value);
				}
			})
			.onUpdate((e) => {
				'worklet';
				const max = Math.max(0, contentW.value - containerW.value);
				const tw = trackW.value;
				if (max <= 6 || tw <= 0) return;

				const thumbW = Math.max(MIN_THUMB_W, Math.min(tw, (containerW.value / contentW.value) * tw));
				const avail = Math.max(1, tw - thumbW);
				const deltaScroll = (e.translationX / avail) * max;
				const next = Math.max(0, Math.min(max, dragStartScroll.value + deltaScroll));

				scrollX.value = next;
				scrollTo(scrollRef, next, 0, false);
				const left = next > 2;
				const right = next < max - 2;
				if (left !== edgeLeft.value || right !== edgeRight.value) {
					edgeLeft.value = left;
					edgeRight.value = right;
					runOnJS(syncEdges)(next, contentW.value, containerW.value);
				}
			})
			.onFinalize(() => {
				'worklet';
				dragging.value = false;
			});

		const tap = Gesture.Tap().onEnd((e) => {
			'worklet';
			const max = Math.max(0, contentW.value - containerW.value);
			const tw = trackW.value;
			if (max <= 6 || tw <= 0) return;

			const thumbW = Math.max(MIN_THUMB_W, Math.min(tw, (containerW.value / contentW.value) * tw));
			const avail = Math.max(1, tw - thumbW);
			const targetLeft = Math.max(0, Math.min(avail, e.x - thumbW / 2));
			const targetX = (targetLeft / avail) * max;

			runOnJS(triggerHaptic)();
			scrollTo(scrollRef, targetX, 0, true);
			runOnJS(syncEdges)(targetX, contentW.value, containerW.value);
		});

		return Gesture.Exclusive(pan, tap);
	}, [containerW, contentW, dragGrabbedThumb, dragStartScroll, dragging, scrollRef, scrollX, syncEdges, trackW, triggerHaptic]);

	const accent = hue?.base ?? t.accent;

	const thumbStyle = useAnimatedStyle(() => {
		const cw = contentW.value;
		const vw = containerW.value;
		const tw = trackW.value;
		const max = Math.max(0, cw - vw);
		if (max <= 6 || tw <= 0) {
			return { width: 0, transform: [{ translateX: 0 }, { scaleY: 1 }], opacity: 0 };
		}
		const thumbW = Math.max(MIN_THUMB_W, Math.min(tw, (vw / cw) * tw));
		const avail = Math.max(0, tw - thumbW);
		const clampedX = Math.max(0, Math.min(max, scrollX.value));
		const tx = (clampedX / max) * avail;
		return {
			width: thumbW,
			opacity: dragging.value ? 1 : 0.92,
			transform: [
				{ translateX: tx },
				{ scaleY: withTiming(dragging.value ? 1.28 : 1, { duration: 110 }) }
			]
		};
	});

	return (
		<View style={{ gap: 6 }}>
			<Animated.ScrollView
				ref={scrollRef}
				horizontal
				nestedScrollEnabled
				directionalLockEnabled
				showsHorizontalScrollIndicator={false}
				scrollEventThrottle={16}
				onLayout={(e) => {
					const w = e.nativeEvent.layout.width;
					containerW.value = w;
					syncEdges(scrollX.value, contentW.value, w);
				}}
				onContentSizeChange={(w) => {
					contentW.value = w;
					syncEdges(scrollX.value, w, containerW.value);
				}}
				onScroll={onScroll}
				style={style}
				contentContainerStyle={contentContainerStyle}
			>
				{children}
			</Animated.ScrollView>

			{canScroll ? (
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: controlsInset }}>
					{/* Generous 34px touch area around a sleek 8px pill track */}
					<GestureDetector gesture={trackGesture}>
						<View
							style={{ flex: 1, height: 34, justifyContent: 'center' }}
							onLayout={(e) => {
								trackW.value = e.nativeEvent.layout.width;
							}}
							accessibilityRole="adjustable"
							accessibilityLabel="Horizontal scroll position"
						>
							<View
								style={{
									height: 8,
									borderRadius: 99,
									backgroundColor: alpha(t.fg, 0.08),
									borderWidth: hair,
									borderColor: alpha(t.fg, 0.1),
									justifyContent: 'center'
								}}
							>
								<Animated.View
									style={[
										{
											position: 'absolute',
											left: 0,
											height: 8,
											borderRadius: 99,
											backgroundColor: accent,
											alignItems: 'center',
											justifyContent: 'center',
											shadowColor: accent,
											shadowOpacity: 0.45,
											shadowRadius: 6,
											shadowOffset: { width: 0, height: 0 },
											elevation: 3
										},
										thumbStyle
									]}
								>
									{/* Subtle grip pill inside the thumb so it clearly invites dragging */}
									<View
										style={{
											width: 16,
											height: 2,
											borderRadius: 99,
											backgroundColor: 'rgba(255,255,255,0.65)'
										}}
									/>
								</Animated.View>
							</View>
						</View>
					</GestureDetector>

					{/* Crisp, non-overlapping arrow buttons */}
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
						<Pressable
							disabled={!canLeft}
							onPress={() => nudge(-1)}
							hitSlop={3}
							accessibilityRole="button"
							accessibilityLabel="Scroll left"
							style={({ pressed }) => ({
								width: 34,
								height: 34,
								borderRadius: radius.pill,
								alignItems: 'center',
								justifyContent: 'center',
								backgroundColor: canLeft ? (pressed ? alpha(accent, 0.22) : t.surface2) : t.surface,
								borderWidth: hair,
								borderColor: canLeft ? alpha(accent, 0.48) : t.line,
								opacity: canLeft ? 1 : 0.34,
								transform: [{ scale: pressed && canLeft ? 0.92 : 1 }]
							})}
						>
							<ChevronLeft size={17} color={canLeft ? (hue?.ink ?? t.fg) : t.muted} />
						</Pressable>
						<Pressable
							disabled={!canRight}
							onPress={() => nudge(1)}
							hitSlop={3}
							accessibilityRole="button"
							accessibilityLabel="Scroll right"
							style={({ pressed }) => ({
								width: 34,
								height: 34,
								borderRadius: radius.pill,
								alignItems: 'center',
								justifyContent: 'center',
								backgroundColor: canRight ? (pressed ? alpha(accent, 0.22) : t.surface2) : t.surface,
								borderWidth: hair,
								borderColor: canRight ? alpha(accent, 0.48) : t.line,
								opacity: canRight ? 1 : 0.34,
								transform: [{ scale: pressed && canRight ? 0.92 : 1 }]
							})}
						>
							<ChevronRight size={17} color={canRight ? (hue?.ink ?? t.fg) : t.muted} />
						</Pressable>
					</View>
				</View>
			) : null}
		</View>
	);
}
