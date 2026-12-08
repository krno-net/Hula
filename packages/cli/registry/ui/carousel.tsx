// shadcn-html carousel, as a React port of carousel.js: one slide at a time with smooth TweenService slide animation, previous / next, dots or a counter.
import React, { useEffect, useRef, useState } from "@rbxts/react";
import { TweenService } from "@rbxts/services";
import { Hula } from "@hula/core";

const SLIDE_TWEEN = new TweenInfo(0.28, Enum.EasingStyle.Cubic, Enum.EasingDirection.Out);

export function Carousel(props: {
	slides: React.Element[];
	label?: string;
	indicator?: "dots" | "counter";
	loop?: boolean;
	orientation?: "horizontal" | "vertical";
}) {
	const [index, setIndex] = useState(0);
	const trackRef = useRef<Frame>();
	const mountedRef = useRef(false);
	const count = math.max(props.slides.size(), 1);
	const vertical = props.orientation === "vertical";
	const go = (to: number) => setIndex(props.loop ? (to + count) % count : math.clamp(to, 0, count - 1));

	useEffect(() => {
		const track = trackRef.current;
		if (track === undefined) return;
		const targetPos = vertical
			? UDim2.fromOffset(0, -index * math.round(track.AbsoluteSize.Y / count))
			: UDim2.fromScale(-index, 0);
		if (!mountedRef.current) {
			mountedRef.current = true;
			track.Position = targetPos;
			return;
		}
		const tween = TweenService.Create(track, SLIDE_TWEEN, { Position: targetPos });
		tween.Play();
		return () => tween.Cancel();
	}, [index, vertical, count]);

	return (
		<div class="carousel" role="region" aria-roledescription="carousel" aria-label={props.label} data-orientation={props.orientation}>
			<div class="carousel-viewport" style="display: block; overflow: hidden">
				<frame
					key="carousel-track"
					ref={trackRef}
					BackgroundTransparency={1}
					BorderSizePixel={0}
					Size={vertical ? new UDim2(1, 0, 0, 0) : new UDim2(count, 0, 0, 0)}
					AutomaticSize={Enum.AutomaticSize.Y}
				>
					<uilistlayout
						SortOrder={Enum.SortOrder.LayoutOrder}
						FillDirection={vertical ? Enum.FillDirection.Vertical : Enum.FillDirection.Horizontal}
					/>
					{props.slides.map((slide, i) => (
						<frame
							key={`slide-${i}`}
							LayoutOrder={i}
							BackgroundTransparency={1}
							BorderSizePixel={0}
							Size={vertical ? new UDim2(1, 0, 0, 0) : new UDim2(1 / count, 0, 0, 0)}
							AutomaticSize={Enum.AutomaticSize.Y}
						>
							<div class="carousel-slide" role="group" aria-roledescription="slide">
								{slide}
							</div>
						</frame>
					))}
				</frame>
			</div>
			<button class="carousel-prev" aria-label="Previous slide" disabled={!props.loop && index === 0} onClick={() => go(index - 1)}>
				‹
			</button>
			<button class="carousel-next" aria-label="Next slide" disabled={!props.loop && index === count - 1} onClick={() => go(index + 1)}>
				›
			</button>
			{props.indicator === "dots" ? (
				<div class="carousel-dots" role="group" aria-label="Choose slide to display">
					{props.slides.map((_, i) => (
						<button key={`dot-${i}`} class="carousel-dot" aria-current={i === index ? "true" : undefined} onClick={() => go(i)} />
					))}
				</div>
			) : props.indicator === "counter" ? (
				<div class="carousel-counter">{`${index + 1} / ${count}`}</div>
			) : undefined}
		</div>
	);
}
