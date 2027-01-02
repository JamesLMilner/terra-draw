/**
 * @jest-environment jsdom
 */
import { Polygon } from "geojson";
import { TerraDrawBaseAdapter } from "./common/base.adapter";
import {
	COMMON_PROPERTIES,
	SELECT_PROPERTIES,
	type TerraDrawCallbacks,
} from "./common";
import { FeatureId } from "./extend";
import {
	GeoJSONStoreFeatures,
	GeoJSONStoreGeometries,
	TerraDraw,
	TerraDrawModeUndoRedo,
	TerraDrawLineStringMode,
	TerraDrawPointMode,
	TerraDrawPolygonMode,
	TerraDrawUndoRedoKeyboardShortcuts,
	TerraDrawSelectMode,
} from "./terra-draw";
import { TerraDrawSessionUndoRedo } from "./undo-redo/session-undo-redo";
import { TerraDrawTestAdapter } from "./terra-draw.extensions.spec";
import { MockKeyboardEvent } from "./test/mock-keyboard-event";
import { MockCursorEvent } from "./test/mock-cursor-event";

describe("Terra Draw", () => {
	let adapter: TerraDrawTestAdapter;

	beforeAll(() => {
		adapter = new TerraDrawTestAdapter({
			lib: {},
			coordinatePrecision: 9,
		});
	});

	describe("constructing with custom mode names", () => {
		it("should not allow changing to the original mode name if it has custom name", () => {
			const polygonMode = new TerraDrawPolygonMode({
				modeName: "new-polygon",
			});
			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();

			// The new mode name should be valid
			expect(() => draw.setMode("new-polygon")).not.toThrow();

			// The previous mode name should no longer be valid
			expect(() => draw.setMode("polygon")).toThrow(
				"No mode with this name present",
			);
		});

		it("should ensure that multiple instances of the same mode can coexist", () => {
			const polygonMode = new TerraDrawPolygonMode();
			const polygonModeNew = new TerraDrawPolygonMode({
				modeName: "new-polygon",
			});
			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode, polygonModeNew],
			});

			draw.start();

			// Switch to the new mode name
			draw.setMode("polygon");

			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			let features = draw.getSnapshot();
			expect(features.length).toBe(3);
			expect(features[0].geometry.type).toEqual("Polygon");
			expect(features[0].properties[COMMON_PROPERTIES.MODE]).toEqual("polygon");
			expect(features[1].geometry.type).toEqual("Point");
			expect(features[1].properties[COMMON_PROPERTIES.CLOSING_POINT]).toEqual(
				true,
			);
			expect(features[1].properties[COMMON_PROPERTIES.MODE]).toEqual("polygon");
			expect(features[2].geometry.type).toEqual("Point");
			expect(features[2].properties[COMMON_PROPERTIES.CLOSING_POINT]).toEqual(
				true,
			);
			expect(features[2].properties[COMMON_PROPERTIES.MODE]).toEqual("polygon");

			// Not technically needed but for clarity we have wiped all features
			draw.clear();

			draw.setMode("new-polygon");

			polygonModeNew.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonModeNew.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			polygonModeNew.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			features = draw.getSnapshot();
			expect(features.length).toBe(3);
			expect(features[0].geometry.type).toEqual("Polygon");
			expect(features[0].properties[COMMON_PROPERTIES.MODE]).toEqual(
				"new-polygon",
			);
			expect(features[1].geometry.type).toEqual("Point");
			expect(features[1].properties[COMMON_PROPERTIES.CLOSING_POINT]).toEqual(
				true,
			);
			expect(features[1].properties[COMMON_PROPERTIES.MODE]).toEqual(
				"new-polygon",
			);
			expect(features[2].geometry.type).toEqual("Point");
			expect(features[2].properties[COMMON_PROPERTIES.CLOSING_POINT]).toEqual(
				true,
			);
			expect(features[2].properties[COMMON_PROPERTIES.MODE]).toEqual(
				"new-polygon",
			);
		});
	});

	describe("addFeatures", () => {
		it("rejects features with properties that are not valid JSON", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const result = draw.addFeatures(
				[{ bar: undefined }, new Date(), BigInt(1), undefined].map((foo) => ({
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: { mode: "point", foo: foo as unknown as string },
				})),
			);

			expect(result.map(({ valid }) => valid)).toEqual([
				false,
				false,
				false,
				true,
			]);
			expect(result[0].reason).toBe(
				"Invalid JSON value provided for property foo",
			);
			expect(draw.getSnapshot()).toHaveLength(1);
		});

		it("respects the default id strategy", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const result = draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(result[0].valid).toBe(true);
			expect(typeof result[0].id).toBe("string");
			const snapshot = draw.getSnapshot();
			expect(typeof snapshot[0].id).toBe("string");
			expect(snapshot[0].id).toHaveLength(36);
		});

		it("respects the user defined id strategy", () => {
			let id = 1;

			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
				idStrategy: {
					isValidId: (id) => typeof id === "number" && Number.isInteger(id),
					getId: () => id++,
				},
			});

			draw.start();

			const result = draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(result[0].valid).toBe(true);
			expect(result[0].id).toBe(1);

			const snapshot = draw.getSnapshot();
			expect(typeof snapshot[0].id).toBe("number");
			expect(snapshot[0].id).toBe(1);
		});

		it("returns invalid feature when a duplicate feature id is added", () => {
			const draw = new TerraDraw({
				adapter: adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			expect(
				draw.addFeatures([
					{
						id: "e90e54ea-0a63-407e-b433-08717009d9f6",
						type: "Feature",
						geometry: {
							type: "Point",
							coordinates: [-25.431289673, 34.355907891],
						},
						properties: {
							mode: "point",
						},
					},
					{
						id: "e90e54ea-0a63-407e-b433-08717009d9f6",
						type: "Feature",
						geometry: {
							type: "Point",
							coordinates: [-26.431289673, 34.355907891],
						},
						properties: {
							mode: "point",
						},
					},
				]),
			).toEqual([
				{
					id: "e90e54ea-0a63-407e-b433-08717009d9f6",
					valid: true,
				},
				{
					id: "e90e54ea-0a63-407e-b433-08717009d9f6",
					reason:
						"Feature already exists with this id: e90e54ea-0a63-407e-b433-08717009d9f6",
					valid: false,
				},
			]);
		});

		it("returns invalid feature when an incorrect id strategy is used", () => {
			const draw = new TerraDraw({
				adapter: adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			expect(
				draw.addFeatures([
					{
						id: 1,
						type: "Feature",
						geometry: {
							type: "Point",
							coordinates: [-25.431289673, 34.355907891],
						},
						properties: {
							mode: "point",
						},
					},
					{
						id: 2,
						type: "Feature",
						geometry: {
							type: "Point",
							coordinates: [-26.431289673, 34.355907891],
						},
						properties: {
							mode: "point",
						},
					},
				]),
			).toEqual([
				{
					id: 1,
					reason: "Feature must match the id strategy (default is UUID4)",
					valid: false,
				},
				{
					id: 2,
					reason: "Feature must match the id strategy (default is UUID4)",
					valid: false,
				},
			]);
		});

		it("returns invalid feature when the modes do not match any instantiated modes", () => {
			const draw = new TerraDraw({
				adapter: adapter,
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			expect(
				draw.addFeatures([
					{
						type: "Feature",
						geometry: {
							type: "Point",
							coordinates: [-25.431289673, 34.355907891],
						},
						properties: {
							mode: "point",
						},
					},
					{
						type: "Feature",
						geometry: {
							type: "Point",
							coordinates: [-26.431289673, 34.355907891],
						},
						properties: {
							mode: "rectangle",
						},
					},
				]),
			).toEqual([
				{
					id: expect.any(String),
					reason: "point mode is not in the list of instantiated modes",
					valid: false,
				},
				{
					id: expect.any(String),
					reason: "rectangle mode is not in the list of instantiated modes",
					valid: false,
				},
			]);
		});

		it("returns valid false if the coordinate precision is excessive", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();

			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(result.valid).toBe(false);
			expect(result.reason).toBe(
				"Feature has coordinates with excessive precision",
			);

			expect(onChange).not.toHaveBeenCalled();
		});

		it("returns valid false instead of hanging for a coordinate value below 1e-308", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 9,
				}),
				modes: [new TerraDrawPointMode()],
			});

			const onChange = jest.fn();

			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [1e-320, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(result.valid).toBe(false);
			expect(result.reason).toBe(
				"Feature has coordinates with excessive precision",
			);

			expect(onChange).not.toHaveBeenCalled();
		});

		it("returns valid true if the coordinate precision is exactly the adapter coordinate precision", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 9,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();

			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(result.valid).toBe(true);
			expect(result.reason).toBe(undefined);

			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith([expect.any(String)], "create", {
				origin: "api",
			});
		});

		it("throws an error if not enabled", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();

			draw.on("change", onChange);

			draw.start();
			draw.stop();

			expect(() => {
				draw.addFeatures([
					{
						id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
						type: "Feature",
						geometry: {
							type: "Point",
							coordinates: [-25, 34],
						},
						properties: {
							mode: "point",
						},
					},
				]);
			}).toThrow("Terra Draw is not enabled");

			expect(onChange).not.toHaveBeenCalled();
		});
	});

	describe("getFeatureId", () => {
		it("respects the default id strategy", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const featureId = draw.getFeatureId();
			expect(typeof featureId).toBe("string");
			expect(featureId).toHaveLength(36);

			const featureId2 = draw.getFeatureId();
			expect(typeof featureId2).toBe("string");
			expect(featureId2).toHaveLength(36);

			expect(featureId).not.toBe(featureId2);
		});

		it("respects the user defined id strategy", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
				idStrategy: {
					isValidId: (id) => typeof id === "number" && Number.isInteger(id),
					getId: (function () {
						let id = 0;
						return function () {
							return ++id;
						};
					})(),
				},
			});

			draw.start();

			const featureId = draw.getFeatureId();
			expect(typeof featureId).toBe("number");
			expect(featureId).toBe(1);

			const featureId2 = draw.getFeatureId();
			expect(typeof featureId2).toBe("number");
			expect(featureId2).toBe(2);

			expect(featureId).not.toBe(featureId2);
		});
	});

	describe("hasFeature", () => {
		it("returns true if there is a feature with a given id", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();
			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			const id = draw.getSnapshot()[0].id as string;

			expect(draw.hasFeature(id)).toBe(true);
		});

		it("returns false if there is no feature with a given id", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			expect(draw.hasFeature("f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8")).toBe(
				false,
			);
		});
	});

	describe("getSnapshotFeature", () => {
		it("returns the correct feature for an id", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();
			const [result] = draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			const feature = draw.getSnapshotFeature(result.id as FeatureId);

			expect(feature).toEqual({
				geometry: {
					coordinates: [-25.431289673, 34.355907891],
					type: "Point",
				},
				id: expect.any(String),
				properties: {
					mode: "point",
				},
				type: "Feature",
			});
		});

		it("returns undefined if feature does not exist for an id", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const feature = draw.getSnapshotFeature(0);

			expect(feature).toEqual(undefined);
		});
	});

	describe("updateModeOptions", () => {
		it("updates the mode options", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			draw.updateModeOptions("point", {
				editable: true,
				cursors: { start: "move" },
			});
		});

		it("updates the mode styles", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			const onStyleChange = jest.fn();

			const onChange = jest.fn((_, type) => {
				if (type === "styling") {
					onStyleChange();
				}
			});

			draw.on("change", onChange);

			draw.start();

			draw.updateModeOptions<typeof TerraDrawPointMode>("point", {
				styles: {
					pointWidth: 5,
					pointColor: "#000000",
					pointOutlineColor: "#000000",
					pointOutlineWidth: 2,
					editedPointColor: "#000000",
					editedPointWidth: 5,
					editedPointOutlineColor: "#000000",
					editedPointOutlineWidth: 2,
				},
			});

			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onStyleChange).toHaveBeenCalledTimes(1);
		});

		it("renders the style change with the new styles", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const [{ id }] = draw.addFeatures([
				{
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: { mode: "point" },
				},
			]);

			// Adapters can style features straight away when render is called,
			// so the new styles need to be in place by then
			const renderedColors: string[] = [];
			jest.spyOn(adapter, "render").mockImplementation((changes, styling) => {
				changes.unchanged
					.filter((feature) => feature.id === id)
					.forEach((feature) => {
						renderedColors.push(styling.point(feature).pointColor);
					});
			});

			draw.updateModeOptions<typeof TerraDrawPointMode>("point", {
				styles: { pointColor: "#ff0000" },
			});

			expect(renderedColors).toEqual(["#ff0000"]);
		});
	});

	describe("selectFeature", () => {
		it("throws an error if there is no select mode present", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();
			draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(() => {
				draw.selectFeature("f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8");
			}).toThrow("No select mode defined in instance");
		});

		it("returns false if there is no feature with a given id", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			draw.start();
			draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			draw.selectFeature("f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8");

			const snapshot = draw.getSnapshot();
			expect(snapshot.length).toBe(1);

			const feature = draw.getSnapshot()[0];
			expect(feature.properties.selected).toBe(true);
		});

		describe("multiple select modes", () => {
			const featureId = "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8";

			const getGuidanceFeatures = (
				feature: GeoJSONStoreFeatures<GeoJSONStoreGeometries>,
			) =>
				feature.properties[SELECT_PROPERTIES.SELECTION_POINT] ||
				feature.properties[SELECT_PROPERTIES.MID_POINT];

			const createPointFeature = (): GeoJSONStoreFeatures => ({
				id: featureId,
				type: "Feature",
				geometry: {
					type: "Point",
					coordinates: [-25.431289673, 34.355907891],
				},
				properties: {
					mode: "point",
				},
			});

			const createPolygonFeature = (): GeoJSONStoreFeatures => ({
				id: featureId,
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[-25.431289673, 34.355907891],
							[-25.531289673, 34.455907891],
							[-25.631289673, 34.355907891],
							[-25.431289673, 34.355907891],
						],
					],
				},
				properties: {
					mode: "polygon",
				},
			});

			const selectModePointFlags = {
				flags: {
					point: {
						feature: { draggable: true },
					},
				},
			};

			const alternateSelectModePointFlags = {
				modeName: "alternate-select",
				flags: {
					point: {
						feature: { draggable: true },
					},
				},
			};

			const selectModePolygonFlags = {
				flags: {
					polygon: {
						feature: {
							coordinates: {
								draggable: true,
								midpoints: true,
							},
						},
					},
				},
			};

			const alternateSelectModePolygonFlags = {
				modeName: "alternate-select",
				flags: {
					polygon: {
						feature: {
							coordinates: {
								draggable: true,
								midpoints: false,
							},
						},
					},
				},
			};

			it("uses the first select mode by default when multiple are provided", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPointMode(),
						new TerraDrawSelectMode(selectModePointFlags),
						new TerraDrawSelectMode(alternateSelectModePointFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPointFeature()]);

				draw.selectFeature(featureId);

				expect(draw.getMode()).toBe("select");
			});

			it("uses constructor order for default select mode when alternate-select is listed first", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPointMode(),
						new TerraDrawSelectMode(alternateSelectModePointFlags),
						new TerraDrawSelectMode(selectModePointFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPointFeature()]);

				draw.selectFeature(featureId);

				expect(draw.getMode()).toBe("alternate-select");
			});

			it("uses the provided select mode when passed to selectFeature", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPointMode(),
						new TerraDrawSelectMode(selectModePointFlags),
						new TerraDrawSelectMode(alternateSelectModePointFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPointFeature()]);

				draw.selectFeature(featureId, "alternate-select");

				expect(draw.getMode()).toBe("alternate-select");
			});

			it("keeps the active select mode when selecting again without an explicit mode", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(alternateSelectModePolygonFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId, "alternate-select");
				expect(draw.getMode()).toBe("alternate-select");

				const firstSelectionGuidanceFeatures = draw
					.getSnapshot()
					.filter(getGuidanceFeatures);

				expect(firstSelectionGuidanceFeatures).toHaveLength(3);

				draw.selectFeature(featureId);

				expect(draw.getMode()).toBe("alternate-select");

				const secondSelectionGuidanceFeatures = draw
					.getSnapshot()
					.filter(getGuidanceFeatures);

				expect(secondSelectionGuidanceFeatures).toHaveLength(3);
			});

			it("does not re-trigger selection side effects when selecting the same feature in the active select mode", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(alternateSelectModePolygonFlags),
					],
				});

				const onSelect = jest.fn();
				draw.on("select", onSelect);

				draw.start();
				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId, "alternate-select");

				expect(draw.getMode()).toBe("alternate-select");
				expect(onSelect).toHaveBeenCalledTimes(1);

				const firstSelectionGuidanceFeatures = draw
					.getSnapshot()
					.filter(getGuidanceFeatures);

				expect(firstSelectionGuidanceFeatures).toHaveLength(3);

				draw.selectFeature(featureId);

				expect(draw.getMode()).toBe("alternate-select");
				expect(onSelect).toHaveBeenCalledTimes(1);

				const secondSelectionGuidanceFeatures = draw
					.getSnapshot()
					.filter(getGuidanceFeatures);

				expect(secondSelectionGuidanceFeatures).toHaveLength(3);
			});

			it("switches from initial select mode to alternate select mode when passed to selectFeature", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPointMode(),
						new TerraDrawSelectMode(selectModePointFlags),
						new TerraDrawSelectMode(alternateSelectModePointFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPointFeature()]);

				draw.setMode("select");
				expect(draw.getMode()).toBe("select");

				draw.selectFeature(featureId, "alternate-select");

				expect(draw.getMode()).toBe("alternate-select");
			});

			it("deselects correctly regardless of select mode", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(alternateSelectModePolygonFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId);
				draw.deselectFeature(featureId);

				const snapshot = draw.getSnapshot();
				const selectedFeature = draw.getSnapshotFeature(featureId);
				const guidanceFeatures = snapshot.filter(getGuidanceFeatures);

				expect(selectedFeature?.properties[SELECT_PROPERTIES.SELECTED]).toBe(
					false,
				);
				expect(guidanceFeatures).toHaveLength(0);

				draw.selectFeature(featureId, "alternate-select");
				draw.deselectFeature(featureId);

				const snapshotAlternate = draw.getSnapshot();
				const selectedFeatureAlternate = draw.getSnapshotFeature(featureId);
				const guidanceFeaturesAlternate =
					snapshotAlternate.filter(getGuidanceFeatures);

				expect(
					selectedFeatureAlternate?.properties[SELECT_PROPERTIES.SELECTED],
				).toBe(false);
				expect(guidanceFeaturesAlternate).toHaveLength(0);
			});

			it("correctly handles removing all associated guidance features regardless of select mode", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(alternateSelectModePolygonFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId);
				draw.removeFeatures([featureId]);

				expect(draw.getSnapshot()).toHaveLength(0);

				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId, "alternate-select");
				draw.removeFeatures([featureId]);

				expect(draw.getSnapshot()).toHaveLength(0);
			});

			it("keeps the feature selected when switching from 'select' to 'alternate-select'", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(alternateSelectModePolygonFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId);
				expect(draw.getMode()).toBe("select");

				const selectedFeatureBeforeSwitch = draw.getSnapshotFeature(featureId);
				expect(
					selectedFeatureBeforeSwitch?.properties[SELECT_PROPERTIES.SELECTED],
				).toBe(true);

				const selectGuidanceFeatures = draw
					.getSnapshot()
					.filter(getGuidanceFeatures);

				expect(selectGuidanceFeatures).toHaveLength(6);

				draw.selectFeature(featureId, "alternate-select");
				expect(draw.getMode()).toBe("alternate-select");

				const selectedFeatureAfterSwitch = draw.getSnapshotFeature(featureId);
				expect(
					selectedFeatureAfterSwitch?.properties[SELECT_PROPERTIES.SELECTED],
				).toBe(true);

				const alernateSelectGuidanceFeatures = draw
					.getSnapshot()
					.filter(getGuidanceFeatures);

				expect(alernateSelectGuidanceFeatures).toHaveLength(3);
			});

			it("uses 'alternate-select' selected styling when feature was selected in 'alternate-select'", () => {
				const render = jest.spyOn(adapter, "render");

				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode({
							...alternateSelectModePolygonFlags,
							styles: {
								selectedPolygonColor: "#000000",
							},
						}),
					],
				});

				draw.start();
				const polygon = createPolygonFeature();
				draw.addFeatures([polygon]);

				draw.selectFeature(featureId, "alternate-select");

				const selectedFeature = draw.getSnapshotFeature(
					featureId,
				) as GeoJSONStoreFeatures<Polygon>;
				expect(selectedFeature?.properties[SELECT_PROPERTIES.SELECTED]).toBe(
					true,
				);

				const styling = render.mock.calls[render.mock.calls.length - 1][1];

				expect(
					styling["alternate-select"](selectedFeature).polygonFillColor,
				).toBe("#000000");
			});

			it("is idempotent when selecting the same feature across select modes", () => {
				const alternateSelectModePolygonFlagsWithMidPoints = {
					modeName: "alternate-select",
					flags: {
						polygon: {
							feature: {
								coordinates: {
									draggable: true,
									midpoints: true,
								},
							},
						},
					},
				};

				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(
							alternateSelectModePolygonFlagsWithMidPoints,
						),
					],
				});

				draw.start();
				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId);

				expect(draw.getMode()).toBe("select");

				const firstSelectionSnapshot = draw.getSnapshot();
				const firstSelectionGuidanceFeatures =
					firstSelectionSnapshot.filter(getGuidanceFeatures);

				expect(firstSelectionGuidanceFeatures.length).toBe(6);

				draw.selectFeature(featureId, "alternate-select");

				expect(draw.getMode()).toBe("alternate-select");

				const secondSelectionSnapshot = draw.getSnapshot();
				const secondSelectionGuidanceFeatures =
					secondSelectionSnapshot.filter(getGuidanceFeatures);

				expect(secondSelectionGuidanceFeatures.length).toBe(
					firstSelectionGuidanceFeatures.length,
				);
				expect(
					secondSelectionSnapshot.filter((feature) => feature.id === featureId),
				).toHaveLength(1);
			});

			it("honors the respective modes flags when selecting the same feature across select modes", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(alternateSelectModePolygonFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPolygonFeature()]);

				draw.selectFeature(featureId);

				expect(draw.getMode()).toBe("select");

				const firstSelectionSnapshot = draw.getSnapshot();
				const firstSelectionGuidanceFeatures =
					firstSelectionSnapshot.filter(getGuidanceFeatures);

				expect(firstSelectionGuidanceFeatures.length).toBe(6);

				draw.selectFeature(featureId, "alternate-select");

				expect(draw.getMode()).toBe("alternate-select");

				const secondSelectionSnapshot = draw.getSnapshot();
				const secondSelectionGuidanceFeatures =
					secondSelectionSnapshot.filter(getGuidanceFeatures);

				expect(secondSelectionGuidanceFeatures.length).toBe(3);
				expect(
					secondSelectionSnapshot.filter((feature) => feature.id === featureId),
				).toHaveLength(1);

				draw.selectFeature(featureId, "select");

				const thirdSelectionSnapshot = draw.getSnapshot();
				const thirdSelectionGuidanceFeatures =
					thirdSelectionSnapshot.filter(getGuidanceFeatures);

				expect(thirdSelectionGuidanceFeatures.length).toBe(6);
				expect(
					thirdSelectionSnapshot.filter((feature) => feature.id === featureId),
				).toHaveLength(1);
			});

			it("throws an error if an unknown select mode is provided", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPointMode(),
						new TerraDrawSelectMode(selectModePointFlags),
						new TerraDrawSelectMode(alternateSelectModePointFlags),
					],
				});

				draw.start();
				draw.addFeatures([createPointFeature()]);

				expect(() => {
					draw.selectFeature(featureId, "missing");
				}).toThrow("No select mode with this name present: missing");

				expect(draw.getMode()).toBe("static");
			});

			it("does not deselect the selected feature when a different id is provided", () => {
				const draw = new TerraDraw({
					adapter,
					modes: [
						new TerraDrawPolygonMode(),
						new TerraDrawSelectMode(selectModePolygonFlags),
						new TerraDrawSelectMode(alternateSelectModePolygonFlags),
					],
				});

				const otherFeatureId = "07cbeb25-d7af-4aa7-9f98-0f4f4ed7f999";

				draw.start();
				draw.addFeatures([
					createPolygonFeature(),
					{
						...createPolygonFeature(),
						id: otherFeatureId,
					},
				]);

				draw.selectFeature(featureId, "alternate-select");
				expect(draw.getMode()).toBe("alternate-select");

				draw.deselectFeature(otherFeatureId);

				const selectedFeature = draw.getSnapshotFeature(featureId);
				expect(selectedFeature?.properties[SELECT_PROPERTIES.SELECTED]).toBe(
					true,
				);

				const guidanceFeatures = draw.getSnapshot().filter(getGuidanceFeatures);

				expect(guidanceFeatures).toHaveLength(3);
			});
		});
	});

	describe("removeFeatures", () => {
		it("correctly removes a feature as expected", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(onChange).toHaveBeenCalledTimes(1);

			expect(result.valid).toBe(true);

			draw.removeFeatures([result.id as FeatureId]);

			expect(onChange).toHaveBeenCalledTimes(2);
			expect(onChange).toHaveBeenCalledWith([result.id], "delete", {
				origin: "api",
			});

			expect(draw.getSnapshot()).toHaveLength(0);
		});

		it("correctly cleans up linestring mode when a currently drawn feature is removed midway through drawing", () => {
			const linestringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
				}),
				modes: [linestringMode],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			draw.setMode("linestring");

			linestringMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));

			const currentFeature = draw
				.getSnapshot()
				.find(
					(feature) => feature.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING],
				) as GeoJSONStoreFeatures;

			draw.removeFeatures([currentFeature.id as FeatureId]);

			const afterRemoveFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);
			expect(afterRemoveFeatures.length).toBe(0);

			expect(() => {
				linestringMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));
			}).not.toThrow();
		});

		it("correctly cleans up a linestring mode when a currently drawn feature and closing point are removed midway through drawing", () => {
			const linestringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
				}),
				modes: [linestringMode],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			draw.setMode("linestring");

			linestringMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));
			linestringMode.onClick(MockCursorEvent({ lng: -25, lat: 35 }));

			const currentFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);

			expect(currentFeatures.length).toBe(2);

			draw.removeFeatures(currentFeatures);

			const afterRemoveFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);
			expect(afterRemoveFeatures.length).toBe(0);

			linestringMode.onClick(MockCursorEvent({ lng: -25, lat: 35 }));

			const afterFeatures = draw.getSnapshot().map(({ id }) => id as FeatureId);
			expect(afterFeatures.length).toBe(1);
		});

		it("correctly cleans up polygon mode when a currently drawn feature is removed midway through drawing", () => {
			const polygonMode = new TerraDrawPolygonMode({
				showCoordinatePoints: true,
			});
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
				}),
				modes: [polygonMode],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			draw.setMode("polygon");

			polygonMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));

			const currentFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);
			expect(currentFeatures.length).toBe(4);

			const currentFeature = draw
				.getSnapshot()
				.find(
					(feature) => feature.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING],
				) as GeoJSONStoreFeatures;

			draw.removeFeatures([currentFeature.id as FeatureId]);

			const afterRemoveFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);
			expect(afterRemoveFeatures.length).toBe(0);

			expect(() => {
				polygonMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));
			}).not.toThrow();
		});

		it("correctly cleans up a polygon mode when a currently drawn feature and closing point are removed midway through drawing", () => {
			const polygonMode = new TerraDrawPolygonMode({
				showCoordinatePoints: true,
			});
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
				}),
				modes: [polygonMode],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			draw.setMode("polygon");

			polygonMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));
			polygonMode.onClick(MockCursorEvent({ lng: -25, lat: 35 }));

			const currentFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);
			expect(currentFeatures.length).toBe(4);

			draw.removeFeatures(currentFeatures);

			const afterRemoveFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);
			expect(afterRemoveFeatures.length).toBe(0);

			polygonMode.onClick(MockCursorEvent({ lng: -25, lat: 35 }));

			const clickAfterRemoveFeatures = draw
				.getSnapshot()
				.map(({ id }) => id as FeatureId);
			expect(clickAfterRemoveFeatures.length).toBe(4);
		});

		it("throws an error if not enabled", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(onChange).toHaveBeenCalledTimes(1);

			expect(result.valid).toBe(true);

			draw.stop();

			expect(() => {
				draw.removeFeatures([result.id as FeatureId]);
			}).toThrow("Terra Draw is not enabled");
		});

		it("throws an error trying to remove non-existent feature", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			draw.start();

			expect(() => {
				draw.removeFeatures(["123" as FeatureId]);
			}).toThrow("No feature with id 123, can not delete");
		});

		it("removes coordinate points and selection points if they are present", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPolygonMode({ showCoordinatePoints: true }),
					new TerraDrawSelectMode({
						flags: {
							polygon: {
								feature: {
									draggable: true,
									coordinates: {
										draggable: true,
										deletable: true,
										midpoints: true,
									},
								},
							},
						},
					}),
				],
			});

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			expect(result.valid).toBe(true);

			draw.setMode("select");

			draw.selectFeature(result.id as FeatureId);

			// 4 selection points, 4 coordinate points, 4 midpoints, 1 polygon = 13
			expect(draw.getSnapshot()).toHaveLength(13);

			draw.removeFeatures([result.id as FeatureId]);

			expect(draw.getSnapshot()).toHaveLength(0);
		});

		it("can handle removing and re-adding a polygon when showCoordinatePoints is true", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPolygonMode({ showCoordinatePoints: true }),
					new TerraDrawSelectMode({
						flags: {
							polygon: {
								feature: {
									draggable: true,
									coordinates: {
										draggable: true,
										deletable: true,
										midpoints: true,
									},
								},
							},
						},
					}),
				],
			});

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			expect(result.valid).toBe(true);

			draw.setMode("select");

			draw.selectFeature(result.id as FeatureId);

			// 4 selection points, 4 coordinate points, 4 midpoints, 1 polygon = 13
			expect(draw.getSnapshot()).toHaveLength(13);

			const polygon = draw.getSnapshotFeature(result.id as FeatureId);

			if (!polygon) {
				throw new Error("Polygon not found");
			}

			draw.removeFeatures([result.id as FeatureId]);

			draw.addFeatures([polygon]);

			expect(draw.getSnapshot()).toHaveLength(5);
		});
	});

	describe("updateFeatureProperties", () => {
		const baseFeature = {
			id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
			type: "Feature",
			geometry: {
				type: "Polygon",
				coordinates: [
					[
						[25, 34],
						[26, 35],
						[27, 34],
						[25, 34],
					],
				],
			},
			properties: {
				mode: "polygon",
			},
		} as GeoJSONStoreFeatures;

		it("correctly updates a feature property", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			draw.addFeatures([{ ...baseFeature }]);

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: "customValue",
			});

			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe("customValue");
		});

		it("correctly updates a feature property multiple times", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			draw.addFeatures([{ ...baseFeature }]);

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: "customValue",
			});

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: "newCustomValue",
			});

			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe("newCustomValue");
		});

		it("unsets a feature property if undefined is passed", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			draw.addFeatures([{ ...baseFeature }]);

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: "customValue",
			});

			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe("customValue");

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: undefined,
			});

			expect(baseFeature.hasOwnProperty("customProperty")).toBe(false);
		});

		it("fails to update a feature property if the property is a reserved internal property", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			draw.addFeatures([{ ...baseFeature }]);

			[
				...Object.values(COMMON_PROPERTIES),
				...Object.values(SELECT_PROPERTIES),
			].forEach((property) => {
				expect(() => {
					draw.updateFeatureProperties(baseFeature.id as FeatureId, {
						[property]: "customValue",
					});
				}).toThrow(
					`You are trying to update a reserved property name: ${property}. Please choose another name.`,
				);
			});
		});

		it("fails to update a feature property if the passed value is not valid JSON", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			draw.addFeatures([{ ...baseFeature }]);

			[
				Symbol(),
				new Map(),
				new Set(),
				new Date(),
				new Int32Array(),
				new WeakMap(),
				new ArrayBuffer(0),
				new Float32Array(),
				new Uint8Array(),
				new BigInt64Array(),
				() => {},
				NaN,
				Infinity,
				-Infinity,
				{ a: () => {} },
				{ a: undefined },
				{ a: Symbol() },
				[undefined],
			].forEach((value) => {
				expect(() => {
					draw.updateFeatureProperties(baseFeature.id as FeatureId, {
						customProperty: value as unknown as string,
					});
				}).toThrow(`Invalid JSON value provided for property customProperty`);

				expect(() => {
					draw.updateFeatureProperties(baseFeature.id as FeatureId, {
						customProperty: {
							nestedCustomProperty: value as unknown as string,
						},
					});
				}).toThrow(`Invalid JSON value provided for property customProperty`);
			});
		});

		it("correctly updates multiple feature properties", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			draw.addFeatures([{ ...baseFeature }]);

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: "customValue",
				anotherProperty: "anotherValue",
			});

			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe("customValue");
			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.anotherProperty,
			).toBe("anotherValue");
		});

		it("fails to update multiple feature properties if any property is reserved", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
			});

			draw.start();

			draw.addFeatures([{ ...baseFeature }]);

			expect(() => {
				draw.updateFeatureProperties(baseFeature.id as FeatureId, {
					customProperty: "customValue",
					anotherProperty: "anotherValue",
					[COMMON_PROPERTIES.MODE]: "point",
				});
			}).toThrow(
				`You are trying to update a reserved property name: ${COMMON_PROPERTIES.MODE}. Please choose another name.`,
			);

			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe(undefined);
			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.anotherProperty,
			).toBe(undefined);
		});

		it("records property edits for session undo/redo", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			draw.addFeatures([{ ...baseFeature }]);

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: "customValue",
			});

			expect(draw.canUndo()).toBe(true);
			expect(draw.canRedo()).toBe(false);
			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe("customValue");

			expect(draw.undo()).toBe(true);
			expect(draw.canUndo()).toBe(true);
			expect(draw.canRedo()).toBe(true);
			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe(undefined);

			expect(draw.canRedo()).toBe(true);
			expect(draw.redo()).toBe(true);
			expect(draw.canUndo()).toBe(true);
			expect(draw.canRedo()).toBe(false);
			expect(
				draw.getSnapshotFeature(baseFeature.id as FeatureId)?.properties
					.customProperty,
			).toBe("customValue");
		});

		it("emits one history push and no finish callback for api property updates", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			const onFinish = jest.fn();
			const onHistory = jest.fn();

			draw.on("finish", onFinish);
			draw.on("history", onHistory);

			draw.start();
			draw.addFeatures([{ ...baseFeature }]);

			onFinish.mockClear();
			onHistory.mockClear();

			draw.updateFeatureProperties(baseFeature.id as FeatureId, {
				customProperty: "customValue",
			});

			expect(draw.canUndo()).toBe(true);
			expect(draw.canRedo()).toBe(false);

			expect(onFinish).not.toHaveBeenCalled();
			const sessionHistoryEvents = onHistory.mock.calls
				.map((call) => call[0])
				.filter((event) => event.stack === "session");

			expect(sessionHistoryEvents.length).toBeGreaterThan(0);
			expect(
				sessionHistoryEvents.every((event) => event.cause === "push"),
			).toBe(true);
		});
	});

	describe("updateFeatureGeometry", () => {
		it("correctly updates a point geometry", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPointMode(), new TerraDrawSelectMode()],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(result.valid).toBe(true);

			onChange.mockClear();

			draw.updateFeatureGeometry(result.id as FeatureId, {
				type: "Point",
				coordinates: [-26, -34],
			});

			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith([result.id], "update", {
				origin: "api",
				target: "geometry",
			});

			const snapshot = draw.getSnapshot();
			expect(snapshot).toHaveLength(1);

			const updatedFeature = snapshot[0];
			expect(updatedFeature.id).toBe(result.id);

			expect(updatedFeature.geometry.coordinates).toEqual([-26, -34]);
		});

		it("correctly updates a linestring geometry", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawLineStringMode(), new TerraDrawSelectMode()],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [
							[25, 34],
							[26, 35],
						],
					},
					properties: {
						mode: "linestring",
					},
				},
			]);

			expect(result.valid).toBe(true);

			onChange.mockClear();

			draw.updateFeatureGeometry(result.id as FeatureId, {
				type: "LineString",
				coordinates: [
					[-25, -34],
					[-26, -35],
				],
			});

			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith([result.id], "update", {
				origin: "api",
				target: "geometry",
			});

			const snapshot = draw.getSnapshot();
			expect(snapshot).toHaveLength(1);

			const updatedFeature = snapshot[0];
			expect(updatedFeature.id).toBe(result.id);

			expect(updatedFeature.geometry.coordinates).toEqual([
				[-25, -34],
				[-26, -35],
			]);
		});

		it("correctly updates a polygon geometry", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode(), new TerraDrawSelectMode()],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[25, 34],
								[26, 35],
								[27, 34],
								[25, 34],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			expect(result.valid).toBe(true);

			onChange.mockClear();

			draw.updateFeatureGeometry(result.id as FeatureId, {
				type: "Polygon",
				coordinates: [
					[
						[-25, -34],
						[-26, -35],
						[-27, -34],
						[-25, -34],
					],
				],
			});

			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith([result.id], "update", {
				origin: "api",
				target: "geometry",
			});

			const snapshot = draw.getSnapshot();
			expect(snapshot).toHaveLength(1);

			const updatedFeature = snapshot[0];
			expect(updatedFeature.id).toBe(result.id);

			expect(updatedFeature.geometry.coordinates).toEqual([
				[
					[-25, -34],
					[-26, -35],
					[-27, -34],
					[-25, -34],
				],
			]);
		});

		it("correctly updates a polygon geometry when it is selected", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPolygonMode(),
					new TerraDrawSelectMode({
						flags: {
							polygon: {
								feature: {
									draggable: true,
									coordinates: {},
								},
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[25, 34],
								[26, 35],
								[27, 34],
								[25, 34],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			expect(result.valid).toBe(true);

			draw.selectFeature(result.id as FeatureId);

			const snapshotBefore = draw.getSnapshot();
			expect(snapshotBefore).toHaveLength(4);

			onChange.mockClear();

			draw.updateFeatureGeometry(result.id as FeatureId, {
				type: "Polygon",
				coordinates: [
					[
						[-25, -34],
						[-26, -35],
						[-27, -34],
						[-25, -34],
					],
				],
			});

			expect(onChange).toHaveBeenCalledTimes(3);
			expect(onChange).toHaveBeenCalledWith([result.id], "update", {
				origin: "api",
				target: "geometry",
			});

			const snapshot = draw.getSnapshot();
			expect(snapshot).toHaveLength(4);

			const updatedFeature = snapshot[0];
			expect(updatedFeature.id).toBe(result.id);

			expect(updatedFeature.geometry.coordinates).toEqual([
				[
					[-25, -34],
					[-26, -35],
					[-27, -34],
					[-25, -34],
				],
			]);

			// Coordinate points are also updated
			const coordinatePoints = snapshot.filter(
				(f) => f.properties[SELECT_PROPERTIES.SELECTION_POINT],
			);
			expect(coordinatePoints).toHaveLength(3);
			expect(coordinatePoints[0].geometry.coordinates).toEqual([-25, -34]);
			expect(coordinatePoints[1].geometry.coordinates).toEqual([-26, -35]);
			expect(coordinatePoints[2].geometry.coordinates).toEqual([-27, -34]);
		});

		it("fails when geometry is malformed", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			onChange.mockClear();

			expect(() => {
				draw.updateFeatureGeometry(result.id as FeatureId, {} as any);
			}).toThrow("Invalid geometry provided");
		});

		it("fails when geometry types mismatch", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			onChange.mockClear();

			expect(() => {
				draw.updateFeatureGeometry(result.id as FeatureId, {
					type: "LineString",
					coordinates: [
						[-26, -34],
						[-27, -35],
					],
				});
			}).toThrow("Geometry type mismatch: expected Point, got LineString");
		});

		it("fails when geometry coordinates are empty", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			onChange.mockClear();

			expect(() => {
				draw.updateFeatureGeometry(result.id as FeatureId, {
					type: "Point",
					coordinates: [],
				});
			}).toThrow("Feature validation failed: Feature has invalid coordinates");
		});

		it("fails when geometry coordinates are not in bounds", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			onChange.mockClear();

			expect(() => {
				draw.updateFeatureGeometry(result.id as FeatureId, {
					type: "Point",
					coordinates: [-1000, 1000],
				});
			}).toThrow("Feature validation failed: Feature has invalid coordinates");
		});

		it("fails when feature is guidance feature", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPolygonMode(),
					new TerraDrawSelectMode({
						flags: {
							polygon: {
								feature: {
									coordinates: {
										draggable: true,
									},
								},
							},
						},
					}),
				],
			});

			const onChange = jest.fn();
			draw.on("change", onChange);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[25, 34],
								[26, 35],
								[27, 34],
								[25, 34],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			draw.selectFeature(result.id as FeatureId);

			onChange.mockClear();

			const guidanceFeature = draw
				.getSnapshot()
				.find((f) => f.properties[SELECT_PROPERTIES.SELECTION_POINT]);

			expect(guidanceFeature).toBeDefined();

			expect(() => {
				draw.updateFeatureGeometry(guidanceFeature!.id as FeatureId, {
					type: "Point",
					coordinates: [-26, -34],
				});
			}).toThrow("Guidance features are not allowed to be updated directly");
		});

		it("records coordinate deletion for session undo/redo", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode(), new TerraDrawSelectMode()],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[25, 34],
								[26, 35],
								[27, 34],
								[26, 33], // This coordinate will be deleted in the update
								[25, 34],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			expect(result.valid).toBe(true);

			draw.updateFeatureGeometry(result.id as FeatureId, {
				type: "Polygon",
				coordinates: [
					[
						[25, 34],
						[26, 35],
						[27, 34],
						// [26, 33] is deleted here!
						[25, 34],
					],
				],
			});

			expect(draw.canUndo()).toBe(true);

			const undone = draw.undo();
			expect(undone).toBe(true);

			const snapshotAfterUndo = draw.getSnapshot();
			expect(snapshotAfterUndo).toHaveLength(1);
			expect(snapshotAfterUndo[0].geometry).toEqual({
				type: "Polygon",
				coordinates: [
					[
						[25, 34],
						[26, 35],
						[27, 34],
						[26, 33],
						[25, 34],
					],
				],
			});

			expect(draw.canRedo()).toBe(true);

			const redone = draw.redo();
			expect(redone).toBe(true);

			const snapshotAfterRedo = draw.getSnapshot();
			expect(snapshotAfterRedo).toHaveLength(1);
			expect(snapshotAfterRedo[0].geometry).toEqual({
				type: "Polygon",
				coordinates: [
					[
						[25, 34],
						[26, 35],
						[27, 34],
						[25, 34],
					],
				],
			});
		});

		it("emits one history event for api geometry updates and replay does not push", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [
					new TerraDrawPolygonMode(),
					new TerraDrawSelectMode({
						flags: {
							polygon: {
								feature: {
									coordinates: {
										draggable: true,
									},
								},
							},
						},
					}),
				],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			const onHistory = jest.fn();
			draw.on("history", onHistory);

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[25, 34],
								[26, 35],
								[27, 34],
								[25, 34],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			draw.selectFeature(result.id as FeatureId);
			onHistory.mockClear();

			draw.updateFeatureGeometry(result.id as FeatureId, {
				type: "Polygon",
				coordinates: [
					[
						[30, 40],
						[31, 41],
						[32, 40],
						[30, 40],
					],
				],
			});

			expect(draw.canUndo()).toBe(true);
			expect(draw.canRedo()).toBe(false);

			const updateSessionCauses = onHistory.mock.calls
				.map((call) => call[0])
				.filter((event) => event.stack === "session")
				.map((event) => event.cause);

			expect(updateSessionCauses.length).toBeGreaterThan(0);
			expect(updateSessionCauses.every((cause) => cause === "push")).toBe(true);

			onHistory.mockClear();
			expect(draw.undo()).toBe(true);
			expect(draw.canRedo()).toBe(true);
			const undoSessionCauses = onHistory.mock.calls
				.map((call) => call[0])
				.filter((event) => event.stack === "session")
				.map((event) => event.cause);
			expect(undoSessionCauses.length).toBeGreaterThan(0);
			expect(undoSessionCauses.some((cause) => cause === "undo")).toBe(true);
			expect(undoSessionCauses.some((cause) => cause === "push")).toBe(false);

			onHistory.mockClear();
			expect(draw.redo()).toBe(true);
			expect(draw.canRedo()).toBe(false);
			const redoSessionCauses = onHistory.mock.calls
				.map((call) => call[0])
				.filter((event) => event.stack === "session")
				.map((event) => event.cause);
			expect(redoSessionCauses.length).toBeGreaterThan(0);
			expect(redoSessionCauses.some((cause) => cause === "redo")).toBe(true);
			expect(redoSessionCauses.some((cause) => cause === "push")).toBe(false);
		});

		it("replays mixed geometry and property updates in order", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 3,
				}),
				modes: [new TerraDrawPolygonMode()],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			const [result] = draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[25, 34],
								[26, 35],
								[27, 34],
								[25, 34],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			const featureId = result.id as FeatureId;
			const initialGeometry: GeoJSONStoreGeometries = {
				type: "Polygon",
				coordinates: [
					[
						[25, 34],
						[26, 35],
						[27, 34],
						[25, 34],
					],
				],
			};

			const firstGeometry: GeoJSONStoreGeometries = {
				type: "Polygon",
				coordinates: [
					[
						[28, 34],
						[29, 35],
						[30, 34],
						[28, 34],
					],
				],
			};

			const secondGeometry: GeoJSONStoreGeometries = {
				type: "Polygon",
				coordinates: [
					[
						[31, 34],
						[32, 35],
						[33, 34],
						[31, 34],
					],
				],
			};

			draw.updateFeatureGeometry(featureId, firstGeometry);
			draw.updateFeatureProperties(featureId, {
				customProperty: "v1",
			});
			draw.updateFeatureGeometry(featureId, secondGeometry);

			expect(draw.canUndo()).toBe(true);
			expect(draw.canRedo()).toBe(false);

			expect(draw.getSnapshotFeature(featureId)?.geometry).toEqual(
				secondGeometry,
			);
			expect(
				draw.getSnapshotFeature(featureId)?.properties.customProperty,
			).toBe("v1");

			expect(draw.undo()).toBe(true);
			expect(draw.canRedo()).toBe(true);
			expect(draw.getSnapshotFeature(featureId)?.geometry).toEqual(
				firstGeometry,
			);
			expect(
				draw.getSnapshotFeature(featureId)?.properties.customProperty,
			).toBe("v1");

			expect(draw.undo()).toBe(true);
			expect(draw.getSnapshotFeature(featureId)?.geometry).toEqual(
				firstGeometry,
			);
			expect(
				draw.getSnapshotFeature(featureId)?.properties.customProperty,
			).toBe(undefined);

			expect(draw.undo()).toBe(true);
			expect(draw.getSnapshotFeature(featureId)?.geometry).toEqual(
				initialGeometry,
			);
			expect(
				draw.getSnapshotFeature(featureId)?.properties.customProperty,
			).toBe(undefined);

			expect(draw.redo()).toBe(true);
			expect(draw.getSnapshotFeature(featureId)?.geometry).toEqual(
				firstGeometry,
			);
			expect(
				draw.getSnapshotFeature(featureId)?.properties.customProperty,
			).toBe(undefined);

			expect(draw.redo()).toBe(true);
			expect(draw.getSnapshotFeature(featureId)?.geometry).toEqual(
				firstGeometry,
			);
			expect(
				draw.getSnapshotFeature(featureId)?.properties.customProperty,
			).toBe("v1");

			expect(draw.redo()).toBe(true);
			expect(draw.getSnapshotFeature(featureId)?.geometry).toEqual(
				secondGeometry,
			);
			expect(
				draw.getSnapshotFeature(featureId)?.properties.customProperty,
			).toBe("v1");
			expect(draw.canUndo()).toBe(true);
			expect(draw.canRedo()).toBe(false);
		});
	});

	describe("transformFeatureGeometry", () => {
		describe.each(["rotate", "scale"] as const)(
			"called with %s transform",
			(transformType) => {
				const options = {
					rotate: {
						angle: 90,
					},
					scale: {
						xScale: 2,
						yScale: 2,
					},
				}[transformType];

				it("throws an error for globe projection", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [new TerraDrawPolygonMode(), new TerraDrawSelectMode()],
					});

					const onChange = jest.fn();
					draw.on("change", onChange);

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "Polygon",
								coordinates: [
									[
										[25, 34],
										[26, 35],
										[27, 34],
										[25, 34],
									],
								],
							},
							properties: {
								mode: "polygon",
							},
						},
					]);

					expect(result.valid).toBe(true);

					onChange.mockClear();

					draw.transformFeatureGeometry(result.id as FeatureId, {
						type: transformType,
						projection: "web-mercator",
						origin: [25, 34],
						options: options as any,
					});

					expect(result.valid).toBe(true);

					onChange.mockClear();

					expect(() => {
						draw.transformFeatureGeometry(result.id as FeatureId, {
							type: transformType,
							projection: "globe" as any,
							origin: [25, 34],
							options: options as any,
						});
					}).toThrow(
						`Projection globe is not currently supported for transformation`,
					);

					expect(onChange).toHaveBeenCalledTimes(0);
				});

				it("throws an error for a point geometry", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [new TerraDrawPointMode(), new TerraDrawSelectMode()],
					});

					const onChange = jest.fn();
					draw.on("change", onChange);

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "Point",
								coordinates: [25, 34],
							},
							properties: {
								mode: "point",
							},
						},
					]);

					expect(result.valid).toBe(true);

					onChange.mockClear();

					expect(() => {
						draw.transformFeatureGeometry(result.id as FeatureId, {
							type: transformType,
							projection: "web-mercator",
							origin: [25, 34],
							options: options as any,
						});
					}).toThrow(
						`Feature geometry type Point is not supported for transformation`,
					);

					expect(onChange).toHaveBeenCalledTimes(0);
				});

				it("correctly updates a linestring geometry", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [new TerraDrawLineStringMode(), new TerraDrawSelectMode()],
					});

					const onChange = jest.fn();
					draw.on("change", onChange);

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "LineString",
								coordinates: [
									[25, 34],
									[26, 35],
								],
							},
							properties: {
								mode: "linestring",
							},
						},
					]);

					expect(result.valid).toBe(true);

					onChange.mockClear();

					draw.transformFeatureGeometry(result.id as FeatureId, {
						type: transformType,
						projection: "web-mercator",
						origin: [25, 34],
						options: options as any,
					});

					expect(onChange).toHaveBeenCalledTimes(1);
					expect(onChange).toHaveBeenCalledWith([result.id], "update", {
						origin: "api",
						target: "geometry",
					});

					const snapshot = draw.getSnapshot();
					expect(snapshot).toHaveLength(1);

					const updatedFeature = snapshot[0];
					expect(updatedFeature.id).toBe(result.id);

					expect(updatedFeature.geometry.coordinates).toEqual(
						transformType === "rotate"
							? [
									[26.107, 34.088],
									[24.893, 34.913],
								]
							: [
									[25, 34],
									[27, 35.988],
								],
					);
				});

				it("correctly updates a polygon geometry", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [new TerraDrawPolygonMode(), new TerraDrawSelectMode()],
					});

					const onChange = jest.fn();
					draw.on("change", onChange);

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "Polygon",
								coordinates: [
									[
										[25, 34],
										[26, 35],
										[27, 34],
										[25, 34],
									],
								],
							},
							properties: {
								mode: "polygon",
							},
						},
					]);

					expect(result.valid).toBe(true);

					onChange.mockClear();

					draw.transformFeatureGeometry(result.id as FeatureId, {
						type: transformType,
						projection: "web-mercator",
						origin: [25, 34],
						options: options as any,
					});

					expect(onChange).toHaveBeenCalledTimes(1);
					expect(onChange).toHaveBeenCalledWith([result.id], "update", {
						origin: "api",
						target: "geometry",
					});

					const snapshot = draw.getSnapshot();
					expect(snapshot).toHaveLength(1);

					const updatedFeature = snapshot[0];
					expect(updatedFeature.id).toBe(result.id);

					expect(updatedFeature.geometry.coordinates).toEqual(
						transformType === "rotate"
							? [
									[
										[26.404, 33.505],
										[25.191, 34.335],
										[26.404, 35.156],
										[26.404, 33.505],
									],
								]
							: [
									[
										[25, 34],
										[27.0, 35.988],
										[29, 34],
										[25, 34],
									],
								],
					);
				});

				it("correctly updates a polygon geometry when it is selected", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [
							new TerraDrawPolygonMode(),
							new TerraDrawSelectMode({
								flags: {
									polygon: {
										feature: {
											draggable: true,
											coordinates: {},
										},
									},
								},
							}),
						],
					});

					const onChange = jest.fn();
					draw.on("change", onChange);

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "Polygon",
								coordinates: [
									[
										[25, 34],
										[26, 35],
										[27, 34],
										[25, 34],
									],
								],
							},
							properties: {
								mode: "polygon",
							},
						},
					]);

					expect(result.valid).toBe(true);

					draw.selectFeature(result.id as FeatureId);

					const snapshotBefore = draw.getSnapshot();
					expect(snapshotBefore).toHaveLength(4);

					onChange.mockClear();

					draw.transformFeatureGeometry(result.id as FeatureId, {
						type: transformType,
						projection: "web-mercator",
						origin: [25, 34],
						options: options as any,
					});

					expect(onChange).toHaveBeenCalledTimes(3);
					expect(onChange).toHaveBeenCalledWith([result.id], "update", {
						origin: "api",
						target: "geometry",
					});

					const snapshot = draw.getSnapshot();
					expect(snapshot).toHaveLength(4);

					const updatedFeature = snapshot[0];
					expect(updatedFeature.id).toBe(result.id);

					expect(updatedFeature.geometry.coordinates).toEqual(
						transformType === "rotate"
							? [
									[
										[26.404, 33.505],
										[25.191, 34.335],
										[26.404, 35.156],
										[26.404, 33.505],
									],
								]
							: [
									[
										[25, 34],
										[27.0, 35.988],
										[29, 34],
										[25, 34],
									],
								],
					);

					// Coordinate points are also updated
					const coordinatePoints = snapshot.filter(
						(f) => f.properties[SELECT_PROPERTIES.SELECTION_POINT],
					);
					expect(coordinatePoints).toHaveLength(3);
					expect(coordinatePoints[0].geometry.coordinates).toEqual(
						transformType === "rotate" ? [26.404, 33.505] : [25, 34],
					);
					expect(coordinatePoints[1].geometry.coordinates).toEqual(
						transformType === "rotate" ? [25.191, 34.335] : [27.0, 35.988],
					);
					expect(coordinatePoints[2].geometry.coordinates).toEqual(
						transformType === "rotate" ? [26.404, 35.156] : [29, 34],
					);
				});

				it("fails when feature is guidance feature", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [
							new TerraDrawPolygonMode(),
							new TerraDrawSelectMode({
								flags: {
									polygon: {
										feature: {
											coordinates: {
												draggable: true,
											},
										},
									},
								},
							}),
						],
					});

					const onChange = jest.fn();
					draw.on("change", onChange);

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "Polygon",
								coordinates: [
									[
										[25, 34],
										[26, 35],
										[27, 34],
										[25, 34],
									],
								],
							},
							properties: {
								mode: "polygon",
							},
						},
					]);

					draw.selectFeature(result.id as FeatureId);

					onChange.mockClear();

					const guidanceFeature = draw
						.getSnapshot()
						.find((f) => f.properties[SELECT_PROPERTIES.SELECTION_POINT]);

					expect(guidanceFeature).toBeDefined();

					expect(() => {
						draw.transformFeatureGeometry(guidanceFeature!.id as FeatureId, {
							type: transformType,
							projection: "web-mercator",
							origin: [25, 34],
							options: options as any,
						});
					}).toThrow(
						"Guidance features are not allowed to be updated directly",
					);
				});

				it("records transforms for session undo/redo", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [new TerraDrawLineStringMode(), new TerraDrawSelectMode()],
						undoRedo: {
							sessionLevel: new TerraDrawSessionUndoRedo(),
						},
					});

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "LineString",
								coordinates: [
									[25, 34],
									[26, 35],
								],
							},
							properties: {
								mode: "linestring",
							},
						},
					]);

					expect(result.valid).toBe(true);

					draw.transformFeatureGeometry(result.id as FeatureId, {
						type: transformType,
						projection: "web-mercator",
						origin: [25, 34],
						options: options as any,
					});

					expect(draw.canUndo()).toBe(true);
					expect(draw.canRedo()).toBe(false);

					const undone = draw.undo();
					expect(undone).toBe(true);

					const snapshotAfterUndo = draw.getSnapshot();
					expect(snapshotAfterUndo).toHaveLength(1);
					expect(snapshotAfterUndo[0].geometry).toEqual({
						type: "LineString",
						coordinates: [
							[25, 34],
							[26, 35],
						],
					});

					expect(draw.canRedo()).toBe(true);

					const redone = draw.redo();
					expect(redone).toBe(true);
					expect(draw.canUndo()).toBe(true);
					expect(draw.canRedo()).toBe(false);

					const snapshotAfterRedo = draw.getSnapshot();
					expect(snapshotAfterRedo).toHaveLength(1);
					expect(snapshotAfterRedo[0].geometry).toEqual({
						type: "LineString",
						coordinates:
							transformType === "rotate"
								? [
										[26.107, 34.088],
										[24.893, 34.913],
									]
								: [
										[25, 34],
										[27, 35.988],
									],
					});
				});

				it("emits one history push and no finish callback for api transforms", () => {
					const draw = new TerraDraw({
						adapter: new TerraDrawTestAdapter({
							lib: {},
							coordinatePrecision: 3,
						}),
						modes: [new TerraDrawLineStringMode(), new TerraDrawSelectMode()],
						undoRedo: {
							sessionLevel: new TerraDrawSessionUndoRedo(),
						},
					});

					const onFinish = jest.fn();
					const onHistory = jest.fn();

					draw.on("finish", onFinish);
					draw.on("history", onHistory);

					draw.start();
					const [result] = draw.addFeatures([
						{
							id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
							type: "Feature",
							geometry: {
								type: "LineString",
								coordinates: [
									[25, 34],
									[26, 35],
								],
							},
							properties: {
								mode: "linestring",
							},
						},
					]);

					onFinish.mockClear();
					onHistory.mockClear();

					draw.transformFeatureGeometry(result.id as FeatureId, {
						type: transformType,
						projection: "web-mercator",
						origin: [25, 34],
						options: options as any,
					});

					expect(draw.canUndo()).toBe(true);
					expect(draw.canRedo()).toBe(false);

					expect(onFinish).not.toHaveBeenCalled();
					const sessionCauses = onHistory.mock.calls
						.map((call) => call[0])
						.filter((event) => event.stack === "session")
						.map((event) => event.cause);

					expect(sessionCauses.length).toBeGreaterThan(0);
					expect(sessionCauses.every((cause) => cause === "push")).toBe(true);
				});
			},
		);
	});

	describe("deselectFeature", () => {
		it("throws an error if there is no select moded", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			expect(() => {
				draw.deselectFeature("f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8");
			}).toThrow("No select mode defined in instance");
		});

		it("returns false if there is no feature with a given id", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawSelectMode({
						flags: {
							point: {
								feature: { draggable: true },
							},
						},
					}),
				],
			});

			draw.start();
			draw.addFeatures([
				{
					id: "f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8",
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			draw.selectFeature("f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8");

			const snapshotAfterSelect = draw.getSnapshot();
			expect(snapshotAfterSelect.length).toBe(1);

			const featureAfterSelect = draw.getSnapshot()[0];
			expect(featureAfterSelect.properties.selected).toBe(true);

			draw.deselectFeature("f8e5a38d-ecfa-4294-8461-d9cff0e0d7f8");

			const snapshotAfterDeselect = draw.getSnapshot();
			expect(snapshotAfterDeselect.length).toBe(1);

			const featureAfterDeselect = draw.getSnapshot()[0];
			expect(featureAfterDeselect.properties.selected).toBe(false);
		});
	});

	describe("clear", () => {
		const point = {
			type: "Feature",
			geometry: {
				type: "Point",
				coordinates: [0, 0],
			},
			properties: {
				mode: "point",
			},
		} as GeoJSONStoreFeatures;

		it("clears the store in static mode", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(draw.enabled).toBe(false);

			draw.start();

			draw.addFeatures([point]);

			draw.clear();

			const snapshot = draw.getSnapshot();

			expect(snapshot).toHaveLength(0);
		});

		it("clears the store in point mode", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(draw.enabled).toBe(false);

			draw.start();

			draw.setMode("point");

			draw.addFeatures([point]);

			draw.clear();

			const snapshot = draw.getSnapshot();

			expect(snapshot).toHaveLength(0);
		});

		it("does not throw if called multiple times in point mode", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(draw.enabled).toBe(false);

			draw.start();

			draw.setMode("point");

			draw.addFeatures([point]);

			draw.clear();
			let snapshot = draw.getSnapshot();
			expect(snapshot).toHaveLength(0);

			draw.clear();
			snapshot = draw.getSnapshot();
			expect(snapshot).toHaveLength(0);

			draw.clear();
			snapshot = draw.getSnapshot();
			expect(snapshot).toHaveLength(0);
		});

		it("throws an error if trying to clear whilst unregistered (never started)", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(() => {
				draw.clear();
			}).toThrow("Terra Draw is not enabled");
		});

		it("throws an error if trying to clear whilst unregistered (started then stopped)", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(draw.enabled).toBe(false);

			draw.start();

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [0, 0],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			draw.stop();

			expect(() => {
				draw.clear();
			}).toThrow("Terra Draw is not enabled");
		});
	});

	describe("enabled", () => {
		it("returns false if disabled", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(draw.enabled).toBe(false);
		});

		it("returns true if enabled", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			expect(draw.enabled).toBe(true);
		});

		it("throws an error if trying to set enabled directly (it is a read only property)", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(() => {
				draw.enabled = true;
			}).toThrow("Enabled is read only");
		});
	});

	describe("setMode", () => {
		it("point mode when mode is set", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			expect(draw.getMode()).toBe("static");

			draw.setMode("point");

			expect(draw.getMode()).toBe("point");
		});
	});

	describe("getModeState", () => {
		it("returns registered", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 9,
				}),
				modes: [new TerraDrawPointMode()],
			});

			expect(draw.getModeState()).toBe("registered");
		});

		it("returns started", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 9,
				}),
				modes: [new TerraDrawPointMode()],
			});

			draw.start();
			draw.setMode("point");

			expect(draw.getModeState()).toBe("started");
		});

		it("returns drawing", () => {
			const linestringMode = new TerraDrawLineStringMode();

			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 9,
				}),
				modes: [linestringMode],
			});

			draw.start();
			draw.setMode("linestring");

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			linestringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(draw.getModeState()).toBe("drawing");
		});

		it("returns selecting", () => {
			const draw = new TerraDraw({
				adapter: new TerraDrawTestAdapter({
					lib: {},
					coordinatePrecision: 9,
				}),
				modes: [new TerraDrawLineStringMode(), new TerraDrawSelectMode()],
			});

			draw.start();
			draw.setMode("select");

			expect(draw.getModeState()).toBe("selecting");
		});
	});

	it("uses the pointerdown position for midpoint drags without hover", () => {
		const element = document.createElement("div");
		const pointerAdapter = new TerraDrawTestAdapter({ lib: {} });
		pointerAdapter.getMapEventElement = () => element;
		pointerAdapter.getLngLatFromEvent = (event) => ({
			lng: event.clientX,
			lat: event.clientY,
		});
		// Use the actual DOM listeners instead of the test adapter's stub.
		pointerAdapter.register = TerraDrawBaseAdapter.prototype.register;
		const draw = new TerraDraw({
			adapter: pointerAdapter,
			modes: [
				new TerraDrawLineStringMode(),
				new TerraDrawSelectMode({
					pointerDistance: 10,
					flags: {
						linestring: {
							feature: { coordinates: { midpoints: { draggable: true } } },
						},
					},
				}),
			],
		});
		draw.start();
		const [line] = draw.addFeatures([
			{
				type: "Feature",
				geometry: {
					type: "LineString",
					coordinates: [
						[0, 0],
						[80, 0],
					],
				},
				properties: { mode: "linestring" },
			},
		]);
		draw.selectFeature(line.id as FeatureId);
		const dispatch = (type: string, y: number) => {
			const event = new MouseEvent(type, { clientX: 40, clientY: y });
			Object.defineProperty(event, "isPrimary", { value: true });
			element.dispatchEvent(event);
		};
		dispatch("pointerdown", 9);
		dispatch("pointermove", 14);
		dispatch("pointermove", 20);
		dispatch("pointerup", 20);
		expect(
			draw.getSnapshotFeature(line.id as FeatureId)?.geometry.coordinates,
		).toEqual([
			[0, 0],
			[40, 20],
			[80, 0],
		]);
		draw.stop();
	});

	describe("getFeaturesAtLngLat", () => {
		it("uses a circular pixel radius for public feature queries", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode(), new TerraDrawLineStringMode()],
			});
			draw.start();
			draw.addFeatures([
				{
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: { mode: "point" },
				},
				{
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [
							[-20, 0],
							[20, 0],
						],
					},
					properties: { mode: "linestring" },
				},
			]);
			const query = (lng: number, lat: number) =>
				draw
					.getFeaturesAtLngLat({ lng, lat }, { pointerDistance: 10 })
					.map((f) => f.geometry.type)
					.sort();
			expect(query(0, 9.9)).toEqual(["LineString", "Point"]);
			expect(query(7, 7)).toEqual(["LineString", "Point"]);
			expect(query(8, 8)).toEqual(["LineString"]);
			expect(query(0, 10)).toEqual([]);
		});

		it("gets features at a given longitude and latitude", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPointMode(),
					new TerraDrawLineStringMode(),
					new TerraDrawPolygonMode(),
				],
			});

			draw.start();

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [0, 0],
					},
					properties: {
						mode: "point",
					},
				},
				{
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [
							[0, 0],
							[1, 1],
						],
					},
					properties: {
						mode: "linestring",
					},
				},
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			const features = draw.getFeaturesAtLngLat({ lng: 0, lat: 0 });

			expect(features).toHaveLength(3);
			expect(features[0].geometry.type).toBe("Point");
			expect(features[0].geometry.coordinates).toEqual([0, 0]);
			expect(features[1].geometry.type).toBe("LineString");
			expect(features[1].geometry.coordinates).toEqual([
				[0, 0],
				[1, 1],
			]);
			expect(features[2].geometry.type).toBe("Polygon");
			expect(features[2].geometry.coordinates).toEqual([
				[
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				],
			]);
		});

		it("filters out coordinate points if ignoreSnappingPoints set to true", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPolygonMode({
						snapping: {
							toCoordinate: true,
						},
					}),
				],
			});

			draw.start();
			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreSnappingPoints: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(features[0].geometry.type).toBe("Polygon");
			expect(features[0].geometry.coordinates).toEqual([
				[
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				],
			]);
		});

		it("filters out coordinate points if ignoreSnappingPoints set to false", () => {
			const polygonMode = new TerraDrawPolygonMode({
				snapping: {
					toCoordinate: true,
				},
			});

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			polygonMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreSnappingPoints: false,
				},
			);

			expect(features).toHaveLength(2);
			expect(features[0].geometry.type).toBe("Polygon");
			expect(features[0].geometry.coordinates).toEqual([
				[
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				],
			]);
			expect(features[1].geometry.type).toBe("Point");
			expect(features[1].geometry.coordinates).toEqual([0, 0]);
		});

		it("filters out points and linestrings that are not within the pointer distance", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode(), new TerraDrawLineStringMode()],
			});

			draw.start();
			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [0, 0],
					},
					properties: {
						mode: "point",
					},
				},
				{
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [
							[0, 0],
							[1, 1],
						],
					},
					properties: {
						mode: "linestring",
					},
				},
			]);

			const features = draw.getFeaturesAtLngLat({ lng: 50, lat: 50 });

			expect(features).toHaveLength(0);
		});

		it("filters out coordinate points if ignoreCoordinatePoints set to true", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPolygonMode({
						showCoordinatePoints: true,
					}),
				],
			});

			draw.start();
			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreCoordinatePoints: true,
				},
			);

			expect(features).toHaveLength(1);
		});

		it("does not filter out coordinate points if ignoreCoordinatePoints set to false", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPolygonMode({
						showCoordinatePoints: true,
					}),
				],
			});

			draw.start();
			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreCoordinatePoints: false,
				},
			);

			expect(features).toHaveLength(5);
		});

		it("filters out selection points if ignoreSelectFeatures set to true", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPolygonMode(),
					new TerraDrawSelectMode({
						flags: {
							polygon: {
								feature: {
									coordinates: {
										draggable: true,
									},
								},
							},
						},
					}),
				],
			});

			draw.start();
			const [{ id }] = draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			draw.selectFeature(id as FeatureId);

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreSelectFeatures: true,
				},
			);

			expect(features).toHaveLength(1);
		});

		it("does not filter out selection points if ignoreSelectFeatures set to false", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [
					new TerraDrawPolygonMode(),
					new TerraDrawSelectMode({
						flags: {
							polygon: {
								feature: {
									coordinates: {
										draggable: true,
									},
								},
							},
						},
					}),
				],
			});

			draw.start();
			const [{ id }] = draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			draw.selectFeature(id as FeatureId);

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreSelectFeatures: false,
				},
			);

			expect(features).toHaveLength(5);
		});

		it("filters out currently drawn features if ignoreCurrentlyDrawing set to true", () => {
			const polygonMode = new TerraDrawPolygonMode();

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.setMode("polygon");

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreCurrentlyDrawing: true,
				},
			);

			expect(features).toHaveLength(0);
		});

		it("filters out currently drawn features if ignoreCurrentlyDrawing set to false", () => {
			const polygonMode = new TerraDrawPolygonMode();

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.setMode("polygon");

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreCurrentlyDrawing: false,
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(1);
		});

		it("does not filter out closing point features if ignoreClosingPoints set to false", () => {
			const polygonMode = new TerraDrawPolygonMode();

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.setMode("polygon");

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreClosingPoints: false,
				},
			);

			expect(features).toHaveLength(2);
			expect(features[0].geometry.type).toBe("Point");
			expect(features[1].geometry.type).toBe("Point");
		});

		it("filters closing point features if ignoreClosingPoints set to true", () => {
			const polygonMode = new TerraDrawPolygonMode();

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.setMode("polygon");

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			const features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 0 },
				{
					ignoreClosingPoints: true,
				},
			);

			expect(features).toHaveLength(0);
		});

		it("includes polygons features within pointer distance if includePolygonsWithinPointerDistance set to true", () => {
			const polygonMode = new TerraDrawPolygonMode();

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.setMode("polygon");

			let features = draw.getFeaturesAtLngLat(
				{ lng: -0.5, lat: -0.5 },
				{
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(0);

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			features = draw.getFeaturesAtLngLat(
				{ lng: -0.5, lat: -0.5 },
				{
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(features[0].geometry.type).toBe("Polygon");
		});

		it("ignores polygons features within pointer distance if includePolygonsWithinPointerDistance set to false", () => {
			const polygonMode = new TerraDrawPolygonMode();

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.setMode("polygon");

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			// Draw a square
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			const features = draw.getFeaturesAtLngLat(
				{ lng: -0.5, lat: -0.5 },
				{
					includePolygonsWithinPointerDistance: false,
				},
			);

			expect(features).toHaveLength(0);
		});

		it("add closest coordinate index to pointer event to polygon features properties when addClosestCoordinateInfoToProperties is true", () => {
			const polygonMode = new TerraDrawPolygonMode();

			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
			});

			draw.start();
			draw.setMode("polygon");

			let features = draw.getFeaturesAtLngLat(
				{ lng: 0.00000001, lat: 0 },
				{
					addClosestCoordinateInfoToProperties: true,
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(0);

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 1 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 })); // closing click

			features = draw.getFeaturesAtLngLat(
				{ lng: 1.00000001, lat: 1 },
				{
					addClosestCoordinateInfoToProperties: true,
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(features[0].properties.closestCoordinateIndexToEvent).toBe(1);

			features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 1.00000001 },
				{
					addClosestCoordinateInfoToProperties: true,
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(features[0].geometry.type).toBe("Polygon");
			expect(features[0].geometry.coordinates).toEqual([
				[
					[0, 0],
					[1, 1],
					[0, 1],
					[0, 0],
				],
			]);
			expect(features[0].properties.closestCoordinateIndexToEvent).toBe(2);
			expect(
				features[0].properties.closestCoordinatePixelDistanceToEvent,
			).toBeGreaterThan(0);
			expect(
				features[0].properties.closestCoordinateDistanceKmToEvent,
			).toBeCloseTo(0.00000001);

			// Ensure not present if flag not set
			features = draw.getFeaturesAtLngLat(
				{ lng: 0, lat: 1.00000001 },
				{
					addClosestCoordinateInfoToProperties: false,
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(
				features[0].properties.closestCoordinateIndexToEvent,
			).toBeUndefined();
			expect(
				features[0].properties.closestCoordinatePixelDistanceToEvent,
			).toBeUndefined();
			expect(
				features[0].properties.closestCoordinateDistanceKmToEvent,
			).toBeUndefined();
		});

		it("add closest coordinate index to pointer event to linestring features properties when addClosestCoordinateInfoToProperties is true", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
			});

			draw.start();
			draw.setMode("linestring");

			let features = draw.getFeaturesAtLngLat(
				{ lng: 0.00000001, lat: 0 },
				{
					addClosestCoordinateInfoToProperties: true,
				},
			);

			expect(features).toHaveLength(0);

			// NOTE: we shouldn't call a mode's onClick directly, but this is a test
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 25, lat: 25 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));

			features = draw.getFeaturesAtLngLat(
				{ lng: 0.000001, lat: 0 },
				{
					addClosestCoordinateInfoToProperties: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(features[0].properties.closestCoordinateIndexToEvent).toBe(0);
			expect(
				features[0].properties.closestCoordinatePixelDistanceToEvent,
			).toBeGreaterThan(0);
			expect(
				features[0].properties.closestCoordinateDistanceKmToEvent,
			).toBeCloseTo(0.00000001);

			features = draw.getFeaturesAtLngLat(
				{ lng: 25, lat: 25.00000001 },
				{
					addClosestCoordinateInfoToProperties: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(features[0].properties.closestCoordinateIndexToEvent).toBe(1);
			expect(
				features[0].properties.closestCoordinatePixelDistanceToEvent,
			).toBeGreaterThan(0);
			expect(
				features[0].properties.closestCoordinateDistanceKmToEvent,
			).toBeCloseTo(0.00000001);

			// Ensure not present if flag not set
			features = draw.getFeaturesAtLngLat(
				{ lng: 25, lat: 25.00000001 },
				{
					addClosestCoordinateInfoToProperties: false,
					includePolygonsWithinPointerDistance: true,
				},
			);

			expect(features).toHaveLength(1);
			expect(
				features[0].properties.closestCoordinateIndexToEvent,
			).toBeUndefined();
			expect(
				features[0].properties.closestCoordinatePixelDistanceToEvent,
			).toBeUndefined();
			expect(
				features[0].properties.closestCoordinateDistanceKmToEvent,
			).toBeUndefined();
		});
	});

	describe("getFeaturesAtPointerEvent", () => {
		it("gets features at a given clientX and clientY", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [0, 0],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			const features = draw.getFeaturesAtPointerEvent({
				clientX: 100,
				clientY: 100,
			} as PointerEvent);

			expect(features).toHaveLength(1);
		});

		it("gets features at a given clientX and clientY within a given pointer distance", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [0, 0],
					},
					properties: {
						mode: "point",
					},
				},
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [50, 50],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			adapter.getLngLatFromEvent = jest.fn(() => ({ lng: 50, lat: 50 }));

			const features = draw.getFeaturesAtPointerEvent(
				{
					clientX: 50,
					clientY: 50,
				} as PointerEvent,
				{
					pointerDistance: 10,
				},
			);

			expect(features).toHaveLength(1);
			expect(features[0].geometry.coordinates).toEqual([50, 50]);
		});

		// Underlying code does not change from getFeaturesAtLngLat, so we can skip testing filtering etc
	});

	describe("start and stop", () => {
		it("start", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			// Starts out false
			expect(draw.enabled).toBe(false);

			draw.start();
			expect(draw.enabled).toBe(true);
		});

		it("start has no effect if already started", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			// Starts out false
			expect(draw.enabled).toBe(false);

			draw.start();
			expect(draw.enabled).toBe(true);
			draw.start();
			expect(draw.enabled).toBe(true);
		});

		it("stop", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			expect(draw.enabled).toBe(false);

			draw.start();
			expect(draw.enabled).toBe(true);

			draw.stop();
			expect(draw.enabled).toBe(false);
		});

		it("stop has no effect if already stopped", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			// Starts out false
			expect(draw.enabled).toBe(false);
			draw.stop();
			expect(draw.enabled).toBe(false);
			draw.stop();
			expect(draw.enabled).toBe(false);
		});

		it("can fully cycle through stop -> start -> stop -> start", () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			// Starts out false
			expect(draw.enabled).toBe(false);
			draw.start();
			expect(draw.enabled).toBe(true);
			draw.stop();
			expect(draw.enabled).toBe(false);
			draw.start();
			expect(draw.enabled).toBe(true);
		});
	});

	describe("on", () => {
		it("it calls on change", async () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const callback = jest.fn();
			draw.on("change", callback);

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(callback).toHaveBeenCalled();
		});

		it("it calls on change after draw has been stopped and started", async () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const callback = jest.fn();
			draw.on("change", callback);

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25, 34],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(callback).toHaveBeenCalledTimes(1);

			draw.stop();

			draw.start();

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-35, 44],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(callback).toHaveBeenCalledTimes(2);
		});

		it("it calls on history for session push", () => {
			const pointMode = new TerraDrawPointMode();
			const draw = new TerraDraw({
				adapter,
				modes: [pointMode],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("point");

			const callback = jest.fn();
			draw.on("history", callback);

			pointMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(callback).toHaveBeenCalledWith({
				cause: "push",
				stack: "session",
				undoSize: 1,
				redoSize: 0,
			});
		});

		it("it calls on history for drawing undo and redo", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					modeLevel: new TerraDrawModeUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("linestring");

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));

			const callback = jest.fn();
			draw.on("history", callback);

			expect(draw.undo()).toBe(true);
			expect(callback).toHaveBeenCalledWith({
				cause: "undo",
				stack: "mode",
				undoSize: 1,
				redoSize: 1,
			});

			expect(draw.redo()).toBe(true);
			expect(callback).toHaveBeenCalledWith({
				cause: "redo",
				stack: "mode",
				undoSize: 2,
				redoSize: 0,
			});
		});

		it("it calls on history push while mode stack grows", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					modeLevel: new TerraDrawModeUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("linestring");

			const callback = jest.fn();
			draw.on("history", callback);

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));

			expect(callback).toHaveBeenCalledWith({
				cause: "push",
				stack: "mode",
				undoSize: 1,
				redoSize: 0,
			});
		});

		it("it calls on history for session undo and redo", () => {
			const pointMode = new TerraDrawPointMode();
			const draw = new TerraDraw({
				adapter,
				modes: [pointMode],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("point");

			const callback = jest.fn();
			draw.on("history", callback);

			pointMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(draw.undo()).toBe(true);
			expect(callback).toHaveBeenCalledWith({
				cause: "undo",
				stack: "session",
				undoSize: 0,
				redoSize: 1,
			});

			expect(draw.redo()).toBe(true);
			expect(callback).toHaveBeenCalledWith({
				cause: "redo",
				stack: "session",
				undoSize: 1,
				redoSize: 0,
			});
		});

		describe("finish", () => {
			it("is called when feature is finished with point mode", async () => {
				const pointMode = new TerraDrawPointMode();
				const draw = new TerraDraw({
					adapter,
					modes: [pointMode],
				});

				draw.start();

				draw.setMode("point");

				const callback = jest.fn();
				draw.on("finish", callback);

				pointMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));

				expect(callback).toHaveBeenCalledTimes(1);
				expect(callback).toHaveBeenCalledWith(expect.any(String), {
					action: "draw",
					mode: "point",
				});

				const id = callback.mock.calls[0][0];
				const feature = draw.getSnapshotFeature(id);
				expect(feature).toBeDefined();
				expect(feature!.geometry).toEqual({
					type: "Point",
					coordinates: [-25, 34],
				});

				// Point can be removed
				draw.removeFeatures([id]);
				expect(draw.getSnapshotFeature(id)).toBeUndefined();
			});

			it("emits history on finish with drawing stack when session level is disabled", () => {
				const pointMode = new TerraDrawPointMode();
				const draw = new TerraDraw({
					adapter,
					modes: [pointMode],
					undoRedo: {
						modeLevel: new TerraDrawModeUndoRedo(),
					},
				});

				draw.start();
				draw.setMode("point");

				const callback = jest.fn();
				draw.on("history", callback);

				pointMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));

				expect(callback).toHaveBeenLastCalledWith({
					cause: "push",
					stack: "mode",
					undoSize: 0,
					redoSize: 0,
				});
			});

			it("emits history on finish with session stack when session level is enabled", () => {
				const pointMode = new TerraDrawPointMode();
				const draw = new TerraDraw({
					adapter,
					modes: [pointMode],
					undoRedo: {
						sessionLevel: new TerraDrawSessionUndoRedo(),
					},
				});

				draw.start();
				draw.setMode("point");

				const callback = jest.fn();
				draw.on("history", callback);

				pointMode.onClick(MockCursorEvent({ lng: -25, lat: 34 }));

				expect(callback).toHaveBeenLastCalledWith({
					cause: "push",
					stack: "session",
					undoSize: 1,
					redoSize: 0,
				});
			});

			it("is called when feature is finished with linestring mode", async () => {
				const lineStringMode = new TerraDrawLineStringMode();
				const draw = new TerraDraw({
					adapter,
					modes: [lineStringMode],
				});

				draw.start();

				draw.setMode("linestring");

				const callback = jest.fn();
				draw.on("finish", callback);

				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(2);

				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(1);

				expect(callback).toHaveBeenCalledTimes(1);
				expect(callback).toHaveBeenCalledWith(expect.any(String), {
					action: "draw",
					mode: "linestring",
				});

				const id = callback.mock.calls[0][0];
				const feature = draw.getSnapshotFeature(id);
				expect(feature).toBeDefined();
				expect(feature!.geometry).toEqual({
					type: "LineString",
					coordinates: [
						[0, 0],
						[0.000001, 0.000001],
					],
				});

				// LineString can be removed
				draw.removeFeatures([id]);
				expect(draw.getSnapshotFeature(id)).toBeUndefined();

				draw.stop();
			});

			it("is called when feature is dragged in editable linestring mode", async () => {
				const lineStringMode = new TerraDrawLineStringMode({
					editable: true,
				});
				const draw = new TerraDraw({
					adapter,
					modes: [lineStringMode],
				});

				draw.start();

				draw.setMode("linestring");

				const callback = jest.fn();
				draw.on("finish", callback);

				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(2);

				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(1);

				expect(callback).toHaveBeenCalledTimes(1);
				expect(callback).toHaveBeenCalledWith(expect.any(String), {
					action: "draw",
					mode: "linestring",
				});

				lineStringMode.onDragStart(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
					adapter.setDraggability,
				);
				lineStringMode.onDrag(
					MockCursorEvent({ lng: 0.000002, lat: 0.000002 }),
					adapter.setDraggability,
				);
				lineStringMode.onDragEnd(
					MockCursorEvent({ lng: 0.000002, lat: 0.000002 }),
					adapter.setDraggability,
				);

				expect(callback).toHaveBeenCalledTimes(2);
				expect(callback).toHaveBeenNthCalledWith(2, expect.any(String), {
					action: "edit",
					mode: "linestring",
				});
				const id = callback.mock.calls[1][0];

				// LineString can be removed
				draw.removeFeatures([id]);
				expect(draw.getSnapshotFeature(id)).toBeUndefined();

				draw.stop();
			});

			it("is not called when feature is drawn but clear is called before finishing", async () => {
				const lineStringMode = new TerraDrawLineStringMode();
				const draw = new TerraDraw({
					adapter,
					modes: [lineStringMode],
				});

				draw.start();

				draw.setMode("linestring");

				const callback = jest.fn();
				draw.on("finish", callback);

				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(2);

				draw.clear();

				expect(draw.getSnapshot()).toHaveLength(0);
				expect(callback).toHaveBeenCalledTimes(0);

				draw.stop();
			});

			it("clear does not error when clear is being called in its callback for linestring mode", async () => {
				const lineStringMode = new TerraDrawLineStringMode({
					editable: true,
				});
				const draw = new TerraDraw({
					adapter,
					modes: [lineStringMode],
				});

				jest.spyOn(draw, "clear");

				draw.start();

				draw.setMode("linestring");

				draw.on("finish", () => {
					draw.clear();
				});

				draw.start();

				draw.setMode("linestring");

				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(2);

				// Close the linestring
				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(0);
				expect(draw.clear).toHaveBeenCalledTimes(1);
			});

			it("clear does not error when clear is being called in its callback for polygon mode", async () => {
				const polygonMode = new TerraDrawPolygonMode();
				const draw = new TerraDraw({
					adapter,
					modes: [polygonMode],
				});

				jest.spyOn(draw, "clear");

				draw.start();

				draw.on("finish", () => {
					draw.clear();
				});

				draw.setMode("polygon");

				polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				const snapshot = draw.getSnapshot();
				expect(snapshot).toHaveLength(3);
				expect(
					snapshot.filter(
						(feature) => feature.properties[COMMON_PROPERTIES.CLOSING_POINT],
					),
				).toHaveLength(2);
				expect(
					snapshot.filter((feature) => feature.geometry.type === "Polygon"),
				).toHaveLength(1);

				// Close the polygon
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				expect(draw.getSnapshot()).toHaveLength(0);
				expect(draw.clear).toHaveBeenCalledTimes(1);
			});

			it("clear does not error when clear is being called in its callback for polygon mode with coordinate points enabled", async () => {
				const polygonMode = new TerraDrawPolygonMode({
					showCoordinatePoints: true,
				});
				const draw = new TerraDraw({
					adapter,
					modes: [polygonMode],
				});

				jest.spyOn(draw, "clear");

				draw.start();

				draw.on("finish", () => {
					draw.clear();
				});

				draw.setMode("polygon");

				polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				const snapshot = draw.getSnapshot();
				expect(snapshot).toHaveLength(7);
				// One extra coordinate point for the live point that we manipulate for mouse movements
				expect(
					snapshot.filter(
						(feature) => feature.properties[COMMON_PROPERTIES.COORDINATE_POINT],
					),
				).toHaveLength(4);
				expect(
					snapshot.filter(
						(feature) => feature.properties[COMMON_PROPERTIES.CLOSING_POINT],
					),
				).toHaveLength(2);
				expect(
					snapshot.filter((feature) => feature.geometry.type === "Polygon"),
				).toHaveLength(1);

				// Close the polygon
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				expect(draw.getSnapshot()).toHaveLength(0);
				expect(draw.clear).toHaveBeenCalledTimes(1);
			});

			it("remove and then stop being called does not error when clear is being called in its callback for polygon mode", async () => {
				const polygonMode = new TerraDrawPolygonMode();
				const draw = new TerraDraw({
					adapter,
					modes: [polygonMode],
				});

				jest.spyOn(draw, "stop");

				draw.start();

				draw.on("finish", (id) => {
					draw.removeFeatures([id]);
					draw.stop();
				});

				draw.setMode("polygon");

				polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				const snapshot = draw.getSnapshot();
				expect(snapshot).toHaveLength(3);
				expect(
					snapshot.filter(
						(feature) => feature.properties[COMMON_PROPERTIES.CLOSING_POINT],
					),
				).toHaveLength(2);
				expect(
					snapshot.filter((feature) => feature.geometry.type === "Polygon"),
				).toHaveLength(1);

				// Close the polygon
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				expect(draw.getSnapshot()).toHaveLength(0);
				expect(draw.stop).toHaveBeenCalledTimes(1);
			});

			it("remove and then stop being called does not error when clear is being called in its callback for linestring mode", async () => {
				const lineStringMode = new TerraDrawLineStringMode();
				const draw = new TerraDraw({
					adapter,
					modes: [lineStringMode],
				});

				jest.spyOn(draw, "stop");

				draw.start();

				draw.on("finish", (id) => {
					draw.removeFeatures([id]);
					draw.stop();
				});

				draw.setMode("linestring");

				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				const snapshot = draw.getSnapshot();
				expect(snapshot).toHaveLength(2);
				expect(
					snapshot.filter(
						(feature) => feature.properties[COMMON_PROPERTIES.CLOSING_POINT],
					),
				).toHaveLength(1);
				expect(
					snapshot.filter((feature) => feature.geometry.type === "LineString"),
				).toHaveLength(1);

				// Close the line string
				lineStringMode.onClick(
					MockCursorEvent({ lng: 0.000001, lat: 0.000001 }),
				);

				expect(draw.getSnapshot()).toHaveLength(0);
				expect(draw.stop).toHaveBeenCalledTimes(1);
			});

			it("setMode to static does not clear current features", async () => {
				const polygonMode = new TerraDrawPolygonMode();
				const draw = new TerraDraw({
					adapter,
					modes: [polygonMode],
				});

				jest.spyOn(draw, "stop");

				draw.start();

				draw.on("finish", () => {
					draw.setMode("static");
				});

				draw.setMode("polygon");

				polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				// Close the polygon
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				const features = draw.getSnapshot();
				expect(features).toHaveLength(1);
				expect(features[0].geometry.type).toBe("Polygon");
			});

			it("setMode to static does not clear current features", async () => {
				const polygonMode = new TerraDrawPolygonMode();
				const lineStringMode = new TerraDrawLineStringMode();
				const draw = new TerraDraw({
					adapter,
					modes: [polygonMode, lineStringMode],
				});

				jest.spyOn(draw, "stop");

				draw.start();

				draw.on("finish", () => {
					draw.setMode("linestring");
				});

				draw.setMode("polygon");

				polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				// Close the polygon
				polygonMode.onClick(MockCursorEvent({ lng: 0.000002, lat: 0.000002 }));

				const features = draw.getSnapshot();
				expect(features).toHaveLength(1);
				expect(features[0].geometry.type).toBe("Polygon");
			});
		});
	});

	describe("off", () => {
		it("it does not call on change once it has been removed", async () => {
			const draw = new TerraDraw({
				adapter,
				modes: [new TerraDrawPointMode()],
			});

			draw.start();

			const callback = jest.fn();
			draw.on("change", callback);
			draw.off("change", callback);

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Point",
						coordinates: [-25.431289673, 34.355907891],
					},
					properties: {
						mode: "point",
					},
				},
			]);

			expect(callback).not.toHaveBeenCalled();
		});
	});

	describe("keyboard shortcuts", () => {
		const getRegisteredCallbacks = (
			adapter: TerraDrawTestAdapter,
		): TerraDrawCallbacks => {
			const typedAdapter = adapter as unknown as {
				_currentModeCallbacks?: TerraDrawCallbacks;
			};

			if (!typedAdapter._currentModeCallbacks) {
				throw new Error("Adapter callbacks have not been registered");
			}

			return typedAdapter._currentModeCallbacks;
		};

		it("uses cmd+z and cmd+shift+z for drawing mode undo and redo", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					modeLevel: new TerraDrawModeUndoRedo(),
					keyboardShortcuts: new TerraDrawUndoRedoKeyboardShortcuts(),
				},
			});

			draw.start();
			draw.setMode("linestring");

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));
			expect(draw.getSnapshot()).toHaveLength(2);

			const undoEvent = MockKeyboardEvent({
				key: "z",
				heldKeys: ["Meta", "z"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(undoEvent);

			expect(draw.getSnapshot()).toHaveLength(1);
			expect(undoEvent.preventDefault).toHaveBeenCalledTimes(1);

			const redoEvent = MockKeyboardEvent({
				key: "z",
				heldKeys: ["Meta", "Shift", "z"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(redoEvent);

			expect(draw.getSnapshot()).toHaveLength(2);
			expect(redoEvent.preventDefault).toHaveBeenCalledTimes(1);
		});

		it("uses ctrl+z and ctrl+y for global undo and redo", () => {
			const pointMode = new TerraDrawPointMode();
			const draw = new TerraDraw({
				adapter,
				modes: [pointMode],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
					keyboardShortcuts: new TerraDrawUndoRedoKeyboardShortcuts(),
				},
			});

			draw.start();
			draw.setMode("point");

			pointMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(draw.getSnapshot()).toHaveLength(1);

			const undoEvent = MockKeyboardEvent({
				key: "z",
				heldKeys: ["Control", "z"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(undoEvent);

			expect(draw.getSnapshot()).toHaveLength(0);
			expect(undoEvent.preventDefault).toHaveBeenCalledTimes(1);

			const redoEvent = MockKeyboardEvent({
				key: "y",
				heldKeys: ["Control", "y"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(redoEvent);

			expect(draw.getSnapshot()).toHaveLength(1);
			expect(redoEvent.preventDefault).toHaveBeenCalledTimes(1);
		});

		it("allows undo again after redo for session-level polygon history", () => {
			const polygonMode = new TerraDrawPolygonMode();
			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("polygon");

			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(draw.canUndo()).toBe(true);
			expect(draw.getSnapshot()).toHaveLength(1);

			expect(draw.undo()).toBe(true);
			expect(draw.canRedo()).toBe(true);
			expect(draw.getSnapshot()).toHaveLength(0);

			expect(draw.redo()).toBe(true);
			expect(draw.canUndo()).toBe(true);
			expect(draw.getSnapshot()).toHaveLength(1);

			expect(draw.undo()).toBe(true);
			expect(draw.getSnapshot()).toHaveLength(0);
		});

		it("clears session undo/redo history via clearUndoRedoHistory", () => {
			const polygonMode = new TerraDrawPolygonMode();
			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("polygon");

			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(draw.canUndo()).toBe(true);

			draw.clearUndoRedoHistory();

			expect(draw.canUndo()).toBe(false);
			expect(draw.canRedo()).toBe(false);
			expect(draw.undo()).toBe(false);
			expect(draw.redo()).toBe(false);
			expect(draw.getSnapshot()).toHaveLength(1);
		});

		it("undoes clear after clearUndoRedoHistory for all current features", () => {
			const polygonMode = new TerraDrawPolygonMode();
			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("polygon");

			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[1, 1],
								[1.000001, 1],
								[1.000001, 1.000001],
								[1, 1],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[2, 2],
								[2.000001, 2],
								[2.000001, 2.000001],
								[2, 2],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			expect(draw.getSnapshot()).toHaveLength(3);

			draw.clearUndoRedoHistory();
			expect(draw.canUndo()).toBe(false);

			draw.clear();
			expect(draw.getSnapshot()).toHaveLength(0);

			expect(draw.undo()).toBe(true);
			expect(draw.getSnapshot()).toHaveLength(3);
		});

		it("can redo clear after undo when clear follows clearUndoRedoHistory", () => {
			const polygonMode = new TerraDrawPolygonMode();
			const draw = new TerraDraw({
				adapter,
				modes: [polygonMode],
				undoRedo: {
					sessionLevel: new TerraDrawSessionUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("polygon");

			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0.000001, lat: 0.000001 }));
			polygonMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			draw.addFeatures([
				{
					type: "Feature",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[1, 1],
								[1.000001, 1],
								[1.000001, 1.000001],
								[1, 1],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			]);

			expect(draw.getSnapshot()).toHaveLength(2);

			draw.clearUndoRedoHistory();
			draw.clear();

			expect(draw.undo()).toBe(true);
			expect(draw.getSnapshot()).toHaveLength(2);
			expect(draw.redo()).toBe(true);
			expect(draw.getSnapshot()).toHaveLength(0);
		});

		it("clears mode undo/redo history via clearUndoRedoHistory", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					modeLevel: new TerraDrawModeUndoRedo(),
				},
			});

			draw.start();
			draw.setMode("linestring");

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(draw.canUndo()).toBe(true);

			draw.clearUndoRedoHistory();

			expect(draw.canUndo()).toBe(false);
			expect(draw.canRedo()).toBe(false);
			expect(draw.undo()).toBe(false);
			expect(draw.redo()).toBe(false);
			expect(draw.getSnapshot()).toHaveLength(1);
		});

		it("does not handle mode undo while drawing when undoRedo.drawing is disabled", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					keyboardShortcuts: new TerraDrawUndoRedoKeyboardShortcuts(),
				},
			});

			draw.start();
			draw.setMode("linestring");

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(draw.getSnapshot()).toHaveLength(1);

			const undoEvent = MockKeyboardEvent({
				key: "z",
				heldKeys: ["Meta", "z"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(undoEvent);

			expect(draw.getSnapshot()).toHaveLength(1);
			expect(undoEvent.preventDefault).not.toHaveBeenCalled();
		});

		it("handles mode undo while drawing when undoRedo.drawing is enabled", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					modeLevel: new TerraDrawModeUndoRedo(),
					keyboardShortcuts: new TerraDrawUndoRedoKeyboardShortcuts(),
				},
			});

			draw.start();
			draw.setMode("linestring");

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(draw.getSnapshot()).toHaveLength(1);

			const undoEvent = MockKeyboardEvent({
				key: "z",
				heldKeys: ["Meta", "z"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(undoEvent);

			expect(draw.getSnapshot()).toHaveLength(0);
			expect(undoEvent.preventDefault).toHaveBeenCalledTimes(1);
		});

		it("uses custom keyboard shortcuts when configured via injected matcher", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const shortcutMatcher = {
				isUndoKeyboardShortcut: (event: { key: string }) =>
					event.key.toLowerCase() === "u",
				isRedoKeyboardShortcut: (event: { key: string }) =>
					event.key.toLowerCase() === "r",
			};

			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					modeLevel: new TerraDrawModeUndoRedo(),
					keyboardShortcuts: shortcutMatcher,
				},
			});

			draw.start();
			draw.setMode("linestring");

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));
			expect(draw.getSnapshot()).toHaveLength(2);

			const defaultUndoEvent = MockKeyboardEvent({
				key: "z",
				heldKeys: ["Meta", "z"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(defaultUndoEvent);

			expect(draw.getSnapshot()).toHaveLength(2);
			expect(defaultUndoEvent.preventDefault).not.toHaveBeenCalled();

			const customUndoEvent = MockKeyboardEvent({
				key: "u",
				heldKeys: ["Meta", "u"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(customUndoEvent);

			expect(draw.getSnapshot()).toHaveLength(1);
			expect(customUndoEvent.preventDefault).toHaveBeenCalledTimes(1);

			const customRedoEvent = MockKeyboardEvent({
				key: "r",
				heldKeys: ["Meta", "r"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(customRedoEvent);

			expect(draw.getSnapshot()).toHaveLength(2);
			expect(customRedoEvent.preventDefault).toHaveBeenCalledTimes(1);
		});

		it("uses an injected keyboard shortcuts matcher class", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const draw = new TerraDraw({
				adapter,
				modes: [lineStringMode],
				undoRedo: {
					modeLevel: new TerraDrawModeUndoRedo(),
					keyboardShortcuts: new TerraDrawUndoRedoKeyboardShortcuts({
						undo: [{ key: "u", heldKeys: ["Meta"] }],
						redo: [{ key: "r", heldKeys: ["Meta"] }],
					}),
				},
			});

			draw.start();
			draw.setMode("linestring");

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));
			expect(draw.getSnapshot()).toHaveLength(2);

			const customUndoEvent = MockKeyboardEvent({
				key: "u",
				heldKeys: ["Meta", "u"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(customUndoEvent);

			expect(draw.getSnapshot()).toHaveLength(1);
			expect(customUndoEvent.preventDefault).toHaveBeenCalledTimes(1);

			const customRedoEvent = MockKeyboardEvent({
				key: "r",
				heldKeys: ["Meta", "r"],
			});

			getRegisteredCallbacks(adapter).onKeyDown(customRedoEvent);

			expect(draw.getSnapshot()).toHaveLength(2);
			expect(customRedoEvent.preventDefault).toHaveBeenCalledTimes(1);
		});
	});
});
