import { COMMON_PROPERTIES, Snapping } from "../common";
import { MockBehaviorConfig } from "../test/mock-behavior-config";
import { MockCursorEvent } from "../test/mock-cursor-event";
import { BehaviorConfig } from "./base.behavior";
import { ClickBoundingBoxBehavior } from "./click-bounding-box.behavior";
import { MutateFeatureBehavior } from "./mutate-feature.behavior";
import { NearestPointerTargetBehavior } from "./nearest-pointer-target.behavior";
import { PixelDistanceBehavior } from "./pixel-distance.behavior";
import { SnappingBehavior } from "./snapping.behavior";

type SnappingOptions = {
	allowLineSnapping?: boolean;
	allowDegreeSnapping?: boolean;
	showGuidanceByDefault?: boolean;
};

const createSnappingBehavior = (
	config: BehaviorConfig,
	options: SnappingOptions = {},
) => {
	const mutateFeature = new MutateFeatureBehavior(config, {
		validate: undefined,
	});
	const nearestTarget = new NearestPointerTargetBehavior(
		config,
		new PixelDistanceBehavior(config),
		new ClickBoundingBoxBehavior(config),
	);

	return new SnappingBehavior(config, options, mutateFeature, nearestTarget);
};

const createPolygon = (
	config: BehaviorConfig,
	coordinates: [number, number][],
	mode = config.mode,
) => {
	const [featureId] = config.store.create([
		{
			geometry: { type: "Polygon", coordinates: [coordinates] },
			properties: { mode },
		},
	]);
	return featureId;
};

