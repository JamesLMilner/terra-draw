import { ellipse } from "./create-ellipse";

describe("ellipse longitudes stay within [-180, 180] near the antimeridian", () => {
	it("globe ellipse around a centre near +180° wraps longitudes to [-180, 180]", () => {
		const result = ellipse({
			center: [179, 0],
			xRadiusKilometers: 500,
			yRadiusKilometers: 200,
			coordinatePrecision: 9,
		});
		for (const [lon] of result.geometry.coordinates[0]) {
			expect(lon).toBeGreaterThanOrEqual(-180);
			expect(lon).toBeLessThanOrEqual(180);
		}
	});

	it("globe ellipse around a centre near -180° wraps longitudes to [-180, 180]", () => {
		const result = ellipse({
			center: [-179, 0],
			xRadiusKilometers: 500,
			yRadiusKilometers: 200,
			coordinatePrecision: 9,
		});
		for (const [lon] of result.geometry.coordinates[0]) {
			expect(lon).toBeGreaterThanOrEqual(-180);
			expect(lon).toBeLessThanOrEqual(180);
		}
	});
});
