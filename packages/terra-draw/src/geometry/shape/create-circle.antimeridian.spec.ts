import { circle } from "./create-circle";

describe("circle longitudes stay within [-180, 180] near the antimeridian", () => {
	it("globe circle around a centre near +180° wraps longitudes to [-180, 180]", () => {
		const result = circle({
			center: [179, 0],
			radiusKilometers: 500,
			coordinatePrecision: 9,
		});
		for (const [lon] of result.geometry.coordinates[0]) {
			expect(lon).toBeGreaterThanOrEqual(-180);
			expect(lon).toBeLessThanOrEqual(180);
		}
	});

	it("globe circle around a centre near -180° wraps longitudes to [-180, 180]", () => {
		const result = circle({
			center: [-179, 0],
			radiusKilometers: 500,
			coordinatePrecision: 9,
		});
		for (const [lon] of result.geometry.coordinates[0]) {
			expect(lon).toBeGreaterThanOrEqual(-180);
			expect(lon).toBeLessThanOrEqual(180);
		}
	});
});