describe("SnappingBehavior", () => {
	describe("getSnappedCoordinate", () => {
		it("returns undefined when snapping is not configured", () => {
			const config = MockBehaviorConfig("test");
			const behavior = createSnappingBehavior(config);

			expect(
				behavior.getSnappedCoordinate(
					MockCursorEvent({ lng: 0, lat: 0 }),
					undefined,
					{ currentCoordinate: 0 },
				),
			).toBeUndefined();
		});

		it("snaps to a coordinate from another matching feature, excluding the current feature", () => {
			const config = MockBehaviorConfig("test");
			const behavior = createSnappingBehavior(config);
			const currentId = createPolygon(config, [
				[0, 0],
				[0, 1],
				[1, 1],
				[0, 0],
			]);
			createPolygon(
				config,
				[
					[0.5, 0],
					[0.5, 1],
					[1, 1],
					[0.5, 0],
				],
				"test",
			);
			createPolygon(
				config,
				[
					[0.1, 0],
					[0.1, 1],
					[1, 1],
					[0.1, 0],
				],
				"other",
			);

			const snapped = behavior.getSnappedCoordinate(
				MockCursorEvent({ lng: 0.05, lat: 0 }),
				{ toCoordinate: true },
				{ currentId, currentCoordinate: 1 },
			);

			expect(snapped).toEqual([0.5, 0]);
		});

		it("gives feature snapping precedence over coordinate snapping and custom snapping precedence over both", () => {
			const config = MockBehaviorConfig("test");
			const behavior = createSnappingBehavior(config);
			createPolygon(config, [
				[0, 0],
				[0, 1],
				[1, 1],
				[0, 0],
			]);
			config.store.create([
				{
					geometry: { type: "Point", coordinates: [0.5, 0] },
					properties: { mode: "other" },
				},
			]);
			const event = MockCursorEvent({ lng: 0.05, lat: 0 });
			const snapping: Snapping = {
				toCoordinate: true,
				toFeature: {
					filter: (feature) => feature.geometry.type === "Point",
					toLine: false,
				},
			};

			expect(
				behavior.getSnappedCoordinate(event, snapping, {
					currentCoordinate: 0,
				}),
			).toEqual([0.5, 0]);

			expect(
				behavior.getSnappedCoordinate(
					event,
					{
						...snapping,
						toCustom: () => [2, 3],
					},
					{ currentCoordinate: 0 },
				),
			).toEqual([2, 3]);
		});

		it("only snaps to lines when line snapping is enabled", () => {
			const config = MockBehaviorConfig("test");
			config.store.create([
				{
					geometry: {
						type: "LineString",
						coordinates: [
							[0, 0],
							[2, 0],
						],
					},
					properties: { mode: "test" },
				},
			]);
			const event = MockCursorEvent({ lng: 1, lat: 0.2 });

			const disabled = createSnappingBehavior(config);
			expect(
				disabled.getSnappedCoordinate(
					event,
					{ toLine: true },
					{ currentCoordinate: 0 },
				),
			).toBeUndefined();

			const enabled = createSnappingBehavior(config, {
				allowLineSnapping: true,
			});
			expect(
				enabled.getSnappedCoordinate(
					event,
					{ toLine: true },
					{ currentCoordinate: 0 },
				),
			).toEqual([1, 0]);
		});

		it("only snaps to degrees when degree snapping is enabled", () => {
			const config = MockBehaviorConfig("test");
			const [currentId] = config.store.create([
				{
					geometry: {
						type: "LineString",
						coordinates: [
							[0, 0],
							[1, 0],
						],
					},
					properties: { mode: "test" },
				},
			]);
			const event = MockCursorEvent({ lng: 2, lat: 0.2 });
			const context = { currentId, currentCoordinate: 2 };
			const snapping: Snapping = { toDegree: { degree: 90 } };

			expect(
				createSnappingBehavior(config).getSnappedCoordinate(
					event,
					snapping,
					context,
				),
			).toBeUndefined();

			expect(
				createSnappingBehavior(config, {
					allowDegreeSnapping: true,
				}).getSnappedCoordinate(event, snapping, context),
			).toEqual([2, 0]);
		});
	});

	describe("getEditableTarget", () => {
		it("prefers a coordinate over a line and otherwise returns a line target", () => {
			const config = MockBehaviorConfig("test");
			const behavior = createSnappingBehavior(config, {
				allowLineSnapping: true,
			});
			config.store.create([
				{
					geometry: {
						type: "LineString",
						coordinates: [
							[0, 0],
							[2, 0],
						],
					},
					properties: { mode: "test" },
				},
			]);

			expect(
				behavior.getEditableTarget(
					MockCursorEvent({ lng: 0.05, lat: 0 }),
					() => true,
				),
			).toMatchObject({
				coordinate: [0, 0],
				type: "coordinate",
			});
			expect(
				behavior.getEditableTarget(
					MockCursorEvent({ lng: 1, lat: 0.2 }),
					() => true,
				),
			).toMatchObject({
				coordinate: [1, 0],
				type: "line",
			});
		});
	});

	describe("guidance points", () => {
		it("creates, updates, and clears the snapping guidance point", () => {
			const config = MockBehaviorConfig("test");
			const behavior = createSnappingBehavior(config);

			expect(behavior.hasGuidancePoint).toBe(false);
			behavior.updateGuidancePoint([1, 2]);
			expect(behavior.hasGuidancePoint).toBe(true);

			const [guidancePoint] = config.store.copyAll();
			expect(guidancePoint.properties[COMMON_PROPERTIES.SNAPPING_POINT]).toBe(
				true,
			);
			expect(guidancePoint.geometry).toEqual({
				type: "Point",
				coordinates: [1, 2],
			});

			behavior.updateGuidancePoint([3, 4]);
			expect(config.store.copyAll()[0].geometry).toEqual({
				type: "Point",
				coordinates: [3, 4],
			});

			behavior.updateGuidancePoint([5, 6], false);
			expect(behavior.hasGuidancePoint).toBe(false);
			expect(config.store.copyAll()).toHaveLength(0);
		});

		it("does not create a guidance point when disabled by default", () => {
			const config = MockBehaviorConfig("test");
			const behavior = createSnappingBehavior(config, {
				showGuidanceByDefault: false,
			});

			behavior.updateGuidancePoint([1, 2]);

			expect(behavior.hasGuidancePoint).toBe(false);
			expect(config.store.copyAll()).toHaveLength(0);
		});
	});
});
