// Interactive performance & visual fidelity stress tests for Hula + shadcn-html.
import React, { memo, useEffect, useRef, useState } from "@rbxts/react";
import { RunService } from "@rbxts/services";
import { Hula, useHulaDocument } from "@hula/core";

interface Metrics {
	fps: number;
	avgMs: number;
	maxMs: number;
	lookups: number;
	hitPct: number;
}

/** Live rolling 30-frame FPS and StyleEngine cache HUD. */
export const FpsBadge = memo(() => {
	const doc = useHulaDocument();
	const [fps, setFps] = useState(60);

	useEffect(() => {
		let frames = 0;
		let elapsed = 0;
		const conn = RunService.RenderStepped.Connect((dt) => {
			frames++;
			elapsed += dt;
			if (elapsed >= 0.5) {
				setFps(math.round(frames / elapsed));
				frames = 0;
				elapsed = 0;
			}
		});
		return () => conn.Disconnect();
	}, []);

	const stats = doc?.engine.stats;
	const hitPct = stats !== undefined && stats.lookups > 0 ? math.floor((stats.hits / stats.lookups) * 100) : 100;
	return (
		<div class="row">
			<span class="badge" data-variant={fps >= 50 ? "secondary" : "destructive"}>
				{fps} FPS
			</span>
			<span class="muted small">Cache {hitPct}%</span>
		</div>
	);
});

const ChurnCard = memo(({ index, tick }: { index: number; tick: number }) => {
	const pct = ((tick * 7 + index * 13) % 100) + 1;
	return (
		<div class="card stress-card">
			<div class="line">
				<span class="small">Worker #{index + 1}</span>
				<span class="badge" data-variant={pct > 75 ? "default" : "secondary"}>
					{pct}%
				</span>
			</div>
			<progress class="progress" value={pct} max={100} />
		</div>
	);
});

const HoverGrid = memo(({ count }: { count: number }) => {
	const items: React.Element[] = [];
	for (let i = 0; i < count; i++) {
		const variant = i % 4 === 0 ? "default" : i % 4 === 1 ? "secondary" : i % 4 === 2 ? "outline" : "ghost";
		items.push(
			<button key={i} class="btn" data-variant={variant} data-size="sm">
				Item {i + 1}
			</button>,
		);
	}
	return <div class="stress-grid">{items}</div>;
});

