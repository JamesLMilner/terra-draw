import { Feature, Polygon } from "geojson";
import {
	lngLatToWebMercatorXY,
	webMercatorXYToLngLat,
} from "./project/web-mercator";
import { webMercatorCentroid } from "./web-mercator-centroid";

describe("webMercatorCentroid", () => {
	it("returns the web mercator center correctly for polygon", () => {
		const result = webMercatorCentroid({
			type: "Feature",
			properties: {},
			geometry: {
				coordinates: [
					[
						[60.15177901043299, 18.599398042438764],
						[60.15177901043299, 12.900268744312697],
						[63.75086634124065, 12.900268744312697],
						[63.75086634124065, 18.599398042438764],
						[60.15177901043299, 18.599398042438764],
					],
				],
				type: "Polygon",
			},
		});

		expect(result.x).toBeCloseTo(6896389.694243949);
		expect(result.y).toBeCloseTo(1778084.1594212381);
	});

	it("returns the web mercator center correctly for polygon deterministically for the environment", () => {
		const polygon = {
			type: "Feature",
			properties: {},
			geometry: {
				coordinates: [
					[
						[60.15177901043299, 18.599398042438764],
						[60.15177901043299, 12.900268744312697],
						[63.75086634124065, 12.900268744312697],
						[63.75086634124065, 18.599398042438764],
						[60.15177901043299, 18.599398042438764],
					],
				],
				type: "Polygon",
			},
		} as Feature<Polygon>;
		const result = webMercatorCentroid(polygon);
		const result2 = webMercatorCentroid(polygon);

		expect(result.x).toEqual(result2.x);
		expect(result.y).toEqual(result2.y);
	});

	it.each([1, 10, 100])(
		"returns the center of a %i meter square far from the origin",
		(size) => {
			const center = lngLatToWebMercatorXY(100, 50);
			const corner = (x: number, y: number) => {
				const { lng, lat } = webMercatorXYToLngLat(
					center.x + (x * size) / 2,
					center.y + (y * size) / 2,
				);
				return [lng, lat];
			};

			const result = webMercatorCentroid({
				type: "Feature",
				properties: {},
				geometry: {
					coordinates: [
						[
							corner(-1, -1),
							corner(1, -1),
							corner(1, 1),
							corner(-1, 1),
							corner(-1, -1),
						],
					],
					type: "Polygon",
				},
			});

			expect(result.x).toBeCloseTo(center.x, 3);
			expect(result.y).toBeCloseTo(center.y, 3);
		},
	);

	it("returns the web mercator center correctly for linestring", () => {
		const result = webMercatorCentroid({
			type: "Feature",
			properties: {},
			geometry: {
				coordinates: [
					[60.15177901043299, 18.599398042438764],
					[60.15177901043299, 12.900268744312697],
					[63.75086634124065, 12.900268744312697],
				],
				type: "LineString",
			},
		});

		expect(result.x).toBeCloseTo(6829614.932746265);
		expect(result.y).toBeCloseTo(1668169.6040318909);
	});
});
