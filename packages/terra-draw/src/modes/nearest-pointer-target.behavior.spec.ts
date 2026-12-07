import { createStorePolygon } from "../test/create-store-features";
import { MockBehaviorConfig } from "../test/mock-behavior-config";
import { MockCursorEvent } from "../test/mock-cursor-event";
import { BehaviorConfig } from "./base.behavior";
import { ClickBoundingBoxBehavior } from "./click-bounding-box.behavior";
import { PixelDistanceBehavior } from "./pixel-distance.behavior";
import { NearestPointerTargetBehavior } from "./nearest-pointer-target.behavior";

describe("NearestPointerTargetBehavior", () => {
	describe("constructor", () => {
		it("constructs", () => {
			const config = MockBehaviorConfig("test");
			new NearestPointerTargetBehavior(
				config,
				new PixelDistanceBehavior(config),
				new ClickBoundingBoxBehavior(config),
			);
		});
	});

	describe("api", () => {
		let config: BehaviorConfig;
		let nearestTarget: NearestPointerTargetBehavior;

		beforeEach(() => {
			config = MockBehaviorConfig("test");
			nearestTarget = new NearestPointerTargetBehavior(
				config,
				new PixelDistanceBehavior(config),
				new ClickBoundingBoxBehavior(config),
			);
		});

		describe("findCoordinateAtPointer", () => {
			it("returns no coordinate if none is near the pointer", () => {
				const hit = nearestTarget.findCoordinateAtPointer(
					MockCursorEvent({ lng: 0, lat: 0 }),
				);

				expect(hit.coordinate).toBeUndefined();
			});

			it("returns the feature and index of a polygon coordinate", () => {
				const id = createStorePolygon(config);

				const hit = nearestTarget.findCoordinateAtPointer(
					MockCursorEvent({ lng: 0, lat: 0 }),
				);

				expect(hit).toMatchObject({
					coordinate: [0, 0],
					featureId: id,
					featureCoordinateIndex: 0,
				});
			});

			it("finds the coordinate of a point feature", () => {
				config.store.create([
					{
						geometry: {
							type: "Point",
							coordinates: [10, 10],
						},
						properties: {
							mode: "test",
						},
					},
				]);

				const hit = nearestTarget.findCoordinateAtPointer(
					MockCursorEvent({ lng: 10, lat: 10 }),
				);

				expect(hit.coordinate).toStrictEqual([10, 10]);
			});
		});
	});
});
