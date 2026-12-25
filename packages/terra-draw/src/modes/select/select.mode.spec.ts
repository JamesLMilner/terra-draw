import { LineString, Polygon, Position } from "geojson";
import { MockModeConfig } from "../../test/mock-mode-config";
import { TerraDrawSelectMode } from "./select.mode";
import { MockCursorEvent } from "../../test/mock-cursor-event";
import { MockKeyboardEvent } from "../../test/mock-keyboard-event";
import {
	COMMON_PROPERTIES,
	SELECT_PROPERTIES,
	TerraDrawGeoJSONStore,
	TerraDrawMouseEvent,
} from "../../common";
import { DefaultPointerEvents } from "../base.mode";
import { FeatureId } from "../../store/store";

describe("TerraDrawSelectMode", () => {
	let selectMode: TerraDrawSelectMode;
	let store: TerraDrawGeoJSONStore;
	let onChange: jest.Mock;
	let setCursor: jest.Mock;
	let project: jest.Mock;
	let onSelect: jest.Mock;
	let onDeselect: jest.Mock;
	let onFinish: jest.Mock;

	const setSelectMode = (
		options?: ConstructorParameters<typeof TerraDrawSelectMode>[0],
	) => {
		selectMode = new TerraDrawSelectMode(options);
		const mockConfig = MockModeConfig(selectMode.mode);
		onChange = mockConfig.onChange;
		project = mockConfig.project;
		onSelect = mockConfig.onSelect;
		onDeselect = mockConfig.onDeselect;
		setCursor = mockConfig.setCursor;
		onFinish = mockConfig.onFinish;
		store = mockConfig.store;
		selectMode.register(mockConfig);

		return mockConfig;
	};

	const addPolygonToStore = (coords: Position[]) => {
		return store.create([
			{
				geometry: {
					type: "Polygon",
					coordinates: [coords],
				},
				properties: {
					mode: "polygon",
				},
			},
		])[0];
	};

	const addLineStringToStore = (coords: Position[]) => {
		return store.create([
			{
				geometry: {
					type: "LineString",
					coordinates: coords,
				},
				properties: {
					mode: "linestring",
				},
			},
		])[0];
	};

	const addPointToStore = (coords: Position) => {
		store.create([
			{
				geometry: {
					type: "Point",
					coordinates: coords,
				},
				properties: {
					mode: "point",
				},
			},
		]);
	};

	beforeEach(() => {
		setSelectMode({
			flags: {
				polygon: {
					feature: {},
				},
				linestring: {
					feature: {},
				},
				point: {
					feature: {},
				},
			},
		});
	});

	describe("pointerDistance", () => {
		// MockModeConfig projects one degree to 40 pixels.
		const at = (x: number, y = 0) =>
			MockCursorEvent({ lng: x / 40, lat: y / 40 });
		const feature = {
			coordinates: { draggable: true, midpoints: { draggable: true } },
		};
		const selectLine = (width = 24) => {
			setSelectMode({
				pointerDistance: 10,
				flags: { linestring: { feature } },
			});
			const id = addLineStringToStore([
				[0, 0],
				[width / 40, 0],
			]);
			selectMode.onClick(at(0));
			return id;
		};

		it.each(["point", "linestring"])(
			"selects a %s 7.5px away after increasing the radius",
			(mode) => {
				selectMode.updateOptions({ pointerDistance: 3 });
				if (mode === "point") addPointToStore([0, 0]);
				else
					addLineStringToStore([
						[-1, 0],
						[1, 0],
					]);
				selectMode.onClick(at(0, 7.5));
				expect(onSelect).not.toHaveBeenCalled();
				selectMode.updateOptions({ pointerDistance: 10 });
				selectMode.onClick(at(0, 7.5));
				expect(onSelect).toHaveBeenCalledTimes(1);
			},
		);

		it("keeps a selected polygon when clicking just outside a draggable vertex", () => {
			setSelectMode({ pointerDistance: 10, flags: { polygon: { feature } } });
			addPolygonToStore([
				[0, 0],
				[0, 1],
				[1, 1],
				[1, 0],
				[0, 0],
			]);
			selectMode.onClick(at(20, 20));
			selectMode.onMouseMove(at(-8));
			expect(setCursor).toHaveBeenLastCalledWith("move");
			selectMode.onClick(at(-8));
			expect(onDeselect).not.toHaveBeenCalled();
			selectMode.onClick(at(-10));
			expect(onDeselect).toHaveBeenCalledTimes(1);
		});

		it("prefers the vertex on a tie for hover, click and drag", () => {
			const id = selectLine();
			selectMode.onMouseMove(at(6));
			expect(setCursor).toHaveBeenLastCalledWith("move");
			selectMode.onClick(at(6));
			expect(onFinish).not.toHaveBeenCalled();
			selectMode.onDragStart(at(6), jest.fn());
			selectMode.onDrag(at(6, 10), jest.fn());
			expect(store.getGeometryCopy<LineString>(id).coordinates).toEqual([
				[0.15, 0.25],
				[0.6, 0],
			]);
		});

		it.each([true, false])(
			"drags the closer midpoint in overlapping hit areas (hover %s)",
			(hover) => {
				const id = selectLine();
				if (hover) {
					selectMode.onMouseMove(at(8));
					expect(setCursor).toHaveBeenLastCalledWith("crosshair");
				}
				selectMode.onDragStart(at(8), jest.fn());
				selectMode.onDrag(at(12, 10), jest.fn());
				expect(store.getGeometryCopy<LineString>(id).coordinates).toEqual([
					[0, 0],
					[0.3, 0.25],
					[0.6, 0],
				]);
			},
		);

		it.each([true, false])(
			"drags the inserted vertex after leaving the radius (hover %s)",
			(hover) => {
				const id = selectLine(80);
				const press = at(40, 9);
				if (hover) selectMode.onMouseMove(press);
				selectMode.onDragStart(
					at(40, 14),
					jest.fn(),
					hover ? undefined : press,
				);
				selectMode.onDrag(at(40, 20), jest.fn());
				expect(store.getGeometryCopy<LineString>(id).coordinates).toEqual([
					[0, 0],
					[1, 0.5],
					[2, 0],
				]);
			},
		);

		it("uses the smaller radius for hover, drag and click after registration", () => {
			selectLine(80);
			const event = at(40, 8);
			selectMode.onMouseMove(event);
			expect(setCursor).toHaveBeenLastCalledWith("crosshair");
			selectMode.updateOptions({ pointerDistance: 3 });
			const setDraggable = jest.fn();
			selectMode.onDragStart(event, setDraggable);
			expect(setDraggable).not.toHaveBeenCalled();
			selectMode.onMouseMove(event);
			expect(setCursor).not.toHaveBeenLastCalledWith("crosshair");
			selectMode.onClick(event);
			expect(onFinish).not.toHaveBeenCalled();
			expect(onDeselect).toHaveBeenCalledTimes(1);
		});
	});

	describe("constructor", () => {
		it("constructs", () => {
			const selectMode = new TerraDrawSelectMode();
			expect(selectMode.mode).toBe("select");
		});

		it("constructs with options", () => {
			new TerraDrawSelectMode({
				pointerDistance: 40,
				keyEvents: {
					deselect: "Backspace",
					delete: "d",
					rotate: ["r"],
					scale: ["s"],
				},
			});
		});

		it("constructs with null keyEvents", () => {
			new TerraDrawSelectMode({
				pointerDistance: 40,
				keyEvents: null,
			});

			new TerraDrawSelectMode({
				pointerDistance: 40,
				keyEvents: {
					deselect: null,
					delete: null,
					rotate: null,
					scale: null,
				},
			});
		});

		it("constructs with custom mode name", () => {
			const selectMode = new TerraDrawSelectMode({ modeName: "custom" });
			expect(selectMode.mode).toBe("custom");
		});
	});

	describe("lifecycle", () => {
		it("registers correctly", () => {
			const selectMode = new TerraDrawSelectMode();
			expect(selectMode.state).toBe("unregistered");
			selectMode.register(MockModeConfig(selectMode.mode));
			expect(selectMode.state).toBe("registered");
		});

		it("setting state directly throws error", () => {
			const selectMode = new TerraDrawSelectMode();

			expect(() => {
				selectMode.state = "started";
			}).toThrow();
		});

		it("stopping before not registering throws error", () => {
			const selectMode = new TerraDrawSelectMode();

			expect(() => {
				selectMode.stop();
			}).toThrow();
		});

		it("starting before not registering throws error", () => {
			const selectMode = new TerraDrawSelectMode();

			expect(() => {
				selectMode.start();
			}).toThrow();
		});

		it("starting before not registering throws error", () => {
			const selectMode = new TerraDrawSelectMode();

			expect(() => {
				selectMode.start();
			}).toThrow();
		});

		it("registering multiple times throws an error", () => {
			const selectMode = new TerraDrawSelectMode();

			expect(() => {
				selectMode.register(MockModeConfig(selectMode.mode));
				selectMode.register(MockModeConfig(selectMode.mode));
			}).toThrow();
		});

		it("can start correctly", () => {
			const selectMode = new TerraDrawSelectMode();

			selectMode.register(MockModeConfig(selectMode.mode));
			selectMode.start();

			expect(selectMode.state).toBe("selecting");
		});

		it("can stop correctly", () => {
			const selectMode = new TerraDrawSelectMode();

			selectMode.register(MockModeConfig(selectMode.mode));
			selectMode.start();
			selectMode.stop();

			expect(selectMode.state).toBe("stopped");
		});
	});

	describe("programmatic selection", () => {
		it("does not deselect when deselectFeature is called with a different id", () => {
			setSelectMode({
				flags: {
					polygon: {
						feature: {},
					},
				},
			});

			selectMode.start();

			const selectedFeatureId = addPolygonToStore([
				[0, 0],
				[0, 1],
				[1, 1],
				[1, 0],
				[0, 0],
			]);

			const otherFeatureId = addPolygonToStore([
				[2, 2],
				[2, 3],
				[3, 3],
				[3, 2],
				[2, 2],
			]);

			expect(selectedFeatureId).not.toBe(otherFeatureId);

			selectMode.selectFeature(selectedFeatureId);

			onChange.mockClear();
			onDeselect.mockClear();

			selectMode.deselectFeature(otherFeatureId);

			expect(onDeselect).not.toHaveBeenCalled();
			expect(
				store.getPropertiesCopy(selectedFeatureId)[SELECT_PROPERTIES.SELECTED],
			).toBe(true);
			expect(onChange).not.toHaveBeenCalled();
		});
	});

	describe("onClick", () => {
		describe("left click", () => {
			it("does not select if no features", () => {
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onChange).not.toHaveBeenCalled();
				expect(onDeselect).not.toHaveBeenCalled();
				expect(onSelect).not.toHaveBeenCalled();
			});

			describe("point", () => {
				it("does select if feature is clicked", () => {
					addPointToStore([0, 0]);

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
				});

				it("does not select if feature is not clicked", () => {
					addPointToStore([0, 0]);

					selectMode.onClick(
						MockCursorEvent({
							lng: 50,
							lat: 100,
						}),
					);

					expect(onSelect).toHaveBeenCalledTimes(0);
				});

				it("does not select if selectable flag is false", () => {
					setSelectMode({ flags: { point: {} } });

					addPointToStore([0, 0]);

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(0);
				});

				it("deselects selected when click is not on same or different feature", () => {
					addPointToStore([0, 0]);

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(1);

					selectMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onDeselect).toHaveBeenCalledTimes(1);
				});
			});

			describe("linestring", () => {
				it("does select if feature is clicked", () => {
					addLineStringToStore([
						[0, 0],
						[1, 1],
					]);

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
				});

				it("does not select if feature is not clicked", () => {
					addLineStringToStore([
						[0, 0],
						[1, 1],
					]);

					selectMode.onClick(
						MockCursorEvent({
							lng: 50,
							lat: 100,
						}),
					);

					expect(onSelect).toHaveBeenCalledTimes(0);
				});
			});

			describe("polygon", () => {
				it("does select if feature is clicked", () => {
					// Square Polygon
					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
				});

				it("does deselect if feature is clicked then map area is clicked and allowManualDeselection is true", () => {
					setSelectMode({
						allowManualDeselection: true,
						flags: {
							polygon: { feature: {} },
						},
					});

					// Square Polygon
					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);

					expect(onDeselect).toHaveBeenCalledTimes(0);

					selectMode.onClick(MockCursorEvent({ lng: 59, lat: 59 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onDeselect).toHaveBeenCalledTimes(1);
				});

				it("does not deselect if feature is clicked then map area is clicked but allowManualDeselection is false", () => {
					setSelectMode({
						allowManualDeselection: false,
						flags: {
							polygon: { feature: {} },
						},
					});

					// Square Polygon
					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);

					expect(onDeselect).toHaveBeenCalledTimes(0);

					selectMode.onClick(MockCursorEvent({ lng: 59, lat: 59 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onDeselect).toHaveBeenCalledTimes(0);
				});

				it("does not select if feature is clicked but allowManualSelection is false", () => {
					setSelectMode({
						allowManualSelection: false,
						flags: {
							polygon: { feature: {} },
						},
					});

					// Square Polygon
					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(0);
				});

				it("does select via selectFeature API even when allowManualSelection is false", () => {
					setSelectMode({
						allowManualSelection: false,
						flags: {
							polygon: { feature: {} },
						},
					});

					const id = addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					selectMode.selectFeature(id);

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onSelect).toHaveBeenCalledWith(id);
				});

				it("does not switch selection to another feature on click when allowManualSelection is false", () => {
					setSelectMode({
						allowManualSelection: false,
						flags: {
							polygon: { feature: {} },
						},
					});

					const id = addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					addPolygonToStore([
						[2, 2],
						[2, 3],
						[3, 3],
						[3, 2],
						[2, 2],
					]);

					// Select first polygon via API
					selectMode.selectFeature(id);
					expect(onSelect).toHaveBeenCalledTimes(1);

					// Click second polygon - should not change selection
					selectMode.onClick(MockCursorEvent({ lng: 2.5, lat: 2.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onDeselect).toHaveBeenCalledTimes(0);
				});

				it("does not select if feature is not clicked", () => {
					// Square Polygon
					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					selectMode.onClick(MockCursorEvent({ lng: 2, lat: 2 }));

					expect(onSelect).toHaveBeenCalledTimes(0);
				});

				it("creates selection points when feature selection flag enabled", () => {
					setSelectMode({
						flags: {
							polygon: {
								feature: {
									coordinates: {
										draggable: false,
									},
								},
							},
						},
					});

					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					expect(onChange).toHaveBeenNthCalledWith(
						1,
						[expect.any(String)],
						"create",
						undefined,
					);

					// Store the ids of the created feature
					const idOne = onChange.mock.calls[0][0] as string[];

					// Select polygon
					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

					// Polygon selected set to true
					expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
						target: "properties",
					});

					// Create selection points
					expect(onChange).toHaveBeenNthCalledWith(
						3,
						[
							expect.any(String),
							expect.any(String),
							expect.any(String),
							expect.any(String),
							// We only create 4, not one for the closing coord
							// as it is identical to to the first
						],
						"create",
						undefined,
					);
				});

				it("creates midpoints when flag enabled and feature selected", () => {
					setSelectMode({
						flags: {
							polygon: {
								feature: {
									draggable: false,
									coordinates: { draggable: false, midpoints: true },
								},
							},
						},
					});

					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					expect(onChange).toHaveBeenNthCalledWith(
						1,
						[expect.any(String)],
						"create",
						undefined,
					);

					// Store the ids of the created feature
					const idOne = onChange.mock.calls[0][0] as string[];

					// Select polygon
					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

					// Polygon selected set to true
					expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
						target: "properties",
					});

					// Create selection points
					expect(onChange).toHaveBeenNthCalledWith(
						3,
						[
							expect.any(String),
							expect.any(String),
							expect.any(String),
							expect.any(String),
							// We only create 4, not one for the closing coord
							// as it is identical to to the first
						],
						"create",
						undefined,
					);

					// Create mid points
					expect(onChange).toHaveBeenNthCalledWith(
						4,
						[
							expect.any(String),
							expect.any(String),
							expect.any(String),
							expect.any(String),
						],
						"create",
						undefined,
					);
				});

				it("inserts a midpoint coordinate when flag enabled and midpoint clicked", () => {
					setSelectMode({
						flags: {
							polygon: {
								feature: {
									draggable: false,
									coordinates: { draggable: false, midpoints: true },
								},
							},
						},
					});

					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					expect(onChange).toHaveBeenNthCalledWith(
						1,
						[expect.any(String)],
						"create",
						undefined,
					);

					// Store the ids of the created feature
					const idOne = onChange.mock.calls[0][0] as string[];

					// Select polygon
					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

					// Polygon selected set to true
					expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
						target: "properties",
					});

					// Create midpoint by clicking on it
					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0.5 }));

					expect(onFinish).toHaveBeenCalledTimes(1);
					expect(onFinish).toHaveBeenNthCalledWith(1, idOne[0], {
						action: "insertMidpoint",
						mode: "select",
					});
				});

				it("sets insert cursor near midpoint on mouse move, then inserts on click on exact midpoint", () => {
					setSelectMode({
						pointerDistance: 10,
						flags: {
							polygon: {
								feature: {
									draggable: false,
									coordinates: { draggable: false, midpoints: true },
								},
							},
						},
					});

					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					const polygonId = (onChange.mock.calls[0][0] as string[])[0];
					const before =
						store.getGeometryCopy<Polygon>(polygonId).coordinates[0];

					// Select polygon first so midpoints exist
					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					const midpoints = store
						.copyAll()
						.filter(
							(f) =>
								f.geometry.type === "Point" &&
								f.properties?.[SELECT_PROPERTIES.MID_POINT],
						);
					expect(midpoints.length).toBeGreaterThan(0);

					// Take the first midpoint coordinate for testing
					const midPointFeature = midpoints[0];
					if (midPointFeature.geometry.type !== "Point") {
						throw new Error(
							"Expected midpoint guidance point geometry to be Point",
						);
					}
					const midPointCoordinate: Position =
						midPointFeature.geometry.coordinates;

					setCursor.mockClear();

					// Move near an actual midpoint
					selectMode.onMouseMove(
						MockCursorEvent({
							lng: midPointCoordinate[0],
							lat: midPointCoordinate[1],
						}),
					);

					expect(setCursor).toHaveBeenCalledTimes(1);
					expect(setCursor).toHaveBeenCalledWith("crosshair");

					// Click the same place to insert the midpoint coordinate
					selectMode.onClick(
						MockCursorEvent({
							lng: midPointCoordinate[0],
							lat: midPointCoordinate[1],
						}),
					);

					const after =
						store.getGeometryCopy<Polygon>(polygonId).coordinates[0];
					expect(after.length).toBe(before.length + 1);
					expect(
						after.some(
							(c: Position) =>
								c[0] === midPointCoordinate[0] &&
								c[1] === midPointCoordinate[1],
						),
					).toBe(true);
				});

				it("sets insert cursor near midpoint on mouse move, then inserts on click near midpoint", () => {
					setSelectMode({
						pointerDistance: 10,
						flags: {
							polygon: {
								feature: {
									draggable: false,
									coordinates: { draggable: false, midpoints: true },
								},
							},
						},
					});

					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					const polygonId = (onChange.mock.calls[0][0] as string[])[0];
					const before =
						store.getGeometryCopy<Polygon>(polygonId).coordinates[0];

					// Select polygon first so midpoints exist
					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					const midpoints = store
						.copyAll()
						.filter(
							(f) =>
								f.geometry.type === "Point" &&
								f.properties?.[SELECT_PROPERTIES.MID_POINT],
						);
					expect(midpoints.length).toBeGreaterThan(0);

					// Take the first midpoint coordinate for testing
					const midPointFeature = midpoints[0];
					if (midPointFeature.geometry.type !== "Point") {
						throw new Error(
							"Expected midpoint guidance point geometry to be Point",
						);
					}
					const midPointCoordinate: Position =
						midPointFeature.geometry.coordinates;

					setCursor.mockClear();

					const event = MockCursorEvent({
						lng: midPointCoordinate[0] + 9.9 / 40,
						lat: midPointCoordinate[1],
					});

					// Move near an actual midpoint
					selectMode.onMouseMove(event);

					expect(setCursor).toHaveBeenCalledTimes(1);
					expect(setCursor).toHaveBeenCalledWith("crosshair");

					// Click the same place to insert the midpoint coordinate
					selectMode.onClick(event);

					const after =
						store.getGeometryCopy<Polygon>(polygonId).coordinates[0];
					expect(after.length).toBe(before.length + 1);
					expect(
						after.some(
							(c: Position) =>
								c[0] === midPointCoordinate[0] &&
								c[1] === midPointCoordinate[1],
						),
					).toBe(true);
				});

				describe("switch selected", () => {
					it("without selection points flag", () => {
						setSelectMode({
							flags: {
								polygon: { feature: { draggable: false } },
							},
						});

						addPolygonToStore([
							[0, 0],
							[0, 1],
							[1, 1],
							[1, 0],
							[0, 0],
						]);

						expect(onChange).toHaveBeenNthCalledWith(
							1,
							[expect.any(String)],
							"create",
							undefined,
						);

						addPolygonToStore([
							[2, 2],
							[2, 3],
							[3, 3],
							[3, 2],
							[2, 2],
						]);

						expect(onChange).toHaveBeenNthCalledWith(
							2,
							[expect.any(String)],
							"create",
							undefined,
						);

						// Store the ids of the created features
						const idOne = onChange.mock.calls[0][0] as string[];
						const idTwo = onChange.mock.calls[1][0] as string[];

						// Select polygon
						selectMode.onClick(
							MockCursorEvent({
								lng: 0.5,
								lat: 0.5,
							}),
						);

						expect(onSelect).toHaveBeenCalledTimes(1);
						expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

						// First polygon selected set to true
						expect(onChange).toHaveBeenNthCalledWith(3, idOne, "update", {
							target: "properties",
						});

						// Deselect first polygon, select second
						selectMode.onClick(
							MockCursorEvent({
								lng: 2.5,
								lat: 2.5,
							}),
						);

						// Second polygon selected
						expect(onSelect).toHaveBeenCalledTimes(2);
						expect(onSelect).toHaveBeenNthCalledWith(2, idTwo[0]);

						// Deselect first polygon
						expect(onDeselect).toHaveBeenCalledTimes(1);
						expect(onDeselect).toHaveBeenNthCalledWith(1, idOne[0]);

						// First polygon selected set to false
						expect(onChange).toHaveBeenNthCalledWith(4, idOne, "update", {
							target: "properties",
						});

						// Second polygon selected set to true
						expect(onChange).toHaveBeenNthCalledWith(5, idTwo, "update", {
							target: "properties",
						});
					});

					it("with selection points flag", () => {
						setSelectMode({
							flags: {
								polygon: {
									feature: {
										draggable: false,
										coordinates: { draggable: false },
									},
								},
							},
						});

						addPolygonToStore([
							[0, 0],
							[0, 1],
							[1, 1],
							[1, 0],
							[0, 0],
						]);

						expect(onChange).toHaveBeenNthCalledWith(
							1,
							[expect.any(String)],
							"create",
							undefined,
						);

						addPolygonToStore([
							[2, 2],
							[2, 3],
							[3, 3],
							[3, 2],
							[2, 2],
						]);

						expect(onChange).toHaveBeenNthCalledWith(
							2,
							[expect.any(String)],
							"create",
							undefined,
						);

						// Store the ids of the created features
						const idOne = onChange.mock.calls[0][0] as string[];
						const idTwo = onChange.mock.calls[1][0] as string[];

						// Select polygon
						selectMode.onClick(
							MockCursorEvent({
								lng: 0.5,
								lat: 0.5,
							}),
						);

						expect(onSelect).toHaveBeenCalledTimes(1);
						expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

						// First polygon selected set to true
						expect(onChange).toHaveBeenNthCalledWith(3, idOne, "update", {
							target: "properties",
						});

						// Create selection points
						expect(onChange).toHaveBeenNthCalledWith(
							4,
							[
								expect.any(String),
								expect.any(String),
								expect.any(String),
								expect.any(String),
								// We only create 4, not one for the closing coord
								// as it is identical to to the first
							],
							"create",
							undefined,
						);

						// Deselect first polygon, select second
						selectMode.onClick(
							MockCursorEvent({
								lng: 2.5,
								lat: 2.5,
							}),
						);

						// Second polygon selected
						expect(onSelect).toHaveBeenCalledTimes(2);
						expect(onSelect).toHaveBeenNthCalledWith(2, idTwo[0]);

						// Deselect first polygon selected set to false
						expect(onDeselect).toHaveBeenCalledTimes(1);
						expect(onDeselect).toHaveBeenNthCalledWith(1, idOne[0]);

						expect(onChange).toHaveBeenNthCalledWith(5, idOne, "update", {
							target: "properties",
						});

						// Delete first polygon selection points
						expect(onChange).toHaveBeenNthCalledWith(
							6,
							[
								expect.any(String),
								expect.any(String),
								expect.any(String),
								expect.any(String),
								// Again only 4 points as we skip closing coord
							],
							"delete",
							undefined,
						);

						// Second polygon selected set to true
						expect(onChange).toHaveBeenNthCalledWith(7, idTwo, "update", {
							target: "properties",
						});
					});

					it("with mid points flag", () => {
						setSelectMode({
							flags: {
								polygon: {
									feature: {
										draggable: false,
										coordinates: { draggable: false, midpoints: true },
									},
								},
							},
						});

						addPolygonToStore([
							[0, 0],
							[0, 1],
							[1, 1],
							[1, 0],
							[0, 0],
						]);

						expect(onChange).toHaveBeenNthCalledWith(
							1,
							[expect.any(String)],
							"create",
							undefined,
						);

						addPolygonToStore([
							[2, 2],
							[2, 3],
							[3, 3],
							[3, 2],
							[2, 2],
						]);

						expect(onChange).toHaveBeenNthCalledWith(
							2,
							[expect.any(String)],
							"create",
							undefined,
						);

						// Store the ids of the created features
						const idOne = onChange.mock.calls[0][0] as string[];
						const idTwo = onChange.mock.calls[1][0] as string[];

						// Select polygon
						selectMode.onClick(
							MockCursorEvent({
								lng: 0.5,
								lat: 0.5,
							}),
						);

						expect(onSelect).toHaveBeenCalledTimes(1);
						expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

						// First polygon selected set to true
						expect(onChange).toHaveBeenNthCalledWith(3, idOne, "update", {
							target: "properties",
						});

						// Create selection points
						expect(onChange).toHaveBeenNthCalledWith(
							4,
							[
								expect.any(String),
								expect.any(String),
								expect.any(String),
								expect.any(String),
								// We only create 4, not one for the closing coord
								// as it is identical to to the first
							],
							"create",
							undefined,
						);

						// Create mid points
						expect(onChange).toHaveBeenNthCalledWith(
							5,
							[
								expect.any(String),
								expect.any(String),
								expect.any(String),
								expect.any(String),
							],
							"create",
							undefined,
						);

						// Deselect first polygon, select second
						selectMode.onClick(
							MockCursorEvent({
								lng: 2.5,
								lat: 2.5,
							}),
						);

						// Second polygon selected
						expect(onSelect).toHaveBeenCalledTimes(2);
						expect(onSelect).toHaveBeenNthCalledWith(2, idTwo[0]);

						// Deselect first polygon selected set to false
						expect(onDeselect).toHaveBeenCalledTimes(1);
						expect(onDeselect).toHaveBeenNthCalledWith(1, idOne[0]);

						expect(onChange).toHaveBeenNthCalledWith(6, idOne, "update", {
							target: "properties",
						});

						// Delete first polygon selection points
						expect(onChange).toHaveBeenNthCalledWith(
							7,
							[
								expect.any(String),
								expect.any(String),
								expect.any(String),
								expect.any(String),
								// Again only 4 points as we skip closing coord
							],
							"delete",
							undefined,
						);

						// Delete first polygon mid points
						expect(onChange).toHaveBeenNthCalledWith(
							8,
							[
								expect.any(String),
								expect.any(String),
								expect.any(String),
								expect.any(String),
							],
							"delete",
							undefined,
						);

						// Second polygon selected set to true
						expect(onChange).toHaveBeenNthCalledWith(9, idTwo, "update", {
							target: "properties",
						});
					});
				});
			});
		});

		describe("right click", () => {
			let event: Partial<TerraDrawMouseEvent> = {
				button: "right",
				isContextMenu: false,
			};

			it("does not select if no features", () => {
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onChange).not.toHaveBeenCalled();
				expect(onDeselect).not.toHaveBeenCalled();
				expect(onSelect).not.toHaveBeenCalled();
			});

			it("returns if different feature than selected is clicked on", () => {
				setSelectMode({
					flags: {
						polygon: { feature: { draggable: false, coordinates: {} } },
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				addPolygonToStore([
					[80, 80],
					[80, 81],
					[81, 81],
					[81, 80],
					[81, 81],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					2,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(3, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "getGeometryCopy");
				jest.spyOn(store, "getPropertiesCopy");

				selectMode.onClick(
					MockCursorEvent({
						lng: 80.5,
						lat: 80.5,
						...event,
					}),
				);

				expect(store.getGeometryCopy).toHaveBeenCalledTimes(4);
				expect(onDeselect).toHaveBeenCalledTimes(0);
				expect(store.getPropertiesCopy).toHaveBeenCalledTimes(0);
			});

			it("does not delete coordinate if coordinate is clicked on but deletable is set to false", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: { draggable: false, coordinates: { deletable: false } },
						},
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "getGeometryCopy");
				jest.spyOn(store, "updateGeometry");
				jest.spyOn(store, "delete");

				// Deselect first polygon, select second
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0, ...event }));

				expect(store.delete).toHaveBeenCalledTimes(0);
				expect(store.updateGeometry).toHaveBeenCalledTimes(0);

				// Only called for checking distance to selection points,
				// should hit early return otherwise
				expect(store.getGeometryCopy).toHaveBeenCalledTimes(4);

				expect(onFinish).not.toHaveBeenCalled();
			});

			it("returns early if creates a invalid polygon by deleting coordinate", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: { draggable: false, coordinates: { deletable: true } },
						},
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(
					MockCursorEvent({
						lng: 0.322723,
						lat: 0.672897,
					}),
				);

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "delete");
				jest.spyOn(store, "updateGeometry");

				// Deselect first polygon, select second
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0, ...event }));

				expect(store.delete).toHaveBeenCalledTimes(0);
				expect(store.updateGeometry).toHaveBeenCalledTimes(0);
			});

			it("deletes a coordinate in deletable set to true and a coordinate is clicked on", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: { draggable: false, coordinates: { deletable: true } },
						},
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "delete");
				jest.spyOn(store, "updateGeometry");

				// Deselect first polygon, select second
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0, ...event }));

				expect(store.delete).toHaveBeenCalledTimes(1);
				expect(store.updateGeometry).toHaveBeenCalledTimes(1);
				expect(onFinish).toHaveBeenCalledTimes(1);
				expect(onFinish).toHaveBeenCalledWith(expect.any(String), {
					action: "deleteCoordinate",
					mode: "select",
				});
			});
		});

		describe("context menu", () => {
			let event: Partial<TerraDrawMouseEvent> = {
				button: "left",
				isContextMenu: true,
			};

			it("does not select if no features", () => {
				selectMode.updateOptions({
					pointerEvents: {
						...DefaultPointerEvents,
						rightClick: false,
						contextMenu: true,
					},
				});

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onChange).not.toHaveBeenCalled();
				expect(onDeselect).not.toHaveBeenCalled();
				expect(onSelect).not.toHaveBeenCalled();
			});

			it("returns if different feature than selected is clicked on", () => {
				setSelectMode({
					pointerEvents: {
						...DefaultPointerEvents,
						rightClick: false,
						contextMenu: true,
					},
					flags: {
						polygon: { feature: { draggable: false, coordinates: {} } },
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				addPolygonToStore([
					[80, 80],
					[80, 81],
					[81, 81],
					[81, 80],
					[81, 81],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					2,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(3, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "getGeometryCopy");
				jest.spyOn(store, "getPropertiesCopy");

				selectMode.onClick(
					MockCursorEvent({
						lng: 80.5,
						lat: 80.5,
						...event,
					}),
				);

				expect(store.getGeometryCopy).toHaveBeenCalledTimes(4);
				expect(onDeselect).toHaveBeenCalledTimes(0);
				expect(store.getPropertiesCopy).toHaveBeenCalledTimes(0);
			});

			it("does not delete coordinate if coordinate is clicked on but deletable is set to false", () => {
				setSelectMode({
					pointerEvents: {
						...DefaultPointerEvents,
						rightClick: false,
						contextMenu: true,
					},
					flags: {
						polygon: {
							feature: { draggable: false, coordinates: { deletable: false } },
						},
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "getGeometryCopy");
				jest.spyOn(store, "updateGeometry");
				jest.spyOn(store, "delete");

				// Deselect first polygon, select second
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0, ...event }));

				expect(store.delete).toHaveBeenCalledTimes(0);
				expect(store.updateGeometry).toHaveBeenCalledTimes(0);

				// Only called for checking distance to selection points,
				// should hit early return otherwise
				expect(store.getGeometryCopy).toHaveBeenCalledTimes(4);
			});

			it("returns early if creates a invalid polygon by deleting coordinate", () => {
				setSelectMode({
					pointerEvents: {
						rightClick: false,
						contextMenu: true,
						leftClick: true,
						onDragStart: true,
						onDrag: true,
						onDragEnd: true,
					},
					flags: {
						polygon: {
							feature: { draggable: false, coordinates: { deletable: true } },
						},
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(
					MockCursorEvent({
						lng: 0.322723,
						lat: 0.672897,
					}),
				);

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "delete");
				jest.spyOn(store, "updateGeometry");

				// Deselect first polygon, select second
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0, ...event }));

				expect(store.delete).toHaveBeenCalledTimes(0);
				expect(store.updateGeometry).toHaveBeenCalledTimes(0);
			});

			it("deletes a coordinate in deletable set to true and a coordinate is clicked on", () => {
				setSelectMode({
					pointerEvents: {
						...DefaultPointerEvents,
						rightClick: false,
						contextMenu: true,
					},
					flags: {
						polygon: {
							feature: { draggable: false, coordinates: { deletable: true } },
						},
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created features
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// First polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
					target: "properties",
				});

				jest.spyOn(store, "delete");
				jest.spyOn(store, "updateGeometry");

				// Deselect first polygon, select second
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0, ...event }));

				expect(store.delete).toHaveBeenCalledTimes(1);
				expect(store.updateGeometry).toHaveBeenCalledTimes(1);
			});
		});
	});

	describe("onKeyUp", () => {
		describe("Delete", () => {
			it("does nothing with no features selected", () => {
				selectMode.onKeyUp(
					MockKeyboardEvent({ key: "Delete", heldKeys: ["Delete"] }),
				);

				expect(onChange).not.toHaveBeenCalled();
				expect(onDeselect).not.toHaveBeenCalled();
			});

			it("deletes when feature is selected", () => {
				addPointToStore([0, 0]);

				// Select created feature
				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onChange).toHaveBeenCalledTimes(2);
				expect(onChange).toHaveBeenNthCalledWith(
					2,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				expect(onSelect).toHaveBeenCalledTimes(1);

				selectMode.onKeyUp(MockKeyboardEvent({ key: "Delete" }));

				expect(onDeselect).toHaveBeenCalledTimes(1);

				expect(onChange).toHaveBeenCalledTimes(3);
				expect(onChange).toHaveBeenNthCalledWith(
					3,
					[expect.any(String)],
					"delete",
					undefined,
				);
			});
		});

		describe("Escape", () => {
			it("does nothing with no features selected", () => {
				selectMode.onKeyUp(MockKeyboardEvent({ key: "Escape" }));

				expect(onChange).not.toHaveBeenCalled();
				expect(onDeselect).not.toHaveBeenCalled();
			});

			it("does nothing with no features selected", () => {
				addPointToStore([0, 0]);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);

				selectMode.onKeyUp(MockKeyboardEvent({ key: "Escape" }));

				expect(onChange).toHaveBeenCalledTimes(3);
				expect(onDeselect).toHaveBeenCalledTimes(1);
			});
		});
	});

	describe("onDragStart", () => {
		it("nothing selected, nothing changes", () => {
			selectMode.onDragStart(MockCursorEvent({ lng: 0, lat: 0 }), jest.fn());

			expect(onChange).toHaveBeenCalledTimes(0);
			expect(onDeselect).toHaveBeenCalledTimes(0);
			expect(onSelect).toHaveBeenCalledTimes(0);
			expect(project).toHaveBeenCalledTimes(0);
		});

		it("does not trigger starting of drag events if mode not draggable", () => {
			addPointToStore([0, 0]);

			selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			// Pointer set to move when the cursor is
			expect(setCursor).toHaveBeenCalledTimes(1);
			expect(setCursor).toHaveBeenCalledWith("move");

			expect(onSelect).toHaveBeenCalledTimes(1);

			const setMapDraggability = jest.fn();
			selectMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				setMapDraggability,
			);

			expect(setMapDraggability).not.toHaveBeenCalled();
		});

		it("does trigger onDragStart events if mode is draggable", () => {
			selectMode = new TerraDrawSelectMode({
				flags: { point: { feature: { draggable: true } } },
			});

			const mockConfig = MockModeConfig(selectMode.mode);
			onChange = mockConfig.onChange;
			project = mockConfig.project;
			onSelect = mockConfig.onSelect;
			onDeselect = mockConfig.onDeselect;
			setCursor = mockConfig.setCursor;
			store = mockConfig.store;
			selectMode.register(mockConfig);

			addPointToStore([0, 0]);

			selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(onSelect).toHaveBeenCalledTimes(1);

			const setMapDraggability = jest.fn();
			selectMode.onDragStart(
				MockCursorEvent({ lng: 0, lat: 0 }),
				setMapDraggability,
			);
			expect(setCursor).toHaveBeenCalled();
			expect(setMapDraggability).toHaveBeenCalled();
		});
	});

	describe("onDrag", () => {
		it("nothing selected, nothing changes", () => {
			const setMapDraggability = jest.fn();
			selectMode.onDrag(
				MockCursorEvent({ lng: 0, lat: 0 }),
				setMapDraggability,
			);

			expect(onChange).toHaveBeenCalledTimes(0);
			expect(onDeselect).toHaveBeenCalledTimes(0);
			expect(onSelect).toHaveBeenCalledTimes(0);
			expect(project).toHaveBeenCalledTimes(0);
		});

		it("does not trigger drag events if mode not draggable", () => {
			addPointToStore([0, 0]);

			selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(onSelect).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledTimes(2);

			const setMapDraggability = jest.fn();
			selectMode.onDrag(
				MockCursorEvent({ lng: 0, lat: 0 }),
				setMapDraggability,
			);

			expect(onChange).toHaveBeenCalledTimes(2);
		});

		describe("drag feature", () => {
			describe("point", () => {
				it("does not trigger dragging updates if dragging flags disabled", () => {
					addPointToStore([0, 0]);

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onChange).toHaveBeenCalledTimes(2);

					const setMapDraggability = jest.fn();
					selectMode.onDrag(
						MockCursorEvent({ lng: 1, lat: 1 }),
						setMapDraggability,
					);

					expect(onChange).toHaveBeenCalledTimes(2);
				});

				it("coordinate draggable flag has no effect for points", () => {
					setSelectMode({
						flags: {
							point: { feature: { coordinates: { draggable: true } } },
						},
					});

					store.create([
						{
							geometry: { type: "Point", coordinates: [0, 0] },
							properties: { mode: "point" },
						},
					]);

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onChange).toHaveBeenCalledTimes(2);

					const setMapDraggability = jest.fn();
					selectMode.onDrag(
						MockCursorEvent({ lng: 1, lat: 1 }),
						setMapDraggability,
					);

					expect(onChange).toHaveBeenCalledTimes(2);
				});

				it("does trigger drag events if mode is draggable for point", () => {
					setSelectMode({
						flags: {
							point: { feature: { draggable: true } },
						},
					});

					addPointToStore([0, 0]);

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onChange).toHaveBeenCalledTimes(2);

					selectMode.onDragStart(
						MockCursorEvent({ lng: 0, lat: 0 }),
						jest.fn(),
					);

					const setMapDraggability = jest.fn();
					selectMode.onDrag(
						MockCursorEvent({ lng: 1, lat: 1 }),
						setMapDraggability,
					);

					expect(onChange).toHaveBeenCalledTimes(3);
				});
			});

			describe("linestring", () => {
				it("does trigger drag events if feature draggable flag set", () => {
					setSelectMode({
						flags: { linestring: { feature: { draggable: true } } },
					});

					const id = addLineStringToStore([
						[0, 0],
						[1, 1],
					]);

					expect(onChange).toHaveBeenCalledTimes(1);
					const idOne = onChange.mock.calls[0][0] as string[];

					selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onSelect).toHaveBeenNthCalledWith(1, id);
					expect(onChange).toHaveBeenCalledTimes(2);

					selectMode.onDragStart(
						MockCursorEvent({ lng: 1, lat: 1 }),
						jest.fn(),
					);

					const setMapDraggability = jest.fn();
					selectMode.onDrag(
						MockCursorEvent({ lng: 1, lat: 1 }),
						setMapDraggability,
					);

					expect(onChange).toHaveBeenCalledTimes(3);
					expect(onChange).toHaveBeenNthCalledWith(3, idOne, "update", {
						target: "geometry",
					});
				});
			});

			describe("polygon", () => {
				it("does trigger drag events if feature draggable flag set", () => {
					setSelectMode({
						flags: { polygon: { feature: { draggable: true } } },
					});

					addPolygonToStore([
						[0, 0],
						[0, 1],
						[1, 1],
						[1, 0],
						[0, 0],
					]);

					expect(onChange).toHaveBeenCalledTimes(1);
					const idOne = onChange.mock.calls[0][0] as string[];

					selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

					expect(onSelect).toHaveBeenCalledTimes(1);
					expect(onChange).toHaveBeenCalledTimes(2);

					selectMode.onDragStart(
						MockCursorEvent({ lng: 0.5, lat: 0.5 }),
						jest.fn(),
					);

					const setMapDraggability = jest.fn();
					selectMode.onDrag(
						MockCursorEvent({
							lng: 0.5,
							lat: 0.5,
						}),
						setMapDraggability,
					);

					expect(onChange).toHaveBeenCalledTimes(3);
					expect(onChange).toHaveBeenNthCalledWith(3, idOne, "update", {
						target: "geometry",
					});
				});

				it.each([
					["smaller polygon first", true],
					["larger polygon first", false],
				])(
					"drags a selected polygon that sits inside a larger polygon (%s)",
					(_, smallerFirst) => {
						setSelectMode({
							flags: { polygon: { feature: { draggable: true } } },
						});

						const addSmaller = () =>
							addPolygonToStore([
								[0.4, 0.4],
								[0.4, 0.6],
								[0.6, 0.6],
								[0.6, 0.4],
								[0.4, 0.4],
							]);
						const addLarger = () =>
							addPolygonToStore([
								[0, 0],
								[0, 1],
								[1, 1],
								[1, 0],
								[0, 0],
							]);

						let smallerId: FeatureId;
						let largerId: FeatureId;
						if (smallerFirst) {
							smallerId = addSmaller();
							largerId = addLarger();
						} else {
							largerId = addLarger();
							smallerId = addSmaller();
						}

						selectMode.selectFeature(smallerId);

						const largerBefore = store.getGeometryCopy(largerId);

						selectMode.onDragStart(
							MockCursorEvent({ lng: 0.5, lat: 0.5 }),
							jest.fn(),
						);
						selectMode.onDrag(
							MockCursorEvent({ lng: 0.55, lat: 0.55 }),
							jest.fn(),
						);

						const smaller = store.getGeometryCopy<Polygon>(smallerId);
						expect(smaller.coordinates[0][0][0]).toBeCloseTo(0.45);
						expect(smaller.coordinates[0][0][1]).toBeCloseTo(0.45, 2);
						expect(store.getGeometryCopy(largerId)).toEqual(largerBefore);
					},
				);
			});
		});

		describe("drag coordinate", () => {
			it("does trigger drag events if mode is draggable for linestring", () => {
				setSelectMode({
					flags: {
						linestring: { feature: { coordinates: { draggable: true } } },
					},
				});

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);
				expect(onChange).toHaveBeenCalledTimes(1);

				addLineStringToStore([
					[0, 0],
					[1, 1],
				]);
				expect(onChange).toHaveBeenCalledTimes(2);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(4);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					3,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[expect.any(String), expect.any(String)],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1, lat: 1 }),
					setMapDraggability,
				);

				// Update linestring position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});

			it("does trigger drag events if mode is draggable for polygon", () => {
				setSelectMode({
					flags: { polygon: { feature: { coordinates: { draggable: true } } } },
				});

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);

				expect(onChange).toHaveBeenCalledTimes(1);

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenCalledTimes(2);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(4);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					3,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1, lat: 1 }),
					setMapDraggability,
				);

				// Update linestring position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);

				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});

			it("can snap to nearby polygon coordinates if snappable (toCoordinate) is enabled", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: { coordinates: { draggable: true, snappable: true } },
						},
					},
				});

				jest.spyOn(store, "updateGeometry");

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);

				expect(onChange).toHaveBeenCalledTimes(1);

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				addPolygonToStore([
					[2, 2],
					[2, 3],
					[3, 3],
					[3, 2],
					[2, 2],
				]);

				expect(onChange).toHaveBeenCalledTimes(3);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(5);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1.5, lat: 1.5 }),
					setMapDraggability,
				);

				expect(store.updateGeometry).toHaveBeenCalledTimes(2);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(1, [
					{
						geometry: {
							coordinates: [
								[
									[0, 0],
									[0, 1],
									[2, 2],
									[1, 0],
									[0, 0],
								],
							],
							type: "Polygon",
						},
						id: expect.any(String),
					},
				]);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(2, [
					{
						geometry: {
							coordinates: [2, 2],
							type: "Point",
						},
						id: expect.any(String),
					},
				]);

				// Update polygon position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
				expect(onChange).toHaveBeenNthCalledWith(
					7,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});

			it("can snap to nearby linestring coordinates if snappable (toCoordinate) is enabled", () => {
				setSelectMode({
					flags: {
						linestring: {
							feature: { coordinates: { draggable: true, snappable: true } },
						},
					},
				});

				jest.spyOn(store, "updateGeometry");

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);

				expect(onChange).toHaveBeenCalledTimes(1);

				addLineStringToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
				]);

				addLineStringToStore([
					[2, 2],
					[2, 3],
					[3, 3],
					[3, 2],
				]);

				expect(onChange).toHaveBeenCalledTimes(3);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(5);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1.5, lat: 1.5 }),
					setMapDraggability,
				);

				expect(store.updateGeometry).toHaveBeenCalledTimes(2);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(1, [
					{
						geometry: {
							coordinates: [
								[0, 0],
								[0, 1],
								[2, 2],
								[1, 0],
							],
							type: "LineString",
						},
						id: expect.any(String),
					},
				]);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(2, [
					{
						geometry: {
							coordinates: [2, 2],
							type: "Point",
						},
						id: expect.any(String),
					},
				]);

				// Update linestring position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
				expect(onChange).toHaveBeenNthCalledWith(
					7,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});

			it("can snap to nearby polygon line if snappable toLine is enabled", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: {
								coordinates: {
									draggable: true,
									snappable: {
										toLine: true,
									},
								},
							},
						},
					},
				});

				jest.spyOn(store, "updateGeometry");

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);

				expect(onChange).toHaveBeenCalledTimes(1);

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				addPolygonToStore([
					[2, 2],
					[2, 3],
					[3, 3],
					[3, 2],
					[2, 2],
				]);

				expect(onChange).toHaveBeenCalledTimes(3);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(5);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1.5, lat: 1.5 }),
					setMapDraggability,
				);

				expect(store.updateGeometry).toHaveBeenCalledTimes(2);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(1, [
					{
						geometry: {
							coordinates: [
								[
									[0, 0],
									[0, 1],
									[2, 2],
									[1, 0],
									[0, 0],
								],
							],
							type: "Polygon",
						},
						id: expect.any(String),
					},
				]);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(2, [
					{
						geometry: {
							coordinates: [2, 2],
							type: "Point",
						},
						id: expect.any(String),
					},
				]);

				// Update polygon position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
				expect(onChange).toHaveBeenNthCalledWith(
					7,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});

			it("can snap to nearby linestring coordinates if snappable toLine is enabled", () => {
				setSelectMode({
					flags: {
						linestring: {
							feature: {
								coordinates: {
									draggable: true,
									snappable: {
										toLine: true,
									},
								},
							},
						},
					},
				});

				jest.spyOn(store, "updateGeometry");

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);

				expect(onChange).toHaveBeenCalledTimes(1);

				addLineStringToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
				]);

				addLineStringToStore([
					[2, 2],
					[2, 3],
					[3, 3],
					[3, 2],
				]);

				expect(onChange).toHaveBeenCalledTimes(3);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(5);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1.5, lat: 1.5 }),
					setMapDraggability,
				);

				expect(store.updateGeometry).toHaveBeenCalledTimes(2);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(1, [
					{
						geometry: {
							coordinates: [
								[0, 0],
								[0, 1],
								[2, 2],
								[1, 0],
							],
							type: "LineString",
						},
						id: expect.any(String),
					},
				]);

				expect(store.updateGeometry).toHaveBeenNthCalledWith(2, [
					{
						geometry: {
							coordinates: [2, 2],
							type: "Point",
						},
						id: expect.any(String),
					},
				]);

				// Update linestring position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
				expect(onChange).toHaveBeenNthCalledWith(
					7,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});

			it("can snap to nearby polygon line if snappable toCustom is enabled", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: {
								coordinates: {
									draggable: true,
									snappable: {
										toCustom: () => [45, 45],
									},
								},
							},
						},
					},
				});

				jest.spyOn(store, "updateGeometry");

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);

				expect(onChange).toHaveBeenCalledTimes(1);

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				addPolygonToStore([
					[2, 2],
					[2, 3],
					[3, 3],
					[3, 2],
					[2, 2],
				]);

				expect(onChange).toHaveBeenCalledTimes(3);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(5);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1.5, lat: 1.5 }),
					setMapDraggability,
				);

				expect(store.updateGeometry).toHaveBeenCalledTimes(2);
				expect(store.updateGeometry).toHaveBeenNthCalledWith(1, [
					{
						geometry: {
							coordinates: [
								[
									[0, 0],
									[0, 1],
									[45, 45],
									[1, 0],
									[0, 0],
								],
							],
							type: "Polygon",
						},
						id: expect.any(String),
					},
				]);

				expect(store.updateGeometry).toHaveBeenNthCalledWith(2, [
					{
						geometry: {
							coordinates: [45, 45],
							type: "Point",
						},
						id: expect.any(String),
					},
				]);

				// Update polygon position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);

				expect(onChange).toHaveBeenNthCalledWith(
					7,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});
		});

		describe("drag resizing with center", () => {
			it("does trigger drag events if mode is draggable for linestring", () => {
				setSelectMode({
					flags: {
						linestring: {
							feature: {
								coordinates: {
									draggable: true,
									resizable: "center",
								},
							},
						},
					},
				});

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);
				expect(onChange).toHaveBeenCalledTimes(1);

				addLineStringToStore([
					[0, 0],
					[1, 1],
				]);
				expect(onChange).toHaveBeenCalledTimes(2);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(4);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					3,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[expect.any(String), expect.any(String)],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1, lat: 1 }),
					setMapDraggability,
				);

				selectMode.onDrag(
					MockCursorEvent({ lng: 1, lat: 1 }),
					setMapDraggability,
				);

				// Update linestring position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[expect.any(String), expect.any(String)],
					"update",
					{ target: "geometry" },
				);
			});

			it("does trigger drag events if mode is draggable for polygon", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: {
								coordinates: {
									draggable: true,
									resizable: "center",
								},
							},
						},
					},
				});

				// We want to account for ignoring points branch
				addPointToStore([100, 89]);

				expect(onChange).toHaveBeenCalledTimes(1);

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenCalledTimes(2);

				selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onChange).toHaveBeenCalledTimes(4);

				// Select feature
				expect(onChange).toHaveBeenNthCalledWith(
					3,
					[expect.any(String)],
					"update",
					{ target: "properties" },
				);

				// Create selection points
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 1, lat: 1 }),
					setMapDraggability,
				);

				selectMode.onDrag(
					MockCursorEvent({ lng: 1, lat: 1 }),
					setMapDraggability,
				);

				// Update polygon position and 1 selection points
				// that gets moved
				expect(onChange).toHaveBeenNthCalledWith(
					5,
					[expect.any(String)],
					"update",
					{ target: "geometry" },
				);

				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"update",
					{ target: "geometry" },
				);
			});
		});

		describe("drag midpoint", () => {
			it("does trigger when midpoints draggable flag enabled", () => {
				setSelectMode({
					flags: {
						polygon: {
							feature: {
								draggable: false,
								coordinates: {
									draggable: false,
									midpoints: {
										draggable: true,
									},
								},
							},
						},
					},
				});

				addPolygonToStore([
					[0, 0],
					[0, 1],
					[1, 1],
					[1, 0],
					[0, 0],
				]);

				expect(onChange).toHaveBeenNthCalledWith(
					1,
					[expect.any(String)],
					"create",
					undefined,
				);

				// Store the ids of the created feature
				const idOne = onChange.mock.calls[0][0] as string[];

				// Select polygon
				selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

				expect(onSelect).toHaveBeenCalledTimes(1);
				expect(onSelect).toHaveBeenNthCalledWith(1, idOne[0]);

				// Polygon selected set to true
				expect(onChange).toHaveBeenNthCalledWith(2, idOne, "update", {
					target: "properties",
				});

				// Create mid points
				expect(onChange).toHaveBeenNthCalledWith(
					4,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"create",
					undefined,
				);

				expect(onChange).toHaveBeenCalledTimes(4);

				selectMode.onDragStart(
					MockCursorEvent({ lng: 0, lat: 0.5 }),
					jest.fn(),
				);

				expect(onChange).toHaveBeenCalledTimes(8);

				expect(onChange).toHaveBeenNthCalledWith(5, idOne, "update", {
					target: "geometry",
				});

				// Delete existing midpoints and selection points
				expect(onChange).toHaveBeenNthCalledWith(
					6,
					[
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
						expect.any(String),
					],
					"delete",
					undefined,
				);

				const midpoints = store
					.copyAll()
					.filter((f) => f.properties?.[SELECT_PROPERTIES.MID_POINT]);
				expect(midpoints.length).toBe(5);

				const selectionPoints = store
					.copyAll()
					.filter((f) => f.properties?.[SELECT_PROPERTIES.SELECTION_POINT]);
				expect(selectionPoints.length).toBe(5);

				const setMapDraggability = jest.fn();
				selectMode.onDrag(
					MockCursorEvent({ lng: 0, lat: 0.5 }),
					setMapDraggability,
				);

				expect(onFinish).toHaveBeenCalledTimes(1);
				expect(onFinish).toHaveBeenCalledWith(expect.any(String), {
					action: "insertMidpoint",
					mode: "select",
				});
			});
		});
	});

	describe("onDragEnd", () => {
		it("sets map draggability back to false, sets cursor to default", () => {
			setSelectMode();

			const setMapDraggability = jest.fn();
			selectMode.onDragEnd(
				MockCursorEvent({ lng: 1, lat: 1 }),
				setMapDraggability,
			);

			expect(setMapDraggability).toHaveBeenCalledTimes(1);
			expect(setMapDraggability).toHaveBeenCalledWith(true);
			expect(setCursor).toHaveBeenCalledTimes(1);
			expect(setCursor).toHaveBeenCalledWith("move");
		});

		it("fires onFinish for dragged coordinate if it is currently being dragged", () => {
			setSelectMode({
				flags: { polygon: { feature: { coordinates: { draggable: true } } } },
			});

			// We want to account for ignoring points branch
			addPointToStore([100, 89]);

			expect(onChange).toHaveBeenCalledTimes(1);

			addPolygonToStore([
				[0, 0],
				[0, 1],
				[1, 1],
				[1, 0],
				[0, 0],
			]);

			expect(onChange).toHaveBeenCalledTimes(2);

			selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(onSelect).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledTimes(4);

			// Select feature
			expect(onChange).toHaveBeenNthCalledWith(
				3,
				[expect.any(String)],
				"update",
				{ target: "properties" },
			);

			// Create selection points
			expect(onChange).toHaveBeenNthCalledWith(
				4,
				[
					expect.any(String),
					expect.any(String),
					expect.any(String),
					expect.any(String),
				],
				"create",
				undefined,
			);

			selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

			const setMapDraggability = jest.fn();
			selectMode.onDrag(
				MockCursorEvent({ lng: 1, lat: 1 }),
				setMapDraggability,
			);

			selectMode.onDragEnd(
				MockCursorEvent({ lng: 1, lat: 1 }),
				setMapDraggability,
			);

			expect(onFinish).toHaveBeenCalledTimes(1);
			expect(onFinish).toHaveBeenCalledWith(expect.any(String), {
				action: "dragCoordinate",
				mode: "select",
			});
		});

		it("fires onFinish for dragged feature if it is currently being dragged", () => {
			setSelectMode({
				flags: { polygon: { feature: { draggable: true } } },
			});

			addPolygonToStore([
				[0, 0],
				[0, 1],
				[1, 1],
				[1, 0],
				[0, 0],
			]);

			expect(onChange).toHaveBeenCalledTimes(1);

			selectMode.onClick(MockCursorEvent({ lng: 0.5, lat: 0.5 }));

			expect(onSelect).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledTimes(2);

			selectMode.onDragStart(
				MockCursorEvent({ lng: 0.5, lat: 0.5 }),
				jest.fn(),
			);

			const setMapDraggability = jest.fn();
			selectMode.onDrag(
				MockCursorEvent({ lng: 0.5, lat: 0.5 }),
				setMapDraggability,
			);

			expect(onChange).toHaveBeenCalledTimes(3);

			selectMode.onDragEnd(
				MockCursorEvent({ lng: 1, lat: 1 }),
				setMapDraggability,
			);

			expect(onFinish).toHaveBeenCalledTimes(1);
			expect(onFinish).toHaveBeenCalledWith(expect.any(String), {
				action: "dragFeature",
				mode: "select",
			});
		});

		it("fires onFinish for resizable if it is currently being dragged", () => {
			setSelectMode({
				flags: {
					polygon: {
						feature: {
							coordinates: { resizable: "center" },
						},
					},
				},
			});
			// We want to account for ignoring points branch
			addPointToStore([100, 89]);

			expect(onChange).toHaveBeenCalledTimes(1);

			addPolygonToStore([
				[0, 0],
				[0, 1],
				[1, 1],
				[1, 0],
				[0, 0],
			]);

			expect(onChange).toHaveBeenCalledTimes(2);

			selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(onSelect).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledTimes(4);

			// Select feature
			expect(onChange).toHaveBeenNthCalledWith(
				3,
				[expect.any(String)],
				"update",
				{ target: "properties" },
			);

			// Create selection points
			expect(onChange).toHaveBeenNthCalledWith(
				4,
				[
					expect.any(String),
					expect.any(String),
					expect.any(String),
					expect.any(String),
				],
				"create",
				undefined,
			);

			selectMode.onDragStart(MockCursorEvent({ lng: 1, lat: 1 }), jest.fn());

			const setMapDraggability = jest.fn();
			selectMode.onDrag(
				MockCursorEvent({ lng: 1, lat: 1 }),
				setMapDraggability,
			);

			selectMode.onDragEnd(
				MockCursorEvent({ lng: 1, lat: 1 }),
				setMapDraggability,
			);

			expect(onFinish).toHaveBeenCalledTimes(1);
			expect(onFinish).toHaveBeenCalledWith(expect.any(String), {
				action: "dragCoordinateResize",
				mode: "select",
			});
		});
	});

	describe("onMouseMove", () => {
		let selectMode: TerraDrawSelectMode;
		let store: TerraDrawGeoJSONStore;
		let onChange: jest.Mock;
		let setCursor: jest.Mock;
		let project: jest.Mock;
		let onSelect: jest.Mock;
		let onDeselect: jest.Mock;

		beforeEach(() => {
			selectMode = new TerraDrawSelectMode();

			const mockConfig = MockModeConfig(selectMode.mode);
			onChange = mockConfig.onChange;
			setCursor = mockConfig.setCursor;
			project = mockConfig.project;
			onSelect = mockConfig.onSelect;
			onDeselect = mockConfig.onDeselect;
			store = mockConfig.store;

			selectMode.register(mockConfig);
		});

		const addPolygonFeature = () => {
			return store.create([
				{
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[0, 100],
								[100, 100],
								[100, 0],
								[0, 0],
							],
						],
					},
					properties: {
						mode: "polygon",
					},
				},
			])[0];
		};

		it("does nothing", () => {
			selectMode.onMouseMove(
				MockCursorEvent({
					lng: 1,
					lat: 1,
				}),
			);

			expect(onChange).toHaveBeenCalledTimes(0);
			expect(onDeselect).toHaveBeenCalledTimes(0);
			expect(onSelect).toHaveBeenCalledTimes(0);
			expect(project).toHaveBeenCalledTimes(0);
		});

		it("uses specific hover cursors for feature, coordinate and resize handle", () => {
			selectMode = new TerraDrawSelectMode({
				cursors: {
					pointerOver: "move",
					pointerOverFeature: "grab",
					pointerOverCoordinate: "pointer",
					pointerOverResizeHandle: "wait",
				},
				flags: {
					polygon: {
						feature: {
							draggable: true,
							coordinates: {
								draggable: true,
								resizable: "center",
							},
						},
					},
				},
			});

			let mockConfig = MockModeConfig(selectMode.mode);
			setCursor = mockConfig.setCursor;
			store = mockConfig.store;
			selectMode.register(mockConfig);

			addPolygonFeature();
			selectMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 50, lat: 50 }));
			expect(setCursor).toHaveBeenCalledWith("grab");

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));
			// Resizing takes precedence when both actions are enabled.
			expect(setCursor).toHaveBeenCalledWith("wait");
			selectMode.updateOptions({
				flags: { polygon: { feature: { coordinates: { draggable: true } } } },
			});
			selectMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(setCursor).toHaveBeenCalledWith("pointer");

			selectMode = new TerraDrawSelectMode({
				cursors: {
					pointerOver: "move",
					pointerOverResizeHandle: "wait",
				},
				flags: {
					polygon: {
						feature: {
							coordinates: {
								draggable: false,
								resizable: "center",
							},
						},
					},
				},
			});

			mockConfig = MockModeConfig(selectMode.mode);
			setCursor = mockConfig.setCursor;
			store = mockConfig.store;
			selectMode.register(mockConfig);

			addPolygonFeature();
			selectMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(setCursor).toHaveBeenCalledWith("wait");
		});

		it("preserves custom cursors when options are updated without cursors", () => {
			selectMode = new TerraDrawSelectMode({
				cursors: {
					pointerOverFeature: "grab",
				},
				flags: {
					polygon: {
						feature: {
							draggable: true,
						},
					},
				},
			});

			const mockConfig = MockModeConfig(selectMode.mode);
			setCursor = mockConfig.setCursor;
			store = mockConfig.store;
			selectMode.register(mockConfig);

			addPolygonFeature();
			selectMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));
			selectMode.updateOptions({ allowManualSelection: false });

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 50, lat: 50 }));

			expect(setCursor).toHaveBeenCalledWith("grab");
		});

		it("falls back to pointerOver for feature, coordinate and resize handle", () => {
			selectMode = new TerraDrawSelectMode({
				cursors: {
					pointerOver: "crosshair",
				},
				flags: {
					polygon: {
						feature: {
							draggable: true,
							coordinates: {
								draggable: true,
								resizable: "center",
							},
						},
					},
				},
			});

			let mockConfig = MockModeConfig(selectMode.mode);
			setCursor = mockConfig.setCursor;
			store = mockConfig.store;
			selectMode.register(mockConfig);

			addPolygonFeature();
			selectMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 50, lat: 50 }));
			expect(setCursor).toHaveBeenCalledWith("crosshair");

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(setCursor).toHaveBeenCalledWith("crosshair");

			selectMode = new TerraDrawSelectMode({
				cursors: {
					pointerOver: "crosshair",
				},
				flags: {
					polygon: {
						feature: {
							coordinates: {
								draggable: false,
								resizable: "center",
							},
						},
					},
				},
			});

			mockConfig = MockModeConfig(selectMode.mode);
			setCursor = mockConfig.setCursor;
			store = mockConfig.store;
			selectMode.register(mockConfig);

			addPolygonFeature();
			selectMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 0, lat: 0 }));
			expect(setCursor).toHaveBeenCalledWith("crosshair");
		});

		it("keeps custom cursors when other options are updated", () => {
			selectMode = new TerraDrawSelectMode({
				cursors: {
					pointerOver: "grab",
				},
				flags: {
					polygon: {
						feature: {
							draggable: true,
						},
					},
				},
			});

			const mockConfig = MockModeConfig(selectMode.mode);
			setCursor = mockConfig.setCursor;
			store = mockConfig.store;
			selectMode.register(mockConfig);

			selectMode.updateOptions({ allowManualDeselection: false });

			addPolygonFeature();
			selectMode.onClick(MockCursorEvent({ lng: 50, lat: 50 }));

			setCursor.mockClear();
			selectMode.onMouseMove(MockCursorEvent({ lng: 50, lat: 50 }));
			expect(setCursor).toHaveBeenCalledWith("grab");
		});
	});

	describe("onSelect", () => {
		let selectMode: TerraDrawSelectMode;

		beforeEach(() => {
			selectMode = new TerraDrawSelectMode();
		});
		it("no op for unregistered onSelect function", () => {
			selectMode.onSelect("test-id");
		});
	});

	describe("onDeselect", () => {
		let selectMode: TerraDrawSelectMode;

		beforeEach(() => {
			selectMode = new TerraDrawSelectMode();
		});
		it("no op for unregistered onSelect function", () => {
			selectMode.onDeselect("id");
		});
	});

	describe("styling", () => {
		it("gets", () => {
			const selectMode = new TerraDrawSelectMode();
			selectMode.register(MockModeConfig(selectMode.mode));
			expect(selectMode.styles).toStrictEqual({});
		});

		it("set fails if non valid styling", () => {
			const selectMode = new TerraDrawSelectMode();
			selectMode.register(MockModeConfig(selectMode.mode));

			expect(() => {
				(selectMode.styles as unknown) = "test";
			}).toThrow();

			expect(selectMode.styles).toStrictEqual({});
		});

		it("sets", () => {
			const selectMode = new TerraDrawSelectMode();
			selectMode.register(MockModeConfig(selectMode.mode));

			selectMode.styles = {
				selectedLineStringColor: "#ffffff",
			};

			expect(selectMode.styles).toStrictEqual({
				selectedLineStringColor: "#ffffff",
			});
		});
	});

	describe("styleFeature", () => {
		it("returns the correct styles for polygon from polygon mode", () => {
			const selectMode = new TerraDrawSelectMode({
				styles: {
					selectedPolygonOutlineWidth: 4,
					selectedPolygonColor: "#222222",
					selectedPolygonOutlineColor: "#111111",
					selectedPolygonFillOpacity: 1,
				},
			});

			expect(
				selectMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "polygon", selected: true },
				}),
			).toMatchObject({
				polygonFillColor: "#222222",
				polygonOutlineColor: "#111111",
				polygonOutlineWidth: 4,
				polygonFillOpacity: 1,
			});

			expect(
				selectMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "polygon" },
				}),
			).toMatchObject({
				polygonFillColor: "#3f97e0",
				polygonFillOpacity: 0.3,
				polygonOutlineColor: "#3f97e0",
			});
		});

		it("returns the correct styles for linestring from linestring mode", () => {
			const selectMode = new TerraDrawSelectMode({
				styles: {
					selectedLineStringColor: "#222222",
					selectedLineStringWidth: 4,
					selectedLineStringOpacity: 0.5,
					selectedLineStringDash: [2, 2],
				},
			});

			expect(
				selectMode.styleFeature({
					type: "Feature",
					geometry: { type: "LineString", coordinates: [] },
					properties: { mode: "linestring", selected: true },
				}),
			).toMatchObject({
				lineStringColor: "#222222",
				lineStringWidth: 4,
				lineStringOpacity: 0.5,
				lineStringDash: [2, 2],
			});
		});

		it("returns the correct styles for polygon from polygon mode when using a function", () => {
			const polygonMode = new TerraDrawSelectMode({
				styles: {
					selectedPolygonOutlineWidth: () => 4,
					selectedPolygonColor: () => "#222222",
					selectedPolygonOutlineColor: () => "#111111",
					selectedPolygonFillOpacity: () => 1,
				},
			});

			expect(
				polygonMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "polygon", selected: true },
				}),
			).toMatchObject({
				polygonFillColor: "#222222",
				polygonOutlineColor: "#111111",
				polygonOutlineWidth: 4,
				polygonFillOpacity: 1,
			});

			expect(
				polygonMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "polygon" },
				}),
			).toMatchObject({
				polygonFillColor: "#3f97e0",
				polygonFillOpacity: 0.3,
				polygonOutlineColor: "#3f97e0",
			});
		});

		it("returns the correct styles for linestring from linestring mode when using a function", () => {
			const lineStringMode = new TerraDrawSelectMode({
				styles: {
					selectedLineStringColor: () => "#222222",
					selectedLineStringWidth: () => 4,
					selectedLineStringOpacity: () => 0.5,
					selectedLineStringDash: () => [2, 2],
				},
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "LineString", coordinates: [] },
					properties: { mode: "linestring", selected: true },
				}),
			).toMatchObject({
				lineStringColor: "#222222",
				lineStringWidth: 4,
				lineStringOpacity: 0.5,
				lineStringDash: [2, 2],
			});
		});

		it("returns the default styles for polygon from polygon mode when using a function that returns undefined", () => {
			const polygonMode = new TerraDrawSelectMode({
				styles: {
					selectedPolygonOutlineWidth: () => undefined,
					selectedPolygonColor: () => undefined,
					selectedPolygonOutlineColor: () => undefined,
					selectedPolygonFillOpacity: () => undefined,
				},
			});

			expect(
				polygonMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "polygon", selected: true },
				}),
			).toMatchObject({
				polygonFillColor: "#3f97e0",
				polygonOutlineColor: "#3f97e0",
				polygonOutlineWidth: 4,
				polygonFillOpacity: 0.3,
			});

			expect(
				polygonMode.styleFeature({
					type: "Feature",
					geometry: { type: "Polygon", coordinates: [] },
					properties: { mode: "polygon" },
				}),
			).toMatchObject({
				polygonFillColor: "#3f97e0",
				polygonFillOpacity: 0.3,
				polygonOutlineColor: "#3f97e0",
			});
		});

		it("returns the default styles for linestring from linestring mode when using a function that returns undefined", () => {
			const lineStringMode = new TerraDrawSelectMode({
				styles: {
					selectedLineStringColor: () => undefined,
					selectedLineStringWidth: () => undefined,
					selectedLineStringOpacity: () => undefined,
				},
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "LineString", coordinates: [] },
					properties: { mode: "linestring", selected: true },
				}),
			).toMatchObject({
				lineStringColor: "#3f97e0",
				lineStringWidth: 4,
				lineStringOpacity: 1,
			});

			expect(
				lineStringMode.styleFeature({
					type: "Feature",
					geometry: { type: "LineString", coordinates: [] },
					properties: { mode: "linestring" },
				}),
			).toMatchObject({
				lineStringColor: "#3f97e0",
				lineStringWidth: 4,
				lineStringOpacity: 1,
			});
		});

		it("returns the default styles for point from point mode when using a function that returns undefined", () => {
			const pointMode = new TerraDrawSelectMode({
				styles: {
					selectedPointColor: () => undefined,
					selectedPointOutlineWidth: () => undefined,
					selectedPointOpacity: () => undefined,
				},
			});

			expect(
				pointMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [] },
					properties: { mode: "point", selected: true },
				}),
			).toMatchObject({
				pointColor: "#3f97e0",
				pointOpacity: 1,
				pointOutlineOpacity: 1,
				pointOutlineWidth: 0,
			});

			expect(
				pointMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [] },
					properties: { mode: "point" },
				}),
			).toMatchObject({
				pointColor: "#3f97e0",
				pointOpacity: 1,
				pointOutlineColor: "#ffffff",
				pointOutlineOpacity: 1,
			});
		});

		it("returns correct styles for marker from marker mode", () => {
			const selectMode = new TerraDrawSelectMode({
				styles: {
					selectedMarkerUrl: "https://www.example.com/selected.png",
					selectedMarkerHeight: 40,
					selectedMarkerWidth: 40,
					selectedMarkerAnchor: "top-left",
				},
			});

			expect(
				selectMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: {
						mode: "marker",
						[COMMON_PROPERTIES.MARKER]: true,
						selected: true,
					},
				}),
			).toMatchObject({
				markerUrl: "https://www.example.com/selected.png",
				markerHeight: 40,
				markerWidth: 40,
				markerAnchor: "top-left",
			});

			expect(
				selectMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: { mode: "marker", [COMMON_PROPERTIES.MARKER]: true },
				}),
			).toMatchObject({
				markerUrl: undefined,
				markerHeight: undefined,
				markerWidth: undefined,
			});
		});

		it("returns correct styles for marker from marker mode when using a function", () => {
			const selectMode = new TerraDrawSelectMode({
				styles: {
					selectedMarkerUrl: () => "https://www.example.com/selected.png",
					selectedMarkerHeight: () => 40,
					selectedMarkerWidth: () => 40,
					selectedMarkerAnchor: () => "top-right",
				},
			});

			expect(
				selectMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: {
						mode: "marker",
						[COMMON_PROPERTIES.MARKER]: true,
						selected: true,
					},
				}),
			).toMatchObject({
				markerUrl: "https://www.example.com/selected.png",
				markerHeight: 40,
				markerWidth: 40,
				markerAnchor: "top-right",
			});

			expect(
				selectMode.styleFeature({
					type: "Feature",
					geometry: { type: "Point", coordinates: [0, 0] },
					properties: { mode: "marker", [COMMON_PROPERTIES.MARKER]: true },
				}),
			).toMatchObject({
				markerUrl: undefined,
				markerHeight: undefined,
				markerWidth: undefined,
			});
		});
	});

	describe("afterFeatureUpdated", () => {
		it("does nothing if a feature is not selected", () => {
			const selectMode = new TerraDrawSelectMode();

			const mockConfig = MockModeConfig(selectMode.mode);
			selectMode.register(mockConfig);

			selectMode.afterFeatureUpdated({
				id: "test-id",
				type: "Feature",
				geometry: { type: "Point", coordinates: [0, 0] },
				properties: { mode: "point" },
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(0);
		});

		it("recreates selection points", () => {
			const selectMode = new TerraDrawSelectMode({
				flags: { polygon: { feature: { coordinates: { draggable: true } } } },
			});

			const mockConfig = MockModeConfig(selectMode.mode);
			selectMode.register(mockConfig);

			// Create a polygon to select
			const [id] = mockConfig.store.create([
				{
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[1, 0],
								[1, 1],
								[0, 1],
								[0, 0],
							],
						],
					},
					properties: { mode: "polygon" },
				},
			]);

			selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(mockConfig.onSelect).toHaveBeenCalledWith(id);

			mockConfig.onChange.mockClear();

			selectMode.afterFeatureUpdated({
				id,
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[0, 0],
							[1, 0],
							[0, 1],
							[0, 0],
						],
					],
				},
				properties: { mode: "polygon" },
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(2);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[
					expect.any(String),
					expect.any(String),
					expect.any(String),
					expect.any(String),
				],
				"delete",
				undefined,
			);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				2,
				[expect.any(String), expect.any(String), expect.any(String)],
				"create",
				undefined,
			);
		});

		it("recreates selection and midpoints points", () => {
			const selectMode = new TerraDrawSelectMode({
				flags: {
					polygon: {
						feature: { coordinates: { draggable: true, midpoints: true } },
					},
				},
			});

			const mockConfig = MockModeConfig(selectMode.mode);
			selectMode.register(mockConfig);

			// Create a polygon to select
			const [id] = mockConfig.store.create([
				{
					geometry: {
						type: "Polygon",
						coordinates: [
							[
								[0, 0],
								[1, 0],
								[1, 1],
								[0, 1],
								[0, 0],
							],
						],
					},
					properties: { mode: "polygon" },
				},
			]);

			selectMode.onClick(MockCursorEvent({ lng: 0, lat: 0 }));

			expect(mockConfig.onSelect).toHaveBeenCalledWith(id);

			mockConfig.onChange.mockClear();

			selectMode.afterFeatureUpdated({
				id,
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: [
						[
							[0, 0],
							[1, 0],
							[0, 1],
							[0, 0],
						],
					],
				},
				properties: { mode: "polygon" },
			});

			expect(mockConfig.onChange).toHaveBeenCalledTimes(4);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				1,
				[
					expect.any(String),
					expect.any(String),
					expect.any(String),
					expect.any(String),
				],
				"delete",
				undefined,
			);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				2,
				[
					expect.any(String),
					expect.any(String),
					expect.any(String),
					expect.any(String),
				],
				"delete",
				undefined,
			);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				3,
				[expect.any(String), expect.any(String), expect.any(String)],
				"create",
				undefined,
			);
			expect(mockConfig.onChange).toHaveBeenNthCalledWith(
				4,
				[expect.any(String), expect.any(String), expect.any(String)],
				"create",
				undefined,
			);
		});
	});
});
