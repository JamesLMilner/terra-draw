import { FeatureId, GeoJSONStoreFeatures, JSONObject } from "../../store/store";
import { MockModeConfig } from "../../test/mock-mode-config";
import { MockCursorEvent } from "../../test/mock-cursor-event";
import { ValidateNotSelfIntersecting } from "../../validations/not-self-intersecting.validation";
import { TerraDrawLineStringMode } from "./linestring.mode";
import { MockKeyboardEvent } from "../../test/mock-keyboard-event";
import { COMMON_PROPERTIES, TerraDrawGeoJSONStore } from "../../common";
import { DefaultPointerEvents } from "../base.mode";
import { MockLineString } from "../../test/mock-features";
import { LineString } from "geojson";

describe("TerraDrawLineStringMode", () => {
	describe("constructor", () => {
		it("constructs with no options", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			expect(lineStringMode.mode).toBe("linestring");
			expect(lineStringMode.styles).toStrictEqual({});
		});

		it("constructs with options", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: { lineStringColor: "#ffffff" },
				keyEvents: { cancel: "Backspace", finish: "Enter" },
			});
			expect(lineStringMode.styles).toStrictEqual({
				lineStringColor: "#ffffff",
			});
		});

		it("constructs with null key events", () => {
			new TerraDrawLineStringMode({
				styles: { lineStringColor: "#ffffff" },
				keyEvents: null,
			});

			new TerraDrawLineStringMode({
				styles: { lineStringColor: "#ffffff" },
				keyEvents: { cancel: null, finish: null },
			});
		});

		it("constructs with custom mode name", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				modeName: "custom",
			});
			expect(lineStringMode.mode).toBe("custom");
		});
	});

	describe("lifecycle", () => {
		it("registers correctly", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			expect(lineStringMode.state).toBe("unregistered");
			lineStringMode.register(MockModeConfig(lineStringMode.mode));
			expect(lineStringMode.state).toBe("registered");
		});

		it("setting state directly throws error", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			expect(() => {
				lineStringMode.state = "started";
			}).toThrow();
		});

		it("stopping before not registering throws error", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			expect(() => {
				lineStringMode.stop();
			}).toThrow();
		});

		it("starting before not registering throws error", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			expect(() => {
				lineStringMode.start();
			}).toThrow();
		});

		it("starting before not registering throws error", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			expect(() => {
				lineStringMode.start();
			}).toThrow();
		});

		it("registering multiple times throws an error", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			expect(() => {
				lineStringMode.register(MockModeConfig(lineStringMode.mode));
				lineStringMode.register(MockModeConfig(lineStringMode.mode));
			}).toThrow();
		});

		it("can start correctly", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			lineStringMode.register(MockModeConfig(lineStringMode.mode));
			lineStringMode.start();

			expect(lineStringMode.state).toBe("started");
		});

		it("can stop correctly", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			lineStringMode.register(MockModeConfig(lineStringMode.mode));
			lineStringMode.start();
			lineStringMode.stop();

			expect(lineStringMode.state).toBe("stopped");
		});
	});

	describe("updateOptions", () => {
		it("can change cursors", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			lineStringMode.updateOptions({
				cursors: {
					start: "pointer",
					close: "pointer",
				},
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();
			expect(mockConfig.setCursor).toHaveBeenCalledWith("pointer");
		});

		it("can change key events", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			lineStringMode.updateOptions({
				keyEvents: {
					cancel: "C",
					finish: "F",
				},
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			let features = mockConfig.store.copyAll();
			expect(features.length).toBe(1);

			lineStringMode.onKeyUp(MockKeyboardEvent({ key: "C" }));

			features = mockConfig.store.copyAll();
			expect(features.length).toBe(0);
		});

		it("can update styles", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.updateOptions({
				styles: {
					lineStringColor: "#ffffff",
				},
			});
			expect(lineStringMode.styles).toStrictEqual({
				lineStringColor: "#ffffff",
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(1);
		});

		it("can handle changes to showCoordinatePoints when there are no linestrings in the mode", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				showCoordinatePoints: false,
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.updateOptions({
				showCoordinatePoints: true,
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(0);

			const coordinatePoints = mockConfig.store.copyAllWhere(
				(properties) =>
					properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
			);
			expect(coordinatePoints.length).toBe(0);
		});

		it("can handle changes to showCoordinatePoints when there are linestrings in the mode", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				showCoordinatePoints: false,
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create an initial line string
			const mockLineString = MockLineString();
			const [featureId] = mockConfig.store.create([
				{
					geometry: mockLineString.geometry,
					properties: mockLineString.properties as JSONObject,
				},
			]);

			// Set the onChange count to 0
			mockConfig.onChange.mockClear();

			lineStringMode.updateOptions({
				showCoordinatePoints: true,
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(2);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[expect.any(String), expect.any(String)],
				"create",
				undefined,
			);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				2,
				[featureId],
				"update",
				{ target: "properties" },
			);

			const coordinatePoints = mockConfig.store.copyAllWhere(
				(properties) =>
					properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
			);
			expect(coordinatePoints.length).toBe(2);
		});
	});

	describe("onMouseMove", () => {
		let lineStringMode: TerraDrawLineStringMode;
		let onChange: jest.Mock;
		let store: TerraDrawGeoJSONStore;

		beforeEach(() => {
			lineStringMode = new TerraDrawLineStringMode();
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();
		});

		it("does nothing if no clicks have occurred ", () => {
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(onChange).not.toHaveBeenCalled();
		});

		it("updates the coordinate to the mouse position if a coordinate has been created", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(onChange).toHaveBeenCalledTimes(2);

			const features = store.copyAll();
			expect(features.length).toBe(1);

			expect(features[0].geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
			]);
		});

		it("hides the snapping guidance point when configured", () => {
			lineStringMode = new TerraDrawLineStringMode({
				snapping: {
					toCustom: () => [5, 5],
					showSnappingPoint: false,
				},
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			store = mockConfig.store;
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(
				store.copyAllWhere(
					(properties) => properties[COMMON_PROPERTIES.SNAPPING_POINT] === true,
				),
			).toHaveLength(0);
			expect(store.copyAll()[0].geometry.coordinates).toStrictEqual([
				[5, 5],
				[5, 5],
			]);
		});

		it("keeps a coordinate point at the current cursor position when showCoordinatePoints is true", () => {
			lineStringMode = new TerraDrawLineStringMode({
				showCoordinatePoints: true,
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			const coordinatePoints = store
				.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				)
				.sort(
					(a, b) =>
						(a.properties.index as number) - (b.properties.index as number),
				);

			// index 1 is the "live" point while drawing
			expect(coordinatePoints[1].geometry.coordinates).toStrictEqual([1, 1]);
		});

		it("passes a current geometry snapshot to snapping.toCustom while drawing", () => {
			const onSnapshot = jest.fn();

			lineStringMode = new TerraDrawLineStringMode({
				snapping: {
					toCustom: (_event, context) => {
						onSnapshot(context.getCurrentGeometrySnapshot());
						return undefined;
					},
				},
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(onSnapshot).toHaveBeenCalledTimes(2);
			expect(onSnapshot).toHaveBeenNthCalledWith(1, null);
			expect(onSnapshot).toHaveBeenNthCalledWith(
				2,
				expect.objectContaining({ type: "LineString" }),
			);
		});
	});

	describe("onClick", () => {
		let lineStringMode: TerraDrawLineStringMode;
		let onChange: jest.Mock;
		let onFinish: jest.Mock;
		let store: TerraDrawGeoJSONStore;

		beforeEach(() => {
			lineStringMode = new TerraDrawLineStringMode({ editable: true });
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();
		});

		it("creates and updates coordinate points whilst drawing when showCoordinatePoints is true", () => {
			lineStringMode = new TerraDrawLineStringMode({
				showCoordinatePoints: true,
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// First click creates the line. Coordinate points are created for both
			// the first committed coordinate and the current "live" coordinate.
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			let coordinatePoints = store
				.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				)
				.sort(
					(a, b) =>
						(a.properties.index as number) - (b.properties.index as number),
				);
			expect(coordinatePoints.length).toBe(2);
			expect(coordinatePoints[0].geometry.type).toBe("Point");
			expect(coordinatePoints[0].geometry.coordinates).toStrictEqual([0, 0]);
			expect(coordinatePoints[1].geometry.coordinates).toStrictEqual([0, 0]);

			// Move the mouse so the line updates, then commit.
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			// Second click commits another coordinate, coordinate points should be in sync
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			coordinatePoints = store
				.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				)
				.sort(
					(a, b) =>
						(a.properties.index as number) - (b.properties.index as number),
				);
			expect(coordinatePoints.length).toBe(3);
			expect(coordinatePoints[0].geometry.coordinates).toStrictEqual([0, 0]);
			expect(coordinatePoints[1].geometry.coordinates).toStrictEqual([1, 1]);
			expect(coordinatePoints[2].geometry.coordinates).toStrictEqual([1, 1]);

			// Third click commits a third coordinate, coordinate points should become 3
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			coordinatePoints = store
				.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				)
				.sort(
					(a, b) =>
						(a.properties.index as number) - (b.properties.index as number),
				);
			expect(coordinatePoints.length).toBe(4);
			expect(coordinatePoints[2].geometry.coordinates).toStrictEqual([2, 2]);
			expect(coordinatePoints[3].geometry.coordinates).toStrictEqual([2, 2]);

			// Sanity: coordinatePointIds exist on the linestring feature
			const lineString = store.copyAllWhere(
				(properties) => properties.mode === lineStringMode.mode,
			)[0];
			expect(
				lineString.properties[COMMON_PROPERTIES.COORDINATE_POINT_IDS],
			).toHaveLength(4);

			// Ensure we haven't accidentally finished and removed the drawing feature
			expect(onChange).toHaveBeenCalled();
		});

		it("creates two identical coordinates on click", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(onChange).toHaveBeenCalledTimes(1);

			const features = store.copyAll();
			expect(features.length).toBe(1);

			expect(features[0].geometry.coordinates).toStrictEqual([
				[0, 0],
				[0, 0],
			]);
		});

		it("creates two additional identical coordinates on second click", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(onChange).toHaveBeenCalledTimes(4);

			const features = store.copyAll();

			// Drawn LineString and Closing point
			expect(features.length).toBe(2);

			expect(features[0].geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[1, 1],
			]);
		});

		it("finishes the line on the the third click", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			let [lineString, closingPoint] = store.copyAll();

			// Drawn LineString and Closing point
			expect(lineString).toBeDefined();
			expect(closingPoint).toBeDefined();

			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[1, 1],
			]);

			expect(closingPoint.geometry.coordinates).toStrictEqual([1, 1]);
			expect(closingPoint.properties[COMMON_PROPERTIES.CLOSING_POINT]).toBe(
				true,
			);

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onChange).not.toHaveBeenCalledWith([closingPoint.id], "delete");

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onChange).toHaveBeenCalledWith(
				[closingPoint.id],
				"delete",
				undefined,
			);

			expect(onFinish).toHaveBeenCalledTimes(1);
			expect(onFinish).toHaveBeenCalledWith(lineString.id, {
				action: "draw",
				mode: "linestring",
			});

			[lineString, closingPoint] = store.copyAll();
			expect(lineString).toBeDefined();
			expect(closingPoint).toBeUndefined();

			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[2, 2],
			]);
		});

		it("auto-finishes on the Nth committed coordinate when finishOnNthCoordinate is set", () => {
			lineStringMode = new TerraDrawLineStringMode({
				finishOnNthCoordinate: 3,
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// 1st click creates the line (committed coordinates: 1)
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			// 2nd click commits another coordinate (committed coordinates: 2)
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			let [lineString, closingPoint] = store.copyAll();
			expect(lineString).toBeDefined();
			expect(closingPoint).toBeDefined();
			expect(lineString.geometry.type).toBe("LineString");
			expect(lineString.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING]).toBe(
				true,
			);

			// 3rd click commits a third coordinate (committed coordinates: 3) and should auto-finish
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onFinish).toHaveBeenCalledTimes(1);
			expect(onFinish).toHaveBeenCalledWith(lineString.id, {
				action: "draw",
				mode: "linestring",
			});

			// Closing point should be deleted when finished
			[lineString, closingPoint] = store.copyAll();
			expect(closingPoint).toBeUndefined();
			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[2, 2],
			]);
			expect(
				lineString.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING],
			).toBeUndefined();
		});

		it("finishes the line on the the third click with snapping toCoordinate enabled", () => {
			lineStringMode = new TerraDrawLineStringMode({
				snapping: { toCoordinate: true },
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			let [lineString, closingPoint] = store.copyAll();

			// Drawn LineString and Closing point
			expect(lineString).toBeDefined();
			expect(closingPoint).toBeDefined();

			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[1, 1],
			]);

			expect(lineString.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING]).toBe(
				true,
			);

			expect(closingPoint.geometry.coordinates).toStrictEqual([1, 1]);

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onChange).not.toHaveBeenCalledWith([expect.any(String)], "delete");

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onChange).toHaveBeenCalledWith(
				[closingPoint.id],
				"delete",
				undefined,
			);

			expect(onFinish).toHaveBeenCalledTimes(1);
			expect(onFinish).toHaveBeenCalledWith(lineString.id, {
				action: "draw",
				mode: "linestring",
			});

			[lineString, closingPoint] = store.copyAll();
			expect(lineString).toBeDefined();
			expect(closingPoint).toBeUndefined();

			expect(lineString.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING]).toBe(
				undefined,
			);

			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[2, 2],
			]);
		});

		it("can snap from existing line once finished with snapping toCoordinate enabled", () => {
			lineStringMode = new TerraDrawLineStringMode({
				snapping: { toCoordinate: true },
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onFinish).toHaveBeenCalledTimes(1);

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2.1, lat: 2.1 }));

			const features = store.copyAll();
			expect(features.length).toBe(2);

			expect(features[1].geometry.type).toBe("Point");
			expect(features[1].properties.snappingPoint).toBe(true);
			expect(features[1].geometry.coordinates).toStrictEqual([2, 2]);
		});

		it("can snap from existing line once finished with snapping toLine enabled", () => {
			lineStringMode = new TerraDrawLineStringMode({
				snapping: { toLine: true },
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onFinish).toHaveBeenCalledTimes(1);

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2.1, lat: 2.1 }));

			const features = store.copyAll();
			expect(features.length).toBe(2);

			expect(features[1].geometry.type).toBe("Point");
			expect(features[1].properties.snappingPoint).toBe(true);
			expect(features[1].geometry.coordinates).toStrictEqual([2, 2]);
		});

		it("can snap from existing line once finished with snapping toLine and toCoordinate enabled", () => {
			lineStringMode = new TerraDrawLineStringMode({
				snapping: { toLine: true, toCoordinate: true },
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 4, lat: 4 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 4, lat: 4 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 8, lat: 8 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 8, lat: 8 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 8, lat: 8 }));

			expect(onFinish).toHaveBeenCalledTimes(1);

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			const features = store.copyAll();
			expect(features.length).toBe(2);

			expect(features[1].geometry.type).toBe("Point");
			expect(features[1].properties.snappingPoint).toBe(true);
			expect(features[1].geometry.coordinates).toStrictEqual([
				1.999389836, 2.000609297,
			]);
		});

		it.each([
			{ custom: [2, 2], expected: [2, 2] },
			{ custom: undefined, expected: [0, 0] },
		])(
			"uses custom snapping when available with a feature target",
			({ custom, expected }) => {
				const mode = new TerraDrawLineStringMode({
					snapping: {
						toFeature: {
							filter: (feature) => feature.properties?.mode === "point",
						},
						toCustom: () => custom,
					},
				});
				const config = MockModeConfig(mode.mode);
				const { store } = config;
				store.create([
					{
						geometry: { type: "Point", coordinates: [0, 0] },
						properties: { mode: "point" },
					},
				]);
				mode.register(config);
				mode.start();

				mode.onMouseMove(MockCursorEvent({ lng: 0.1, lat: 0.1 }));
				const [guidance] = store.copyAllWhere((properties) =>
					Boolean(properties[COMMON_PROPERTIES.SNAPPING_POINT]),
				);
				expect(guidance.geometry.coordinates).toEqual(expected);

				mode.onClick(MockCursorEvent({ lng: 0.1, lat: 0.1 }));
				const [line] = store.copyAllWhere(
					(properties) => properties.mode === mode.mode,
				);
				expect(line.geometry.coordinates).toEqual([expected, expected]);
			},
		);

		it("can snap from existing line once finished with snapping toCustom enabled", () => {
			const coordinates = [
				[5, 5],
				[5, 5],
				[5, 10],
				[5, 10],
				[10, 10],
			];

			lineStringMode = new TerraDrawLineStringMode({
				snapping: {
					toCustom: () => {
						const coord = coordinates.shift();
						return coord;
					},
				},
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(onFinish).toHaveBeenCalledTimes(0);
			let [lineString] = store.copyAll();
			expect(lineString.geometry.coordinates).toStrictEqual([
				[5, 5],
				[5, 10],
				[5, 10],
			]);

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onFinish).toHaveBeenCalledTimes(0);
			[lineString] = store.copyAll();
			expect(lineString.geometry.coordinates).toStrictEqual([
				[5, 5],
				[5, 10],
				[10, 10],
				[2, 2],
			]);

			// We can't close with a snapping click
			lineStringMode.onClick(MockCursorEvent({ lng: 10, lat: 10 }));

			expect(onFinish).toHaveBeenCalledTimes(1);
			expect(onFinish).toHaveBeenCalledWith(lineString.id, {
				action: "draw",
				mode: "linestring",
			});

			[lineString] = store.copyAll();
			expect(lineString.geometry.coordinates).toStrictEqual([
				[5, 5],
				[5, 10],
				[10, 10],
			]);
		});

		it("right click can delete a point if editable is true", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			let [lineString, closingPoint] = store.copyAll();

			// Drawn LineString and Closing point
			expect(lineString).toBeDefined();
			expect(closingPoint).toBeDefined();

			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[1, 1],
			]);

			expect(closingPoint.geometry.coordinates).toStrictEqual([1, 1]);

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onChange).not.toHaveBeenCalledWith([expect.any(String)], "delete");

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(onChange).toHaveBeenCalledWith(
				[expect.any(String)],
				"delete",
				undefined,
			);

			expect(onFinish).toHaveBeenCalledTimes(1);

			[lineString, closingPoint] = store.copyAll();
			expect(lineString).toBeDefined();
			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[2, 2],
			]);
			expect(closingPoint).toBeUndefined();

			onChange.mockClear();

			// Delete a coordinate
			lineStringMode.onClick(
				MockCursorEvent({ lng: 1, lat: 1, button: "right" }),
			);

			expect(onChange).toHaveBeenCalledWith([lineString.id], "update", {
				target: "geometry",
			});

			// Verify coordinate has been removed
			const featuresAfter = store.copyAll();
			expect(featuresAfter.length).toBe(1);
			const [updatedLineString] = featuresAfter;
			expect(updatedLineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[2, 2],
			]);
		});

		it("does not delete a point when editable is disabled via updateOptions", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			const [lineStringBefore] = store.copyAll();
			expect(lineStringBefore.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[2, 2],
			]);

			lineStringMode.updateOptions({ editable: false });
			onChange.mockClear();

			lineStringMode.onClick(
				MockCursorEvent({ lng: 1, lat: 1, button: "right" }),
			);

			expect(onChange).not.toHaveBeenCalledWith(
				[expect.any(String)],
				"update",
				expect.objectContaining({ target: "geometry" }),
			);

			const [lineStringAfter] = store.copyAll();
			expect(lineStringAfter.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[2, 2],
			]);
		});

		describe("with leftClick pointer event set to false", () => {
			beforeEach(() => {
				lineStringMode = new TerraDrawLineStringMode({
					pointerEvents: {
						...DefaultPointerEvents,
						leftClick: false,
					},
				});
				const mockConfig = MockModeConfig(lineStringMode.mode);

				store = mockConfig.store;
				lineStringMode.register(mockConfig);
				lineStringMode.start();
			});

			it("should not allow click", () => {
				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

				lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

				let features = store.copyAll();
				expect(features.length).toBe(0);
			});
		});

		describe("validations", () => {
			it("does create a line if it has intersections and no validation provided", () => {
				lineStringMode = new TerraDrawLineStringMode();

				const mockConfig = MockModeConfig(lineStringMode.mode);
				onChange = mockConfig.onChange;
				store = mockConfig.store;

				lineStringMode.register(mockConfig);
				lineStringMode.start();

				lineStringMode.onClick(
					MockCursorEvent({
						lng: 6.50390625,
						lat: 32.99023555965106,
					}),
				);

				lineStringMode.onMouseMove(
					MockCursorEvent({
						lng: -9.931640625,
						lat: 5.090944175033399,
					}),
				);

				lineStringMode.onClick(
					MockCursorEvent({
						lng: -9.931640625,
						lat: 5.090944175033399,
					}),
				);

				lineStringMode.onMouseMove(
					MockCursorEvent({
						lng: 19.86328125,
						lat: 2.0210651187669897,
					}),
				);

				lineStringMode.onClick(
					MockCursorEvent({
						lng: 19.86328125,
						lat: 2.0210651187669897,
					}),
				);

				// This point is causing self intersection
				lineStringMode.onMouseMove(
					MockCursorEvent({
						lng: -8.173828125,
						lat: 24.367113562651262,
					}),
				);

				// So we can focus on the onChange after the click
				onChange.mockClear();

				lineStringMode.onClick(
					MockCursorEvent({
						lng: -8.173828125,
						lat: 24.367113562651262,
					}),
				);

				const [lineStringFeature, closingPointFeature] = store.copyAll();

				// Update geometry IS called because
				// we are not validating for self intersections
				expect(onChange).toHaveBeenCalledTimes(2);
				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[lineStringFeature.id],
					"update",
					{ target: "geometry" },
				);
				expect(onChange).toHaveBeenNthCalledWith(
					2,
					[closingPointFeature.id],
					"update",
					{ target: "geometry" },
				);
			});

			it("does not create a line if it has intersections and validate returns false", () => {
				lineStringMode = new TerraDrawLineStringMode({
					validation: (feature, { updateType }) => {
						if (updateType === "finish" || updateType === "commit") {
							return ValidateNotSelfIntersecting(feature);
						}
						return { valid: true };
					},
				});

				const mockConfig = MockModeConfig(lineStringMode.mode);
				onChange = mockConfig.onChange;
				store = mockConfig.store;

				lineStringMode.register(mockConfig);
				lineStringMode.start();

				lineStringMode.onClick(
					MockCursorEvent({
						lng: 6.50390625,
						lat: 32.99023555965106,
					}),
				);

				lineStringMode.onMouseMove(
					MockCursorEvent({
						lng: -9.931640625,
						lat: 5.090944175033399,
					}),
				);

				lineStringMode.onClick(
					MockCursorEvent({
						lng: -9.931640625,
						lat: 5.090944175033399,
					}),
				);

				lineStringMode.onMouseMove(
					MockCursorEvent({
						lng: 19.86328125,
						lat: 2.0210651187669897,
					}),
				);

				lineStringMode.onClick(
					MockCursorEvent({
						lng: 19.86328125,
						lat: 2.0210651187669897,
					}),
				);

				// This point is causing self intersection
				lineStringMode.onMouseMove(
					MockCursorEvent({
						lng: -8.173828125,
						lat: 24.367113562651262,
					}),
				);

				// So we can focus on the onChange after the click
				onChange.mockClear();

				lineStringMode.onClick(
					MockCursorEvent({
						lng: -8.173828125,
						lat: 24.367113562651262,
					}),
				);

				// Update geometry is NOT called because
				// there is a self intersection
				expect(onChange).not.toHaveBeenCalled();
			});

			it("does create a line if no intersections and validate returns true", () => {
				lineStringMode = new TerraDrawLineStringMode({
					validation: (feature, { updateType }) => {
						if (updateType === "finish" || updateType === "commit") {
							return ValidateNotSelfIntersecting(feature);
						}
						return { valid: true };
					},
				});

				const mockConfig = MockModeConfig(lineStringMode.mode);
				onChange = mockConfig.onChange;
				onFinish = mockConfig.onFinish;
				store = mockConfig.store;

				lineStringMode.register(mockConfig);
				lineStringMode.start();

				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

				lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

				let features = store.copyAll();

				// Drawn LineString and Closing point
				expect(features.length).toBe(2);

				const [lineStringFeature, closingPointFeature] = features;

				expect(lineStringFeature.geometry.coordinates).toStrictEqual([
					[0, 0],
					[1, 1],
					[1, 1],
				]);

				expect(closingPointFeature.geometry.coordinates).toStrictEqual([1, 1]);

				lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

				lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

				expect(onChange).not.toHaveBeenCalledWith(
					[expect.any(String)],
					"delete",
					undefined,
				);

				onChange.mockClear();

				lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

				expect(onChange).toHaveBeenCalledWith(
					[expect.any(String)],
					"delete",
					undefined,
				);

				expect(onFinish).toHaveBeenCalledTimes(1);

				features = store.copyAll();
				expect(features.length).toBe(1);

				const [finalLineStringFeature] = features;

				expect(finalLineStringFeature.geometry.coordinates).toStrictEqual([
					[0, 0],
					[1, 1],
					[2, 2],
				]);
			});
		});
	});

	describe("undo and redo", () => {
		let lineStringMode: TerraDrawLineStringMode;
		let store: TerraDrawGeoJSONStore;

		beforeEach(() => {
			lineStringMode = new TerraDrawLineStringMode();
			const mockConfig = MockModeConfig(lineStringMode.mode);

			store = mockConfig.store;
			lineStringMode.register(mockConfig);
			lineStringMode.start();
		});

		it("undoes and redoes committed drawing coordinates", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			let features = store.copyAll();
			const initialLineString = features.find(
				(feature) => feature.geometry.type === "LineString",
			);

			expect(features.length).toBe(2);
			expect(initialLineString?.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 0],
				[1, 1],
				[1, 1],
			]);

			lineStringMode.undo();

			features = store.copyAll();
			const undoneLineString = features.find(
				(feature) => feature.geometry.type === "LineString",
			);

			expect(features.length).toBe(2);
			expect(undoneLineString?.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 0],
				[1, 0],
			]);

			lineStringMode.redo();

			features = store.copyAll();
			const redoneLineString = features.find(
				(feature) => feature.geometry.type === "LineString",
			);

			expect(features.length).toBe(2);
			expect(redoneLineString?.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 0],
				[1, 1],
				[1, 1],
			]);
		});

		it("undoes the first coordinate and allows redo", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 5, lat: 5 }));

			let features = store.copyAll();
			expect(features.length).toBe(1);
			expect(features[0].geometry.coordinates).toStrictEqual([
				[5, 5],
				[5, 5],
			]);

			lineStringMode.undo();

			features = store.copyAll();
			expect(features.length).toBe(0);

			lineStringMode.redo();

			features = store.copyAll();
			expect(features.length).toBe(1);
			expect(features[0].geometry.coordinates).toStrictEqual([
				[5, 5],
				[5, 5],
			]);
		});

		it("removes snapping guidance point when undo changes drawing context", () => {
			lineStringMode = new TerraDrawLineStringMode({
				snapping: {
					toCustom: (_event, context) =>
						context.currentId ? [10, 10] : undefined,
				},
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);
			store = mockConfig.store;
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 5, lat: 5 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 6, lat: 6 }));

			let features = store.copyAll();
			expect(features.length).toBe(2);

			lineStringMode.undo();

			features = store.copyAll();
			expect(features.length).toBe(0);
		});

		it("updates snapping guidance point when redo restores drawing context", () => {
			lineStringMode = new TerraDrawLineStringMode({
				snapping: {
					toCustom: (_event, context) =>
						context.currentId ? [20, 20] : [10, 10],
				},
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);
			store = mockConfig.store;
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 5, lat: 5 }));
			lineStringMode.undo();

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 6, lat: 6 }));

			let features = store.copyAll();
			expect(features.length).toBe(1);
			let snappingPointFeature = features.find(
				(feature) => feature.properties[COMMON_PROPERTIES.SNAPPING_POINT],
			);
			expect(snappingPointFeature?.geometry.coordinates).toStrictEqual([
				10, 10,
			]);

			lineStringMode.redo();

			features = store.copyAll();
			expect(features.length).toBe(2);
			snappingPointFeature = features.find(
				(feature) => feature.properties[COMMON_PROPERTIES.SNAPPING_POINT],
			);
			expect(snappingPointFeature?.geometry.coordinates).toStrictEqual([
				20, 20,
			]);
		});

		it("does not duplicate closing points when undoing from three coordinates to two", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(() => lineStringMode.undo()).not.toThrow();

			const features = store.copyAll();
			const closingPointFeatures = features.filter(
				(feature) => feature.properties[COMMON_PROPERTIES.CLOSING_POINT],
			);

			expect(closingPointFeatures.length).toBe(1);
		});
	});

	describe("onKeyUp", () => {
		let lineStringMode: TerraDrawLineStringMode;
		let onChange: jest.Mock;
		let onFinish: jest.Mock;
		let store: TerraDrawGeoJSONStore;

		beforeEach(() => {
			lineStringMode = new TerraDrawLineStringMode();
			const mockConfig = MockModeConfig(lineStringMode.mode);
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			store = mockConfig.store;
			lineStringMode.register(mockConfig);
			lineStringMode.start();
		});

		describe("cancel", () => {
			it("does nothing when no line is present", () => {
				lineStringMode.onKeyUp(MockKeyboardEvent({ key: "Escape" }));
			});

			it("deletes the line when currently editing", () => {
				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				let features = store.copyAll();
				expect(features.length).toBe(1);

				lineStringMode.onKeyUp(MockKeyboardEvent({ key: "Escape" }));

				features = store.copyAll();
				expect(features.length).toBe(0);
			});
		});

		describe("finish", () => {
			it("finishes the line on finish key press", () => {
				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

				lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

				let features = store.copyAll();

				// Drawn LineString and Closing point
				expect(features.length).toBe(2);
				expect(
					features[0].properties[COMMON_PROPERTIES.CURRENTLY_DRAWING],
				).toBe(true);

				expect(features[0].geometry.coordinates).toStrictEqual([
					[0, 0],
					[1, 1],
					[1, 1],
				]);

				expect(features[1].geometry.coordinates).toStrictEqual([1, 1]);

				lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

				lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

				expect(onChange).not.toHaveBeenCalledWith(
					[expect.any(String)],
					"delete",
					undefined,
				);

				features = store.copyAll();

				const closingPoint = features.find(
					(feature) => feature.properties[COMMON_PROPERTIES.CLOSING_POINT],
				)!;

				const lineString = features.find(
					(feature) => feature.geometry.type === "LineString",
				)!;

				expect(lineString).toBeDefined();
				expect(closingPoint).toBeDefined();

				onChange.mockClear();

				lineStringMode.onKeyUp(MockKeyboardEvent({ key: "Enter" }));

				expect(onChange).toHaveBeenNthCalledWith(1, [lineString.id], "update", {
					target: "geometry",
				});

				expect(onChange).toHaveBeenNthCalledWith(2, [lineString.id], "update", {
					target: "properties",
				});

				expect(onChange).toHaveBeenNthCalledWith(
					3,
					[closingPoint.id],
					"delete",
					undefined,
				);

				features = store.copyAll();
				expect(features.length).toBe(1);
				expect(
					features[0].properties[COMMON_PROPERTIES.CURRENTLY_DRAWING],
				).toBe(undefined);

				expect(features[0].geometry.coordinates).toStrictEqual([
					[0, 0],
					[1, 1],
					[2, 2],
				]);

				expect(onFinish).toHaveBeenCalledTimes(1);
				expect(onFinish).toHaveBeenNthCalledWith(1, expect.any(String), {
					action: "draw",
					mode: "linestring",
				});
			});

			it("does not finish linestring when finish is set to null", () => {
				lineStringMode = new TerraDrawLineStringMode({ keyEvents: null });
				const mockConfig = MockModeConfig(lineStringMode.mode);
				onChange = mockConfig.onChange;
				store = mockConfig.store;

				lineStringMode.register(mockConfig);
				lineStringMode.start();

				lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

				lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

				let features = store.copyAll();

				// Drawn LineString and Closing point
				expect(features.length).toBe(2);

				expect(features[0].geometry.coordinates).toStrictEqual([
					[0, 0],
					[1, 1],
					[1, 1],
				]);

				expect(features[1].geometry.coordinates).toStrictEqual([1, 1]);

				lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

				lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

				expect(onChange).not.toHaveBeenCalledWith(
					[expect.any(String)],
					"delete",
					undefined,
				);

				lineStringMode.onKeyUp(MockKeyboardEvent({ key: "Escape" }));

				features = store.copyAll();
				expect(features.length).toBe(2);

				expect(features[1].geometry.type).toStrictEqual("Point");
				expect(features[1].geometry.coordinates).toStrictEqual([2, 2]);
				expect(features[0].geometry.type).toStrictEqual("LineString");
				expect(features[0].geometry.coordinates).toStrictEqual([
					[0, 0],
					[1, 1],
					[2, 2],
					[2, 2],
				]);
			});
		});
	});

	describe("cleanUp", () => {
		let lineStringMode: TerraDrawLineStringMode;
		let store: TerraDrawGeoJSONStore;

		beforeEach(() => {
			lineStringMode = new TerraDrawLineStringMode();
			const mockConfig = MockModeConfig(lineStringMode.mode);
			store = mockConfig.store;
			lineStringMode.register(mockConfig);
			lineStringMode.start();
		});

		it("does not throw error if feature has not been created ", () => {
			expect(() => {
				lineStringMode.cleanUp();
			}).not.toThrow();
		});

		it("cleans up correctly if drawing has started and there is no closing point", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(store.copyAll().length).toBe(1);

			lineStringMode.cleanUp();

			// Removes the LineString that was being created
			expect(store.copyAll().length).toBe(0);
		});

		it("cleans up correctly if drawing has started and there is a closing point", () => {
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(store.copyAll().length).toBe(2);

			lineStringMode.cleanUp();

			// Removes the LineString that was being created
			expect(store.copyAll().length).toBe(0);
		});
	});

	describe("onDragStart", () => {
		it("does nothing if editable is not enabled", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);
			expect(mockConfig.onChange).not.toHaveBeenCalled();
		});

		it("creates the drag point when editable is true and a coordinate is selected", () => {
			const lineStringMode = new TerraDrawLineStringMode({ editable: true });
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create a linestring to edit
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 3, lat: 3 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 3, lat: 3 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 3, lat: 3 }));

			mockConfig.onFinish.mockClear();

			// Ensure it's there
			let features = mockConfig.store.copyAll();
			expect(features.length).toBe(1);

			// Reset to make it easier to track for onDragStart
			mockConfig.onChange.mockClear();
			mockConfig.setCursor.mockClear();

			lineStringMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);

			expect(mockConfig.onChange).toHaveBeenCalledTimes(1);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[expect.any(String)],
				"create",
				undefined,
			);
			expect(mockConfig.setCursor).toHaveBeenCalledTimes(1);
			expect(mockConfig.setCursor).toHaveBeenNthCalledWith(1, "grabbing");

			// We don't call onFinish in onDragStart but in onDragEnd
			expect(mockConfig.onFinish).toHaveBeenCalledTimes(0);
		});
	});

	describe("onDrag", () => {
		it("does nothing if editable is not enabled", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);

			lineStringMode.onDrag(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);
			expect(mockConfig.onChange).not.toHaveBeenCalled();
		});

		it("moves the drag point correctly", () => {
			const lineStringMode = new TerraDrawLineStringMode({ editable: true });
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create a linestring to edit
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 3, lat: 3 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 3, lat: 3 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 3, lat: 3 }));

			mockConfig.onFinish.mockClear();

			// Ensure it's there
			let features = mockConfig.store.copyAll();
			expect(features.length).toBe(1);

			lineStringMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);

			// Reset to make it easier to track for onDragStart
			mockConfig.onChange.mockClear();
			mockConfig.setCursor.mockClear();

			lineStringMode.onDrag(
				MockCursorEvent({ lng: 1, lat: 1 }),
				() => undefined,
			);

			expect(mockConfig.onChange).toHaveBeenCalledTimes(3);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[expect.any(String)],
				"update",
				{ target: "geometry" },
			);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				2,
				[expect.any(String)],
				"update",
				{ target: "geometry" },
			);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				3,
				[expect.any(String)],
				"update",
				{ target: "properties" },
			);

			const allFeatures = mockConfig.store.copyAll();

			expect(allFeatures.length).toBe(2);

			// Edited linestring
			expect(allFeatures[0].geometry.type).toBe("LineString");
			expect(allFeatures[0].properties.edited).toBe(true);

			// Edit point
			expect(allFeatures[1].geometry.type).toBe("Point");
			expect(allFeatures[1].properties.edited).toBe(true);
			expect(allFeatures[1].geometry.coordinates).toEqual([1, 1]);

			// We don't change the cursor in onDrag
			expect(mockConfig.setCursor).toHaveBeenCalledTimes(0);

			// We don't call onFinish in onDrag but in onDragEnd
			expect(mockConfig.onFinish).toHaveBeenCalledTimes(0);
		});

		it("updates coordinate points correctly when editable is enabled and a coordinate is dragged", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				editable: true,
				showCoordinatePoints: true,
			});
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create a linestring with 3 committed coordinates
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			// Finish
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			// Expect 1 line + 3 coordinate points at this stage
			let coordinatePoints = mockConfig.store.copyAllWhere(
				(properties) =>
					properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
			);
			expect(coordinatePoints.length).toBe(3);

			// Drag the first coordinate from (0,0) -> (5,5)
			lineStringMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);
			lineStringMode.onDrag(
				MockCursorEvent({ lng: 5, lat: 5 }),
				() => undefined,
			);

			// Coordinate points should have been updated in-place
			coordinatePoints = mockConfig.store
				.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				)
				.sort(
					(a, b) =>
						(a.properties.index as number) - (b.properties.index as number),
				);

			expect(coordinatePoints.length).toBe(3);
			expect(coordinatePoints[0].geometry.coordinates).toStrictEqual([5, 5]);
			expect(coordinatePoints[1].geometry.coordinates).toStrictEqual([1, 1]);
			expect(coordinatePoints[2].geometry.coordinates).toStrictEqual([2, 2]);
		});
	});

	describe("onDragEnd", () => {
		it("does nothing if editable is not enabled", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);

			lineStringMode.onDragEnd(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);
			expect(mockConfig.onChange).not.toHaveBeenCalled();
		});

		it("removes the drag point after it's finished", () => {
			const lineStringMode = new TerraDrawLineStringMode({ editable: true });
			const mockConfig = MockModeConfig(lineStringMode.mode);
			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create a linestring to edit
			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 3, lat: 3 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 3, lat: 3 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 3, lat: 3 }));

			mockConfig.onFinish.mockClear();

			// Ensure it's there
			let features = mockConfig.store.copyAll();
			expect(features.length).toBe(1);

			lineStringMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);

			lineStringMode.onDrag(
				MockCursorEvent({ lng: 1, lat: 1 }),
				() => undefined,
			);

			// Reset to make it easier to track for onDragStart
			mockConfig.onChange.mockClear();
			mockConfig.setCursor.mockClear();

			lineStringMode.onDragEnd(
				MockCursorEvent({ lng: 1, lat: 1 }),
				() => undefined,
			);

			expect(mockConfig.onChange).toHaveBeenCalledTimes(2);

			// Remove the edited property from the linestring
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[expect.any(String)],
				"update",
				{ target: "properties" },
			);

			// Remove the edit drag point
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				2,
				[expect.any(String)],
				"delete",
				undefined,
			);

			expect(mockConfig.onFinish).toHaveBeenCalledTimes(1);
		});
	});

	describe("styling", () => {
		it("gets", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			lineStringMode.register(MockModeConfig(lineStringMode.mode));
			expect(lineStringMode.styles).toStrictEqual({});
		});

		it("set fails if non valid styling", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			lineStringMode.register(MockModeConfig(lineStringMode.mode));

			expect(() => {
				(lineStringMode.styles as unknown) = "test";
			}).toThrow();

			expect(lineStringMode.styles).toStrictEqual({});
		});

		it("sets", () => {
			const lineStringMode = new TerraDrawLineStringMode();
			lineStringMode.register(MockModeConfig(lineStringMode.mode));

			lineStringMode.styles = {
				lineStringColor: "#ffffff",
			};

			expect(lineStringMode.styles).toStrictEqual({
				lineStringColor: "#ffffff",
			});
		});
	});

	describe("styleFeature", () => {
		it("returns the correct styles for closing point", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: {
					lineStringColor: "#ffffff",
					lineStringWidth: 4,
					lineStringOpacity: 0.5,
					closingPointColor: "#111111",
					closingPointWidth: 3,
					closingPointOutlineColor: "#222222",
					closingPointOutlineWidth: 2,
				},
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [] },
					properties: { mode: "linestring", closingPoint: true },
				}),
			).toMatchObject({
				pointColor: "#111111",
				pointWidth: 3,
				pointOutlineColor: "#222222",
				pointOutlineWidth: 2,
			});
		});

		it("returns the correct styles for snapping point", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: {
					lineStringColor: "#ffffff",
					lineStringWidth: 4,
					snappingPointColor: "#111111",
					snappingPointWidth: 3,
					snappingPointOutlineColor: "#222222",
					snappingPointOutlineWidth: 2,
				},
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [] },
					properties: { mode: "linestring", snappingPoint: true },
				}),
			).toMatchObject({
				pointColor: "#111111",
				pointWidth: 3,
				pointOutlineColor: "#222222",
				pointOutlineWidth: 2,
			});
		});

		it("returns the correct styles for point using functions", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: {
					lineStringColor: () => "#ffffff",
					lineStringWidth: () => 4,
					closingPointColor: () => "#111111",
					closingPointWidth: () => 3,
					closingPointOutlineColor: () => "#222222",
					closingPointOutlineWidth: () => 2,
				},
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [] },
					properties: { mode: "linestring", closingPoint: true },
				}),
			).toMatchObject({
				pointColor: "#111111",
				pointWidth: 3,
				pointOutlineColor: "#222222",
				pointOutlineWidth: 2,
			});
		});

		it("returns the correct styles for linestring", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: {
					lineStringColor: "#ffffff",
					lineStringWidth: 4,
					lineStringOpacity: 0.5,
					lineStringDash: [5, 3],
					closingPointColor: "#111111",
					closingPointWidth: 3,
					closingPointOutlineColor: "#222222",
					closingPointOutlineWidth: 2,
				},
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "LineString", coordinates: [] },
					properties: { mode: "linestring" },
				}),
			).toMatchObject({
				lineStringColor: "#ffffff",
				lineStringWidth: 4,
				lineStringOpacity: 0.5,
				lineStringDash: [5, 3],
			});
		});

		it("returns the correct styles for linestring using functions", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: {
					lineStringColor: () => "#ffffff",
					lineStringWidth: () => 4,
					lineStringDash: () => [5, 3],
					closingPointColor: () => "#111111",
					closingPointWidth: () => 3,
					closingPointOutlineColor: () => "#222222",
					closingPointOutlineWidth: () => 2,
				},
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "LineString", coordinates: [] },
					properties: { mode: "linestring" },
				}),
			).toMatchObject({
				lineStringColor: "#ffffff",
				lineStringWidth: 4,
				lineStringDash: [5, 3],
			});
		});
	});

	describe("validateFeature", () => {
		it("returns false for invalid linestring feature", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: {
					lineStringColor: "#ffffff",
				},
			});
			lineStringMode.register(MockModeConfig("linestring"));

			expect(
				lineStringMode.validateFeature({
					id: "ed030248-d7ee-45a2-b8e8-37ad2f622509",
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [],
					},
					properties: {
						mode: "linestring",
						createdAt: 1685654949450,
						updatedAt: 1685654950609,
					},
				}),
			).toEqual({
				reason: "Feature has less than 2 coordinates",
				valid: false,
			});
		});

		it("returns true for valid linestring feature", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				styles: {
					lineStringColor: "#ffffff",
				},
			});
			lineStringMode.register(MockModeConfig("linestring"));

			expect(
				lineStringMode.validateFeature({
					id: "ed030248-d7ee-45a2-b8e8-37ad2f622509",
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [
							[-2.329101563, 51.392350875],
							[-0.439453125, 52.52290594],
						],
					},
					properties: {
						mode: "linestring",
						createdAt: 1685654949450,
						updatedAt: 1685654950609,
					},
				}),
			).toEqual({
				valid: true,
			});
		});

		it("returns false for valid linestring feature with validate function that returns false", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				validation: () => {
					return { valid: false };
				},
				styles: {
					lineStringColor: "#ffffff",
				},
			});
			lineStringMode.register(MockModeConfig("linestring"));

			expect(
				lineStringMode.validateFeature({
					id: "ed030248-d7ee-45a2-b8e8-37ad2f622509",
					type: "Feature",
					geometry: {
						type: "LineString",
						coordinates: [
							[-2.329101563, 51.392350875],
							[-0.439453125, 52.52290594],
						],
					},
					properties: {
						mode: "linestring",
						createdAt: 1685654949450,
						updatedAt: 1685654950609,
					},
				}),
			).toEqual({
				valid: false,
			});
		});
	});

	describe("afterFeatureUpdated", () => {
		it("recreates coordinate points when showCoordinatePoints is true", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				showCoordinatePoints: true,
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			const mockLineString =
				MockLineString() as GeoJSONStoreFeatures<LineString>;
			const [featureId] = mockConfig.store.create([
				{
					geometry: mockLineString.geometry,
					properties: mockLineString.properties as JSONObject,
				},
			]);

			lineStringMode.afterFeatureUpdated({
				...mockLineString,
				id: featureId,
			});

			const coordinatePoints = mockConfig.store.copyAllWhere(
				(properties) =>
					properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
			);

			expect(coordinatePoints.length).toBe(
				mockLineString.geometry.coordinates.length,
			);
		});

		it("does nothing if the updated feature is not currently being drawn", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create an initial square to snap to
			const mockLineString = MockLineString();
			const [featureId] = mockConfig.store.create([
				{
					geometry: mockLineString.geometry,
					properties: mockLineString.properties as JSONObject,
				},
			]);

			// Set the onChange count to 0
			mockConfig.onChange.mockClear();

			expect(mockConfig.store.has(featureId)).toBe(true);

			lineStringMode.afterFeatureUpdated({
				...(mockLineString as GeoJSONStoreFeatures),
				id: featureId,
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(0);
		});

		it("ends the current drawing session if the updated feature is the current drawn linestring", () => {
			const lineStringMode = new TerraDrawLineStringMode();

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			const features = mockConfig.store.copyAll();

			// Drawn LineString and Closing point
			expect(features.length).toBe(2);

			const lineString = features[0];
			const closingPoint = features[1];

			expect(lineString.geometry.coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[1, 1],
			]);

			// Set the onChange count to 0
			mockConfig.onChange.mockClear();

			lineStringMode.afterFeatureUpdated({
				...lineString,
				geometry: {
					type: "LineString",
					coordinates: [
						[0, 0],
						[1, 1],
						[2, 2],
					],
				},
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(1);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[closingPoint.id],
				"delete",
				undefined,
			);
		});

		it("updates the snapping point if the user is current editing and the edited linestring is snappable", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				snapping: {
					toCoordinate: true,
				},
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create an initial square to snap to
			const mockLineString =
				MockLineString() as GeoJSONStoreFeatures<LineString>;
			const [_featureId] = mockConfig.store.create([
				{
					geometry: mockLineString.geometry,
					properties: mockLineString.properties as JSONObject,
				},
			]);

			// This creates the snapping point
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

			mockConfig.onChange.mockClear();

			// This is the snapping point
			let features = mockConfig.store.copyAll();
			expect(features.length).toBe(2);

			const snapPoint = features[1];
			expect(snapPoint.geometry.coordinates).toStrictEqual([0, 0]);

			lineStringMode.afterFeatureUpdated(mockLineString);

			expect(mockConfig.onChange).toHaveBeenCalledTimes(1);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[snapPoint!.id],
				"update",
				{ target: "geometry" },
			);

			expect(mockConfig.store.has(snapPoint!.id as FeatureId)).toBe(true);
		});

		it("deletes the snapping point if the user is current editing and the edited linestring is not snappable", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				snapping: {
					toCoordinate: true,
				},
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			// Create an initial square to snap to
			const mockLineString = MockLineString();
			const [featureId] = mockConfig.store.create([
				{
					geometry: mockLineString.geometry,
					properties: mockLineString.properties as JSONObject,
				},
			]);

			// This creates the snapping point
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

			mockConfig.onChange.mockClear();

			// This is the snapping point
			let features = mockConfig.store.copyAll();
			expect(features.length).toBe(2);

			const snapPoint = features[1];
			expect(snapPoint.geometry.coordinates).toStrictEqual([0, 0]);

			// Points will be too far away to snap
			const updatedGeometry = {
				type: "LineString",
				coordinates: [
					[50, 50],
					[51, 51],
				],
			} as LineString;

			mockConfig.store.updateGeometry([
				{
					id: featureId,
					geometry: updatedGeometry,
				},
			]);

			mockConfig.onChange.mockClear();

			lineStringMode.afterFeatureUpdated({
				...(mockLineString as GeoJSONStoreFeatures),
				geometry: updatedGeometry,
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(1);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[snapPoint!.id],
				"delete",
				undefined,
			);

			expect(mockConfig.store.has(snapPoint!.id as FeatureId)).toBe(false);
		});

		it("clears active edit drag state when the edited feature is externally updated", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				editable: true,
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			lineStringMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			lineStringMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));
			lineStringMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			mockConfig.onFinish.mockClear();

			const [lineStringFeature] = mockConfig.store.copyAll();

			lineStringMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				() => undefined,
			);

			const featuresAfterDragStart = mockConfig.store.copyAll();
			expect(featuresAfterDragStart.length).toBe(2);

			const editedPoint = featuresAfterDragStart.find(
				(feature) => feature.properties[COMMON_PROPERTIES.EDITED] === true,
			)!;

			lineStringMode.afterFeatureUpdated({
				...lineStringFeature,
				geometry: {
					type: "LineString",
					coordinates: [
						[0, 0],
						[3, 3],
					],
				},
			});

			expect(mockConfig.store.has(editedPoint.id as FeatureId)).toBe(false);

			mockConfig.onChange.mockClear();
			lineStringMode.onDrag(
				MockCursorEvent({ lng: 5, lat: 5 }),
				() => undefined,
			);

			expect(mockConfig.onChange).toHaveBeenCalledTimes(0);
		});
	});

	describe("afterFeatureAdded", () => {
		it("creates coordinate points when showCoordinatePoints is true", () => {
			const lineStringMode = new TerraDrawLineStringMode({
				showCoordinatePoints: true,
			});

			const mockConfig = MockModeConfig(lineStringMode.mode);

			lineStringMode.register(mockConfig);
			lineStringMode.start();

			const mockLineString =
				MockLineString() as GeoJSONStoreFeatures<LineString>;
			const [featureId] = mockConfig.store.create([
				{
					geometry: mockLineString.geometry,
					properties: mockLineString.properties as JSONObject,
				},
			]);

			mockConfig.onChange.mockClear();

			lineStringMode.afterFeatureAdded({
				...mockLineString,
				id: featureId,
			});

			const coordinatePoints = mockConfig.store.copyAllWhere(
				(properties) =>
					properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
			);

			expect(coordinatePoints.length).toBe(
				mockLineString.geometry.coordinates.length,
			);
		});
	});
});
