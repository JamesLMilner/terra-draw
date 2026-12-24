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
		const line: GeoJSONStoreFeatures = {
			...original,
			geometry: {
				type: "LineString",
				coordinates: [
					[0, 0],
					[1, 1],
				],
			},
		};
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
