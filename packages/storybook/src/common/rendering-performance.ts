import { limitPrecision } from "../../../terra-draw/src/geometry/limit-decimal-precision";
import {
	TerraDraw,
	TerraDrawPointMode,
	type GeoJSONStoreFeatures,
} from "../../../terra-draw/src/terra-draw";
import { DefaultZoom, LocationNewYork, Story } from "./config";
import "./rendering-performance.css";

const { centerLng, centerLat } = LocationNewYork;
const duration = 5000;

function setupBenchmark(draw: TerraDraw, container: HTMLElement) {
	const panel = document.createElement("section");
	panel.className = "td-benchmark";
	panel.innerHTML = `
		<form>
			<label>Points<select name="points">
				<option>100</option><option selected>1000</option><option>5000</option>
			</select></label>
			<label>Updates per frame<select name="updates">
				<option>1</option><option>10</option><option selected>50</option><option>100</option>
			</select></label>
			<label>Target<select name="target">
				<option value="one">One point</option><option value="many">Distinct points</option>
			</select></label>
			<button type="submit">Run 5 seconds</button>
		</form>
		<div class="td-metrics">
			<span>Frame rate<strong>—</strong></span>
			<span>p95 frame interval<strong>—</strong></span>
			<span>Mean burst time<strong>—</strong></span>
			<span>Total updates<strong>—</strong></span>
		</div>
		<progress max="${duration}" value="0" aria-label="Run progress"></progress>
		<small role="status"></small>
	`;
	container.prepend(panel);
	const form = panel.querySelector("form")!;
	const button = form.querySelector("button")!;
	const [points, updates, target] = form.querySelectorAll("select");
	const [fps, p95, cpu, count] = panel.querySelectorAll("strong");
	const progress = panel.querySelector("progress")!;
	const status = panel.querySelector("small")!;
	let frame: number | undefined;
	let ids: (number | string)[] = [];
	let active = 1;

	function clearMetrics() {
		for (const metric of [fps, p95, cpu, count]) {
			metric.textContent = "—";
		}
		progress.value = 0;
	}

	function reset() {
		draw.clear();
		const size = Number(points.value);
		active = target.value === "one" ? 1 : Number(updates.value);
		const columns = Math.ceil(Math.sqrt(size * 1.6));
		const rows = Math.ceil(size / columns);
		const features = Array.from(
			{ length: size },
			(_, i): GeoJSONStoreFeatures => ({
				type: "Feature",
				properties: { mode: "point", moving: i < active },
				geometry: {
					type: "Point",
					coordinates: [
						limitPrecision(
							centerLng + (((i % columns) + 0.5) / columns - 0.5) * 0.102,
						),
						limitPrecision(
							centerLat +
								((Math.floor(i / columns) + 0.5) / rows - 0.5) * 0.046,
						),
					],
				},
			}),
		);
		for (let i = 0; i < active; i++) {
			features[i].geometry.coordinates = position(i, 0);
		}
		ids = draw.addFeatures(features).map((result) => {
			if (!result.valid || result.id === undefined) {
				throw new Error("Unable to load benchmark points");
			}
			return result.id;
		});
		clearMetrics();
		status.textContent =
			"Orange points move. Burst time excludes deferred rendering. Frame intervals include other browser work.";
	}

	function position(i: number, elapsed: number) {
		const angle = 2 * Math.PI * (i / active + elapsed / 3000);
		return [
			limitPrecision(centerLng + 0.036 * Math.cos(angle)),
			limitPrecision(centerLat + 0.015 * Math.sin(angle)),
		];
	}

	function onVisibilityChange() {
		if (document.hidden) {
			finish("Interrupted. Run again with the story visible.");
		}
	}

	function finish(message: string) {
		document.removeEventListener("visibilitychange", onVisibilityChange);
		if (frame !== undefined) {
			cancelAnimationFrame(frame);
		}
		frame = undefined;
		for (const select of form.querySelectorAll("select")) {
			select.disabled = false;
		}
		button.textContent = "Run 5 seconds";
		status.textContent = message;
	}

	form.onchange = reset;
	form.onsubmit = (event) => {
		event.preventDefault();
		if (frame !== undefined) {
			finish("Stopped. Run again to restart the same workload.");
			return;
		}

		const burst = Number(updates.value);
		const intervals: number[] = [];
		let start: number | undefined;
		let previous: number;
		let lastReport = 0;
		let apiTime = 0;
		for (const select of form.querySelectorAll("select")) {
			select.disabled = true;
		}
		button.textContent = "Stop";
		status.textContent =
			"Running… Keep this tab visible for consistent results.";

		function tick(now: number) {
			if (!panel.isConnected || document.hidden) {
				finish("Interrupted. Run again with the story visible.");
				return;
			}
			if (start === undefined) {
				start = now;
			}
			const elapsed = now - start;
			if (previous !== undefined) {
				intervals.push(now - previous);
			}
			previous = now;
			if (elapsed - lastReport >= 250 || elapsed >= duration) {
				const sorted = [...intervals].sort((a, b) => a - b);
				fps.textContent =
					((intervals.length * 1000) / elapsed).toFixed(1) + " fps";
				p95.textContent =
					sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(1) + " ms";
				cpu.textContent = (apiTime / intervals.length).toFixed(2) + " ms";
				count.textContent = (intervals.length * burst).toLocaleString();
				progress.value = elapsed;
				lastReport = elapsed;
			}
			if (elapsed >= duration) {
				finish(
					"Complete. Burst time excludes deferred rendering. Frame intervals include other browser work.",
				);
				return;
			}

			const burstStart = performance.now();
			for (let i = 0; i < burst; i++) {
				const index = i % active;
				draw.updateFeatureGeometry(ids[index], {
					type: "Point",
					coordinates: position(index, elapsed + i / burst),
				});
			}
			apiTime += performance.now() - burstStart;
			// Register after the edits so the adapter flushes before the next sample.
			frame = requestAnimationFrame(tick);
		}

		clearMetrics();
		document.addEventListener("visibilitychange", onVisibilityChange);
		frame = requestAnimationFrame(tick);
	};
	reset();
}

export const RenderingPerformance: Story = {
	parameters: { controls: { disable: true } },
	args: {
		id: "rendering-performance",
		...LocationNewYork,
		...DefaultZoom,
		width: "100%",
		height: "440px",
		showButtons: false,
		modes: [
			() =>
				new TerraDrawPointMode({
					styles: {
						pointColor: (feature) =>
							feature.properties.moving ? "#f4511e" : "#2164a6",
						pointWidth: (feature) => (feature.properties.moving ? 6 : 2),
						pointOutlineWidth: 0,
					},
				}),
		],
		afterRender: setupBenchmark,
	},
};
