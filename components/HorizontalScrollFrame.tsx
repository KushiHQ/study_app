import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type StyleProp, type ViewStyle } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { alpha, radius, useTheme, type HueSet } from '../lib/theme';
import { Press, hair } from './ui';

export interface HorizontalScrollFrameProps {
	children: ReactNode;
	style?: StyleProp<ViewStyle>;
	contentContainerStyle?: StyleProp<ViewStyle>;
	hue?: HueSet;
	/** Extra horizontal padding on the arrow bar (e.g. inside bordered cards). */
	controlsInset?: number;
}

/**
 * Horizontal ScrollView with tap-to-scroll Left / Right arrow buttons and a subtle
 * position track whenever content overflows horizontally. Keeps sideways reading
 * effortless even when nested inside a vertical page ScrollView.
 */
export function HorizontalScrollFrame({ children, style, contentContainerStyle, hue, controlsInset = 0 }: HorizontalScrollFrameProps) {
	const t = useTheme();
	const ref = useRef<ScrollView>(null);
	const [containerW, setContainerW] = useState(0);
	const [contentW, setContentW] = useState(0);
	const [scrollX, setScrollX] = useState(0);

	const maxScroll = Math.max(0, contentW - containerW);
	const canScroll = containerW > 0 && maxScroll > 6;
	const canLeft = scrollX > 4;
	const canRight = scrollX < maxScroll - 4;

	const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
		setScrollX(e.nativeEvent.contentOffset.x);
	}, []);

	const nudge = useCallback(
		(dir: -1 | 1) => {
			if (!ref.current || !canScroll) return;
			const step = Math.max(120, Math.round(containerW * 0.68));
			const next = Math.max(0, Math.min(maxScroll, scrollX + dir * step));
			setScrollX(next);
			ref.current.scrollTo({ x: next, animated: true });
		},
		[canScroll, containerW, maxScroll, scrollX]
	);

	const thumbPct = canScroll ? Math.max(18, Math.min(100, (containerW / contentW) * 100)) : 100;
	const leftPct = canScroll && maxScroll > 0 ? (Math.min(Math.max(scrollX, 0), maxScroll) / maxScroll) * (100 - thumbPct) : 0;
	const accent = hue?.base ?? t.accent;

	return (
		<View style={{ gap: 8 }}>
			<ScrollView
				ref={ref}
				horizontal
				nestedScrollEnabled
				directionalLockEnabled
				showsHorizontalScrollIndicator={false}
				scrollEventThrottle={16}
				onLayout={(e) => setContainerW(e.nativeEvent.layout.width)}
				onContentSizeChange={(w) => setContentW(w)}
				onScroll={onScroll}
				style={style}
				contentContainerStyle={contentContainerStyle}
			>
				{children}
			</ScrollView>

			{canScroll ? (
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: controlsInset }}>
					<View style={{ flex: 1, height: 4, borderRadius: 99, backgroundColor: t.line, overflow: 'hidden' }}>
						<View
							style={{
								position: 'absolute',
								top: 0,
								bottom: 0,
								left: `${leftPct}%`,
								width: `${thumbPct}%`,
								borderRadius: 99,
								backgroundColor: alpha(accent, 0.72)
							}}
						/>
					</View>
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
						<Press
							haptic
							disabled={!canLeft}
							onPress={() => nudge(-1)}
							hitSlop={8}
							accessibilityRole="button"
							accessibilityLabel="Scroll left"
							style={{
								width: 32,
								height: 32,
								borderRadius: radius.pill,
								alignItems: 'center',
								justifyContent: 'center',
								backgroundColor: canLeft ? t.surface2 : t.surface,
								borderWidth: hair,
								borderColor: canLeft ? alpha(accent, 0.4) : t.line,
								opacity: canLeft ? 1 : 0.34
							}}
						>
							<ChevronLeft size={16} color={canLeft ? (hue?.ink ?? t.fg) : t.muted} />
						</Press>
						<Press
							haptic
							disabled={!canRight}
							onPress={() => nudge(1)}
							hitSlop={8}
							accessibilityRole="button"
							accessibilityLabel="Scroll right"
							style={{
								width: 32,
								height: 32,
								borderRadius: radius.pill,
								alignItems: 'center',
								justifyContent: 'center',
								backgroundColor: canRight ? t.surface2 : t.surface,
								borderWidth: hair,
								borderColor: canRight ? alpha(accent, 0.4) : t.line,
								opacity: canRight ? 1 : 0.34
							}}
						>
							<ChevronRight size={16} color={canRight ? (hue?.ink ?? t.fg) : t.muted} />
						</Press>
					</View>
				</View>
			) : null}
		</View>
	);
}
