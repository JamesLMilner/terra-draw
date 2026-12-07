import { GeoJSONStore, GeoJSONStoreFeatures } from "../../store/store";
import { MockModeConfig } from "../../test/mock-mode-config";
import { MockCursorEvent } from "../../test/mock-cursor-event";
import { TerraDrawAngledRectangleMode } from "./angled-rectangle.mode";
import { Polygon } from "geojson";
import { followsRightHandRule } from "../../geometry/boolean/right-hand-rule";
import { MockKeyboardEvent } from "../../test/mock-keyboard-event";
import { COMMON_PROPERTIES, TerraDrawGeoJSONStore } from "../../common";
import { DefaultPointerEvents } from "../base.mode";

describe("TerraDrawAngledRectangleMode", () => {
	describe("constructor", () => {
		it("constructs with no options", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();
			expect(angledRectangleMode.mode).toBe("angled-rectangle");
		});

		it("constructs with options", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode({
				styles: { fillColor: "#ffffff" },
				pointerDistance: 40,
				keyEvents: {
					cancel: "Backspace",
					finish: "Enter",
				},
				cursors: {
					start: "crosshair",
					close: "pointer",
				},
			});
			expect(angledRectangleMode.styles).toStrictEqual({
				fillColor: "#ffffff",
			});
		});

		it("constructs with null key events", () => {
			new TerraDrawAngledRectangleMode({
				styles: { fillColor: "#ffffff" },
				keyEvents: null,
			});

			new TerraDrawAngledRectangleMode({
				styles: { fillColor: "#ffffff" },
				keyEvents: { cancel: null, finish: null },
			});
		});

		it("constructs with custom mode name", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode({
				modeName: "custom",
			});
			expect(angledRectangleMode.mode).toBe("custom");
		});

		it("constructs with coordinate point options", () => {
			new TerraDrawAngledRectangleMode({
				showCoordinatePoints: true,
				styles: {
					coordinatePointWidth: 6,
					coordinatePointColor: "#ffffff",
					coordinatePointOpacity: 0.8,
					coordinatePointOutlineWidth: 2,
					coordinatePointOutlineColor: "#000000",
					coordinatePointOutlineOpacity: 0.5,
				},
			});
		});
	});

	describe("snapping", () => {
		it("snaps the baseline to a coordinate and edge and uses a filtered point for depth", () => {
			const mode = new TerraDrawAngledRectangleMode({
				snapping: {
					toCoordinate: true,
					toLine: true,
					toFeature: { filter: (feature) => feature.geometry.type === "Point" },
				},
				styles: { snappingPointColor: "#ff0000" },
			});
			const config = MockModeConfig(mode.mode);
			config.store.create([
				{
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[4, 0],
								[4, 4],
								[0, 4],
								[0, 0],
							],
						],
					},
					properties: { mode: mode.mode },
				},
				{
					geometry: { type: "Point", coordinates: [3, 3] },
					properties: { mode: "point" },
				},
			]);
			mode.register(config);
			mode.start();

			const first = MockCursorEvent({ lng: -0.05, lat: 0.1 });
			mode.onMouseMove(first);
			const [, , guide] = config.store.copyAll();
			expect(guide.properties[COMMON_PROPERTIES.SNAPPING_POINT]).toBe(true);
			expect(guide.geometry.coordinates).toEqual([0, 0]);
			expect(mode.styleFeature(guide).pointColor).toBe("#ff0000");
			mode.onClick(first);

			mode.onMouseMove(MockCursorEvent({ lng: 2, lat: 0.1 }));
			const [, , preview] = config.store.copyAll();
			expect((preview.geometry as Polygon).coordinates[0][1]).toEqual([2, 0]);
			mode.onClick(MockCursorEvent({ lng: 2.9, lat: 0.12 }));
			const [, , committed] = config.store.copyAll();
			expect(
				(committed.geometry as Polygon).coordinates[0].slice(0, 2),
			).toEqual([
				[0, 0],
				[2.9, 0],
			]);

			mode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			mode.onClick(MockCursorEvent({ lng: 3.1, lat: 3.1 }));
			const [, , finished] = config.store.copyAll();
			expect(finished.geometry.coordinates).toEqual([
				[
					[0, 0],
					[2.9, 0],
					[2.9, 3],
					[0, 3],
					[0, 0],
				],
			]);
			expect(config.store.copyAll()).toHaveLength(3);
			expect(config.onFinish).toHaveBeenCalledTimes(1);
		});

		it("passes each drawing step to custom snapping and can hide the guide", () => {
			const targets = [
				[1, 1],
				[3, 1],
				[3, 3],
			];
			const mode = new TerraDrawAngledRectangleMode({
				snapping: {
					toCustom: (
						_event,
						{ currentCoordinate, getCurrentGeometrySnapshot },
					) => {
						const geometry = getCurrentGeometrySnapshot();
						expect(geometry?.type ?? null).toBe(
							currentCoordinate === 0 ? null : "Polygon",
						);
						return currentCoordinate === undefined
							? undefined
							: targets[currentCoordinate];
					},
					showSnappingPoint: false,
				},
			});
			const config = MockModeConfig(mode.mode);
			mode.register(config);
			mode.start();

			const cursor = MockCursorEvent({ lng: 0, lat: 0 });
			mode.onMouseMove(cursor);
			expect(config.store.copyAll()).toHaveLength(0);
			mode.onClick(cursor);
			mode.onClick(cursor);
			mode.onClick(cursor);

			const [rectangle] = config.store.copyAll();
			expect(rectangle.geometry.coordinates).toEqual([
				[
					[1, 1],
					[3, 1],
					[3, 3],
					[1, 3],
					[1, 1],
				],
			]);
			expect(config.store.copyAll()).toHaveLength(1);
			expect(config.onFinish).toHaveBeenCalledTimes(1);
		});
	});

	describe("lifecycle", () => {
		it("registers correctly", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();
			expect(angledRectangleMode.state).toBe("unregistered");
			angledRectangleMode.register(MockModeConfig(angledRectangleMode.mode));
			expect(angledRectangleMode.state).toBe("registered");
		});

		it("setting state directly throws error", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			expect(() => {
				angledRectangleMode.state = "started";
			}).toThrow();
		});

		it("stopping before not registering throws error", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			expect(() => {
				angledRectangleMode.stop();
			}).toThrow();
		});

		it("starting before not registering throws error", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			expect(() => {
				angledRectangleMode.start();
			}).toThrow();
		});

		it("starting before not registering throws error", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			expect(() => {
				angledRectangleMode.start();
			}).toThrow();
		});

		it("registering multiple times throws an error", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			expect(() => {
				angledRectangleMode.register(MockModeConfig(angledRectangleMode.mode));
				angledRectangleMode.register(MockModeConfig(angledRectangleMode.mode));
			}).toThrow();
		});

		it("can start correctly", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			angledRectangleMode.register(MockModeConfig(angledRectangleMode.mode));
			angledRectangleMode.start();

			expect(angledRectangleMode.state).toBe("started");
		});

		it("can stop correctly", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			angledRectangleMode.register(MockModeConfig(angledRectangleMode.mode));
			angledRectangleMode.start();
			angledRectangleMode.stop();

			expect(angledRectangleMode.state).toBe("stopped");
		});
	});

	describe("updateOptions", () => {
		it("can change cursors", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();
			angledRectangleMode.updateOptions({
				cursors: {
					start: "pointer",
					close: "pointer",
				},
			});
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();
			expect(mockConfig.setCursor).toHaveBeenCalledWith("pointer");
		});

		it("can change key events", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();
			angledRectangleMode.updateOptions({
				keyEvents: {
					cancel: "C",
					finish: "F",
				},
			});
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();

			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			let features = mockConfig.store.copyAll();
			expect(features.length).toBe(1);

			angledRectangleMode.onKeyUp(MockKeyboardEvent({ key: "C" }));

			features = mockConfig.store.copyAll();
			expect(features.length).toBe(0);
		});

		it("can update styles", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();

			const mockConfig = MockModeConfig(angledRectangleMode.mode);

			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();

			angledRectangleMode.updateOptions({
				styles: {
					fillColor: "#ffffff",
				},
			});
			expect(angledRectangleMode.styles).toStrictEqual({
				fillColor: "#ffffff",
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(1);
		});

		it("can enable and disable coordinate points for existing rectangles", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();

			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));
			angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 0 }));

			angledRectangleMode.updateOptions({ showCoordinatePoints: true });
			expect(
				mockConfig.store.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				),
			).toHaveLength(4);

			angledRectangleMode.updateOptions({ showCoordinatePoints: false });
			expect(
				mockConfig.store.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				),
			).toHaveLength(0);
		});
	});

	describe("onMouseMove", () => {
		let angledRectangleMode: TerraDrawAngledRectangleMode;
		let store: TerraDrawGeoJSONStore;
		let onChange: jest.Mock;

		beforeEach(() => {
			store = new GeoJSONStore();
			angledRectangleMode = new TerraDrawAngledRectangleMode({
				validation: () => {
					return { valid: true };
				},
			});
			const mockConfig = MockModeConfig(angledRectangleMode.mode);

			store = mockConfig.store;
			onChange = mockConfig.onChange;

			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();
		});

		it("does nothing if no clicks have occurred ", () => {
			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(onChange).not.toHaveBeenCalled();
		});

		it("updates the coordinate to the mouse position after first click", () => {
			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			expect(onChange).toHaveBeenCalledTimes(2);

			const features = store.copyAll();
			expect(features.length).toBe(1);

			expect(features[0].geometry.coordinates).toStrictEqual([
				[
					[0, 0],
					[1, 1],
					[1, 1],
					[0, 0],
				],
			]);
		});

		it("updates the coordinate to the mouse position after second click", () => {
			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));

			expect(onChange).toHaveBeenCalledTimes(4);

			const features = store.copyAll();
			expect(features.length).toBe(1);

			expect(features[0].geometry.coordinates).toStrictEqual([
				[
					[0, 0],
					[1, 1],
					[1.500015866, 0.500053945],
					[0.500015866, -0.499984134],
					[0, 0],
				],
			]);
		});

		it("updates the coordinate to the mouse position after second click, respecting coordinate precision", () => {
			angledRectangleMode = new TerraDrawAngledRectangleMode({
				validation: () => ({ valid: true }),
			});
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			onChange = mockConfig.onChange;

			mockConfig.coordinatePrecision = 6;

			store = mockConfig.store;
			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();

			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 0 }));

			expect(onChange).toHaveBeenCalledTimes(4);

			const features = store.copyAll();
			expect(features.length).toBe(1);

			expect(features[0].geometry.coordinates).toStrictEqual([
				[
					[0, 0],
					[1, 1],
					[1.500016, 0.500054],
					[0.500016, -0.499984],
					[0, 0],
				],
			]);
		});

		it("updates coordinate points while drawing", () => {
			angledRectangleMode.updateOptions({ showCoordinatePoints: true });
			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			const coordinates = store
				.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				)
				.map((feature) => feature.geometry.coordinates);

			expect(coordinates).toStrictEqual([
				[0, 0],
				[1, 1],
				[1, 1],
			]);
		});
	});

	describe("cleanUp", () => {
		it("removes coordinate points for the rectangle being drawn", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode({
				showCoordinatePoints: true,
			});
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();
			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			angledRectangleMode.cleanUp();

			expect(mockConfig.store.copyAll()).toHaveLength(0);
		});
	});

	describe("onClick", () => {
		let angledRectangleMode: TerraDrawAngledRectangleMode;
		let store: TerraDrawGeoJSONStore;
		let onFinish: jest.Mock;

		describe("with successful validation", () => {
			beforeEach(() => {
				angledRectangleMode = new TerraDrawAngledRectangleMode({
					validation: () => ({ valid: true }),
				});
				const mockConfig = MockModeConfig(angledRectangleMode.mode);

				store = mockConfig.store;
				onFinish = mockConfig.onFinish;
				angledRectangleMode.register(mockConfig);
				angledRectangleMode.start();
			});

			it("can create a angled rectangle", () => {
				angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

				angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

				angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

				angledRectangleMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

				let features = store.copyAll();
				expect(features.length).toBe(1);

				const angledRectangle = features[0] as GeoJSONStoreFeatures<Polygon>;
				expect(angledRectangle.geometry.type).toBe("Polygon");
				expect(angledRectangle.geometry.coordinates[0]).toHaveLength(5);
				expect(followsRightHandRule(angledRectangle.geometry)).toBe(true);
				expect(
					angledRectangle.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING],
				).toBe(undefined);

				expect(onFinish).toHaveBeenCalledTimes(1);

				// Create a new angled rectangle polygon
				angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				features = store.copyAll();
				expect(features.length).toBe(2);
			});
		});

		describe("with unsuccessful validation", () => {
			beforeEach(() => {
				angledRectangleMode = new TerraDrawAngledRectangleMode({
					validation: () => ({ valid: false, reason: "Test" }),
				});
				const mockConfig = MockModeConfig(angledRectangleMode.mode);

				store = mockConfig.store;
				onFinish = mockConfig.onFinish;
				angledRectangleMode.register(mockConfig);
				angledRectangleMode.start();
			});

			it("fails to create a angled rectangle when validation returns false", () => {
				angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

				angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

				angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

				angledRectangleMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

				let features = store.copyAll();
				expect(features.length).toBe(1);

				// Try again
				angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				features = store.copyAll();
				expect(features.length).toBe(1);

				expect(onFinish).toHaveBeenCalledTimes(0);
			});
		});

		describe("with leftClick pointer event set to false", () => {
			beforeEach(() => {
				angledRectangleMode = new TerraDrawAngledRectangleMode({
					pointerEvents: {
						...DefaultPointerEvents,
						leftClick: false,
					},
				});
				const mockConfig = MockModeConfig(angledRectangleMode.mode);

				store = mockConfig.store;
				angledRectangleMode.register(mockConfig);
				angledRectangleMode.start();
			});

			it("should not allow click", () => {
				angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

				angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

				let features = store.copyAll();
				expect(features.length).toBe(0);
				expect(onFinish).toHaveBeenCalledTimes(0);
			});
		});
	});

	describe("onKeyUp", () => {
		let rectangleMode: TerraDrawAngledRectangleMode;
		let store: TerraDrawGeoJSONStore;
		let onChange: jest.Mock;
		let onFinish: jest.Mock;

		it("does nothing if on finish key press is pressed while not drawing", () => {
			rectangleMode = new TerraDrawAngledRectangleMode();
			const mockConfig = MockModeConfig(rectangleMode.mode);
			store = new GeoJSONStore();
			store = mockConfig.store;
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;

			rectangleMode.register(mockConfig);
			rectangleMode.start();

			let features = store.copyAll();
			expect(features.length).toBe(0);

			rectangleMode.onKeyUp({
				key: "Enter",
				preventDefault: jest.fn(),
				heldKeys: [],
			});

			features = store.copyAll();
			expect(features.length).toBe(0);
		});

		it("cancels drawing angled rectangle on cancel key press", () => {
			rectangleMode = new TerraDrawAngledRectangleMode();
			const mockConfig = MockModeConfig(rectangleMode.mode);
			store = new GeoJSONStore();
			store = mockConfig.store;
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;

			rectangleMode.register(mockConfig);
			rectangleMode.start();

			rectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			let features = store.copyAll();
			expect(features.length).toBe(1);

			rectangleMode.onKeyUp({
				key: "Escape",
				preventDefault: jest.fn(),
				heldKeys: [],
			});

			features = store.copyAll();
			expect(features.length).toBe(0);

			expect(onFinish).toHaveBeenCalledTimes(0);
		});

		it("finishes drawing angled rectangle on finish key press", () => {
			rectangleMode = new TerraDrawAngledRectangleMode();
			const mockConfig = MockModeConfig(rectangleMode.mode);
			store = new GeoJSONStore();
			store = mockConfig.store;
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;

			rectangleMode.register(mockConfig);
			rectangleMode.start();

			rectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			rectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));

			rectangleMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));

			let features = store.copyAll();
			expect(features.length).toBe(1);

			expect(features[0].properties[COMMON_PROPERTIES.CURRENTLY_DRAWING]).toBe(
				true,
			);

			rectangleMode.onKeyUp({
				key: "Enter",
				preventDefault: jest.fn(),
				heldKeys: [],
			});

			features = store.copyAll();
			expect(features.length).toBe(1);

			const angledRectangle = features[0] as GeoJSONStoreFeatures<Polygon>;
			expect(angledRectangle.geometry.type).toBe("Polygon");
			expect(angledRectangle.geometry.coordinates[0]).toHaveLength(5);
			expect(followsRightHandRule(angledRectangle.geometry)).toBe(true);
			expect(
				angledRectangle.properties[COMMON_PROPERTIES.CURRENTLY_DRAWING],
			).toBe(undefined);

			expect(onFinish).toHaveBeenCalledTimes(1);

			rectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			features = store.copyAll();

			// Two as the rectangle has been closed via enter
			expect(features.length).toBe(2);
		});

		it("does not finish on key press when keyEvents null", () => {
			rectangleMode = new TerraDrawAngledRectangleMode({ keyEvents: null });
			const mockConfig = MockModeConfig(rectangleMode.mode);
			store = new GeoJSONStore();
			store = mockConfig.store;
			onChange = mockConfig.onChange;
			onFinish = mockConfig.onFinish;
			rectangleMode.register(mockConfig);
			rectangleMode.start();

			rectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			let features = store.copyAll();
			expect(features.length).toBe(1);

			rectangleMode.onKeyUp({
				key: "Enter",
				preventDefault: jest.fn(),
				heldKeys: [],
			});

			features = store.copyAll();

			// Only one as the click will close the rectangle
			expect(features.length).toBe(1);

			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith(
				[expect.any(String)],
				"create",
				undefined,
			);
			expect(onFinish).toHaveBeenCalledTimes(0);
		});
	});

	describe("validateFeature", () => {
		it("returns true for valid rectangle feature with validation that returns true", () => {
			const rectangleMode = new TerraDrawAngledRectangleMode({
				validation: () => ({ valid: true }),
			});
			rectangleMode.register(MockModeConfig("angled-rectangle"));

			expect(
				rectangleMode.validateFeature({
					id: "5c582a42-c3a7-4bfc-b686-6036f311df3c",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[-0.127976611, 51.514237243],
								[-0.106284245, 51.514237243],
								[-0.106284245, 51.504807832],
								[-0.127976611, 51.504807832],
								[-0.127976611, 51.514237243],
							],
						],
					},
					properties: {
						mode: "angled-rectangle",
						createdAt: 1685655516297,
						updatedAt: 1685655518118,
					},
				}),
			).toEqual({
				valid: true,
			});
		});

		it("returns false for valid rectangle feature but with validation that returns false", () => {
			const rectangleMode = new TerraDrawAngledRectangleMode({
				validation: () => ({ valid: false, reason: "Test" }),
			});
			rectangleMode.register(MockModeConfig("angled-rectangle"));

			expect(
				rectangleMode.validateFeature({
					id: "5c582a42-c3a7-4bfc-b686-6036f311df3c",
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[-0.127976611, 51.514237243],
								[-0.106284245, 51.514237243],
								[-0.106284245, 51.504807832],
								[-0.127976611, 51.504807832],
								[-0.127976611, 51.514237243],
							],
						],
					},
					properties: {
						mode: "angled-rectangle",
						createdAt: 1685655516297,
						updatedAt: 1685655518118,
					},
				}),
			).toEqual({
				reason: "Test",
				valid: false,
			});
		});
	});

	describe("styleFeature", () => {
		it("returns the correct styles for polygon", () => {
			const rectangleMode = new TerraDrawAngledRectangleMode({
				styles: {
					fillColor: "#ffffff",
					outlineColor: "#111111",
					outlineWidth: 2,
					fillOpacity: 0.5,
				},
			});

			expect(
				rectangleMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "angled-rectangle" },
				}),
			).toMatchObject({
				polygonFillColor: "#ffffff",
				polygonOutlineColor: "#111111",
				polygonOutlineWidth: 2,
				polygonFillOpacity: 0.5,
			});
		});

		it("returns the correct styles for polygon using function", () => {
			const rectangleMode = new TerraDrawAngledRectangleMode({
				styles: {
					fillColor: () => "#ffffff",
					outlineColor: () => "#111111",
					outlineWidth: () => 2,
					fillOpacity: () => 0.5,
				},
			});

			rectangleMode.register(MockModeConfig(rectangleMode.mode));

			expect(
				rectangleMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "angled-rectangle" },
				}),
			).toMatchObject({
				polygonFillColor: "#ffffff",
				polygonOutlineColor: "#111111",
				polygonOutlineWidth: 2,
				polygonFillOpacity: 0.5,
			});
		});

		it("returns the correct styles for a coordinate point", () => {
			const rectangleMode = new TerraDrawAngledRectangleMode({
				styles: {
					coordinatePointWidth: 6,
					coordinatePointColor: "#ffffff",
					coordinatePointOpacity: 0.8,
					coordinatePointOutlineWidth: 2,
					coordinatePointOutlineColor: "#111111",
					coordinatePointOutlineOpacity: 0.5,
				},
			});

			expect(
				rectangleMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: {
						mode: "angled-rectangle",
						[COMMON_PROPERTIES.COORDINATE_POINT]: true,
					},
				}),
			).toMatchObject({
				pointWidth: 6,
				pointColor: "#ffffff",
				pointOpacity: 0.8,
				pointOutlineWidth: 2,
				pointOutlineColor: "#111111",
				pointOutlineOpacity: 0.5,
				zIndex: 20,
			});
		});
	});

	describe("afterFeatureUpdated", () => {
		it("adds coordinate points when enabled", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode({
				showCoordinatePoints: true,
			});
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			const [featureId] = mockConfig.store.create([
				{
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[1, 1],
								[1.5, 0.5],
								[0.5, -0.5],
								[0, 0],
							],
						],
					},
					properties: { mode: angledRectangleMode.mode },
				},
			]);

			angledRectangleMode.afterFeatureUpdated(mockConfig.store.copy(featureId));

			expect(
				mockConfig.store.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				),
			).toHaveLength(4);
		});

		it("does nothing when update is not for the currently drawn polygon", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();

			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));
			angledRectangleMode.onClick(MockCursorEvent({ lng: 1, lat: 1 }));
			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 2, lat: 2 }));
			angledRectangleMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

			expect(mockConfig.onFinish).toHaveBeenCalledTimes(1);

			const feature = mockConfig.store.copyAll()[0];

			// Set the onChange count to 0
			mockConfig.onChange.mockClear();
			mockConfig.setDoubleClickToZoom.mockClear();

			angledRectangleMode.afterFeatureUpdated({
				...feature,
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(0);
			expect(mockConfig.setDoubleClickToZoom).toHaveBeenCalledTimes(0);
		});

		it("sets drawing back to started", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode();
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			angledRectangleMode.start();

			angledRectangleMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));
			angledRectangleMode.onMouseMove(MockCursorEvent({ lng: 1, lat: 1 }));

			const features = mockConfig.store.copyAll();
			expect(features.length).toBe(1);
			const feature = features[0];

			// Set the onChange count to 0
			mockConfig.setDoubleClickToZoom.mockClear();

			angledRectangleMode.afterFeatureUpdated({
				...feature,
			});

			expect(mockConfig.setDoubleClickToZoom).toHaveBeenCalledTimes(1);
		});
	});

	describe("afterFeatureAdded", () => {
		it("adds coordinate points when enabled", () => {
			const angledRectangleMode = new TerraDrawAngledRectangleMode({
				showCoordinatePoints: true,
			});
			const mockConfig = MockModeConfig(angledRectangleMode.mode);
			angledRectangleMode.register(mockConfig);
			const [featureId] = mockConfig.store.create([
				{
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[1, 1],
								[1.5, 0.5],
								[0.5, -0.5],
								[0, 0],
							],
						],
					},
					properties: { mode: angledRectangleMode.mode },
				},
			]);

			angledRectangleMode.afterFeatureAdded(mockConfig.store.copy(featureId));

			expect(
				mockConfig.store.copyAllWhere(
					(properties) =>
						properties[COMMON_PROPERTIES.COORDINATE_POINT] as boolean,
				),
			).toHaveLength(4);
		});
	});
});