export function StressTest() {
	const doc = useHulaDocument();
	const [metrics, setMetrics] = useState<Metrics>({ fps: 60, avgMs: 16.6, maxMs: 16.6, lookups: 0, hitPct: 100 });
	const [buttonCount, setButtonCount] = useState(120);
	const [churning, setChurning] = useState(false);
	const [churnCount, setChurnCount] = useState(24);
	const [tick, setTick] = useState(0);
	const [tab, setTab] = useState("overview");
	const maxDtRef = useRef(0);

	useEffect(() => {
		let frames = 0;
		let elapsed = 0;
		const conn = RunService.RenderStepped.Connect((dt) => {
			frames++;
			elapsed += dt;
			if (dt > maxDtRef.current) maxDtRef.current = dt;
			if (elapsed >= 0.5) {
				const avgMs = (elapsed / frames) * 1000;
				const maxMs = maxDtRef.current * 1000;
				maxDtRef.current = 0;
				const stats = doc?.engine.stats;
				const lookups = stats?.lookups ?? 0;
				const hitPct = lookups > 0 ? math.floor(((stats?.hits ?? 0) / lookups) * 100) : 100;
				setMetrics({
					fps: math.round(frames / elapsed),
					avgMs: math.floor(avgMs * 10) / 10,
					maxMs: math.floor(maxMs * 10) / 10,
					lookups,
					hitPct,
				});
				frames = 0;
				elapsed = 0;
			}
		});
		return () => conn.Disconnect();
	}, [doc]);

	useEffect(() => {
		if (!churning) return;
		let alive = true;
		task.spawn(() => {
			while (alive) {
				task.wait(0.1);
				if (!alive) break;
				setTick((n) => n + 1);
			}
		});
		return () => {
			alive = false;
		};
	}, [churning]);

	const churnCards: React.Element[] = [];
	for (let i = 0; i < churnCount; i++) churnCards.push(<ChurnCard key={i} index={i} tick={tick} />);

	return (
		<div class="page">
			<div class="container stack">
				<div class="page-head">
					<div>
						<h1 class="page-title">Performance &amp; Fidelity Stress Test</h1>
						<p class="muted">Measure hover/re-render FPS, StyleEngine cache efficiency, AutoSize borders, CSS Grid, and shadows.</p>
					</div>
				</div>

				{/* Live Telemetry */}
				<div class="stress-metrics">
					<div class="card stress-stat">
						<span class="muted small">Frame Rate</span>
						<span class="stress-value">{metrics.fps} FPS</span>
					</div>
					<div class="card stress-stat">
						<span class="muted small">Avg Frame Time</span>
						<span class="stress-value">{metrics.avgMs} ms</span>
					</div>
					<div class="card stress-stat">
						<span class="muted small">Worst Spike (0.5s)</span>
						<span class="stress-value">{metrics.maxMs} ms</span>
					</div>
					<div class="card stress-stat">
						<span class="muted small">Style Cache Hit Rate</span>
						<span class="stress-value">{metrics.hitPct}%</span>
					</div>
				</div>

				{/* Visual Fidelity Verification */}
				<div class="card panel">
					<div class="panel-head">
						<div>
							<h3 class="card-title">Roblox-to-CSS Fidelity Checks</h3>
							<p class="card-description">Line tabs (AutoSize + one-sided border), rounded clipping, shadows, icons, and focus rings.</p>
						</div>
					</div>
					<div class="demo-row">
						<div class="tab-list" role="tablist" data-variant="line">
							{(["overview", "analytics", "reports", "notifications"] as const).map((id) => (
								<button
									key={id}
									class="tab-trigger"
									role="tab"
									aria-selected={tab === id ? "true" : "false"}
									onClick={() => setTab(id)}
								>
									{id}
								</button>
							))}
						</div>
						<div class="row">
							<svg data-icon="check" style="width: 16px; height: 16px" />
							<svg data-icon="search" style="width: 16px; height: 16px" />
							<svg data-icon="settings" style="width: 16px; height: 16px" />
							<svg data-icon="star" style="width: 16px; height: 16px" />
						</div>
						<input class="input" placeholder="Click to test focus ring + IBeam cursor" style="width: 260px" />
					</div>
				</div>

				{/* Test 1: Interactive Hover & Cursor Grid */}
				<div class="card panel">
					<div class="panel-head">
						<div>
							<h3 class="card-title">1. Interactive Button Grid ({buttonCount} buttons)</h3>
							<p class="card-description">Sweep the mouse across the grid to stress :hover state isolation, transitions, and CursorManager.</p>
						</div>
						<div class="row">
							{[60, 120, 300, 600].map((n) => (
								<button
									key={n}
									class="btn"
									data-size="sm"
									data-variant={buttonCount === n ? "default" : "outline"}
									onClick={() => setButtonCount(n)}
								>
									{n}
								</button>
							))}
						</div>
					</div>
					<HoverGrid count={buttonCount} />
				</div>

				{/* Test 2: Rapid State Churn in CSS Grid */}
				<div class="card panel">
					<div class="panel-head">
						<div>
							<h3 class="card-title">2. 10Hz State Churn ({churnCount} Grid Cards)</h3>
							<p class="card-description">Continuously updates progress bars and badges inside a 3-column CSS Grid.</p>
						</div>
						<div class="row">
							{[12, 24, 48, 96].map((n) => (
								<button
									key={n}
									class="btn"
									data-size="sm"
									data-variant={churnCount === n ? "secondary" : "outline"}
									onClick={() => setChurnCount(n)}
								>
									{n}
								</button>
							))}
							<button class="btn" data-size="sm" data-variant={churning ? "destructive" : "default"} onClick={() => setChurning(!churning)}>
								{churning ? "Stop Churn" : "Start Churn"}
							</button>
						</div>
					</div>
					<div class="stress-cards-grid">{churnCards}</div>
				</div>
			</div>
		</div>
	);
}
