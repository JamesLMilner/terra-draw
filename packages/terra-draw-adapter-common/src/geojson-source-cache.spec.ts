import type { TerraDrawChanges, GeoJSONStoreFeatures } from "terra-draw";
import { GeoJSONSourceCache } from "./geojson-source-cache";

const empty: TerraDrawChanges = {
	created: [],
	updated: [],
	unchanged: [],
	deletedIds: [],
};

const point = (id: number, x = 1): GeoJSONStoreFeatures => ({
	id,
	type: "Feature",
	properties: { mode: "point" },
	geometry: { type: "Point", coordinates: [x, 2] },
});

const line: GeoJSONStoreFeatures = {
	...point(1),
	geometry: {
		type: "LineString",
		coordinates: [
			[0, 0],
			[1, 1],
		],
	},
};

describe("GeoJSONSourceCache", () => {
	it("empties the old source when an ID changes geometry and keeps styles off the input", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		const style = (feature: GeoJSONStoreFeatures) => {
			feature.properties.color = "red";
		};
		const original = point(1);
		cache.update({ ...empty, created: [original] }, false, style, setData);
		expect(original.properties).toEqual({ mode: "point" });
		setData.mockClear();
		cache.update({ ...empty, updated: [line] }, false, style, setData);
		expect(setData).toHaveBeenCalledTimes(2);
		expect(setData).toHaveBeenCalledWith("Point", []);
		expect(setData).toHaveBeenCalledWith("LineString", [
			{ ...line, properties: { ...line.properties, color: "red" } },
		]);
	});

	it("updates only the affected source on deletion without restyling survivors", () => {
		const cache = new GeoJSONSourceCache();
		const style = jest.fn();
		const setData = jest.fn();
		cache.update(
			{ ...empty, created: [point(0), point(1)] },
			false,
			style,
			setData,
		);
		style.mockClear();
		setData.mockClear();

		cache.update({ ...empty, deletedIds: [0] }, false, style, setData);
		expect(style).not.toHaveBeenCalled();
		expect(setData).toHaveBeenCalledTimes(1);
		expect(setData).toHaveBeenCalledWith("Point", [point(1)]);
	});

	it("clears the last feature of a source even during a restyle", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		cache.update({ ...empty, created: [point(0)] }, false, jest.fn(), setData);
		setData.mockClear();
		cache.update({ ...empty, deletedIds: [0] }, true, jest.fn(), setData);
		expect(setData).toHaveBeenCalledTimes(1);
		expect(setData).toHaveBeenCalledWith("Point", []);
	});

	it("skips cached unchanged features outside a restyle", () => {
		const cache = new GeoJSONSourceCache();
		const style = jest.fn();
		const setData = jest.fn();
		cache.update({ ...empty, created: [point(1)] }, false, style, setData);
		style.mockClear();

		cache.update(
			{ ...empty, updated: [point(2)], unchanged: [point(1)] },
			false,
			style,
			setData,
		);
		expect(style).toHaveBeenCalledTimes(1);
		expect(setData).toHaveBeenLastCalledWith("Point", [point(1), point(2)]);
	});

	it("ignores features without an ID instead of caching an undeletable entry", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		const anonymous = { ...point(1), id: undefined };
		cache.update(
			{ ...empty, created: [anonymous, point(0)] },
			false,
			jest.fn(),
			setData,
		);
		expect(setData).toHaveBeenCalledWith("Point", [point(0)]);
	});

	it("does not revive a deleted ID from a stale unchanged snapshot", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		cache.update({ ...empty, created: [point(1)] }, false, jest.fn(), setData);
		cache.update(
			{ ...empty, deletedIds: [1], unchanged: [point(1)] },
			true,
			jest.fn(),
			setData,
		);
		expect(setData).toHaveBeenLastCalledWith("Point", []);
	});

	it("still clears the old geometry source after a failed style callback", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		cache.update({ ...empty, created: [point(1)] }, false, jest.fn(), setData);
		const changes = { ...empty, updated: [line] };
		const fail = () => {
			throw new Error("invalid style");
		};
		expect(() => cache.update(changes, false, fail, setData)).toThrow(
			"invalid style",
		);

		cache.update(changes, false, jest.fn(), setData);
		expect(setData).toHaveBeenCalledWith("Point", []);
		expect(setData).toHaveBeenCalledWith("LineString", [line]);
	});

	it("retries a failed source deletion without restyling survivors", () => {
		const cache = new GeoJSONSourceCache();
		const style = jest.fn();
		const setData = jest.fn();
		cache.update({ ...empty, created: [point(1)] }, false, style, setData);
		setData.mockImplementationOnce(() => {
			throw new Error("source unavailable");
		});
		const remove = () =>
			cache.update({ ...empty, deletedIds: [1] }, false, style, setData);
		expect(remove).toThrow("source unavailable");
		setData.mockClear();
		remove();
		expect(setData).toHaveBeenCalledWith("Point", []);
		expect(style).toHaveBeenCalledTimes(1);
	});

	it("does not move a cached feature back to a stale unchanged geometry", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		cache.update({ ...empty, created: [line] }, false, jest.fn(), setData);
		setData.mockClear();
		cache.update(
			{ ...empty, unchanged: [point(1)] },
			false,
			jest.fn(),
			setData,
		);
		expect(setData).not.toHaveBeenCalled();
	});

	it("ignores a stale update for a deleted ID but allows explicit recreation", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		cache.update({ ...empty, created: [point(1)] }, false, jest.fn(), setData);
		cache.update(
			{ ...empty, deletedIds: [1], updated: [point(1, 9)] },
			false,
			jest.fn(),
			setData,
		);
		expect(setData).toHaveBeenLastCalledWith("Point", []);
		cache.update(
			{ ...empty, deletedIds: [1], created: [line] },
			false,
			jest.fn(),
			setData,
		);
		expect(setData).toHaveBeenLastCalledWith("LineString", [line]);
	});

	it("keeps the newer geometry when styling triggers a nested update", () => {
		const cache = new GeoJSONSourceCache();
		const sources = new Map<string, GeoJSONStoreFeatures[]>();
		const publish = (type: string, features: GeoJSONStoreFeatures[]) =>
			sources.set(type, features);
		cache.update({ ...empty, created: [point(1)] }, false, jest.fn(), publish);

		const style = () =>
			cache.update({ ...empty, updated: [line] }, false, jest.fn(), publish);
		cache.update({ ...empty, updated: [point(1, 9)] }, false, style, publish);

		expect(Array.from(sources.values()).flat()).toEqual([line]);
	});

	it("does not restore a later feature deleted while styling a batch", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		const style = jest.fn().mockImplementationOnce(() => {
			cache.update({ ...empty, deletedIds: [2] }, false, jest.fn(), setData);
		});
		cache.update(
			{ ...empty, created: [point(1), point(2)] },
			false,
			style,
			setData,
		);
		expect(setData).toHaveBeenLastCalledWith("Point", [point(1)]);
	});

	it("refreshes cached styles when geometry is unchanged", () => {
		const cache = new GeoJSONSourceCache();
		const setData = jest.fn();
		const original = point(1);
		cache.update({ ...empty, created: [original] }, false, jest.fn(), setData);
		setData.mockClear();

		cache.update(
			{ ...empty, unchanged: [original] },
			true,
			(feature) => {
				feature.properties.color = "blue";
			},
			setData,
		);
		expect(setData).toHaveBeenCalledTimes(1);
		expect(setData).toHaveBeenCalledWith("Point", [
			{ ...original, properties: { ...original.properties, color: "blue" } },
		]);
	});
});
