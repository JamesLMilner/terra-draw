/**
 * @jest-environment jsdom
 */
import { TerraDrawMapboxGLAdapter } from "./terra-draw-mapbox-gl-adapter";
import {
	GeoJSONStoreFeatures,
	TerraDrawChanges,
	TerraDrawAdapterStyling,
	TerraDrawExtend,
} from "terra-draw";

describe("TerraDrawMapboxGLAdapter", () => {
	const createMapboxGLMap = () => {
		return {
			project: jest.fn(() => ({ x: 0, y: 0 }) as any),
			unproject: jest.fn(() => ({ lng: 0, lat: 0 }) as any),
			getCanvas: jest.fn(
				() =>
					({
						addEventListener: jest.fn(),
						removeEventListener: jest.fn(),
						style: { removeProperty: jest.fn(), cursor: "initial" },
					}) as any,
			),
			getContainer: jest.fn(
				() =>
					({
						getBoundingClientRect: jest.fn().mockReturnValue({
							left: 0,
							top: 0,
						} as DOMRect),
					}) as unknown as HTMLElement,
			),
			doubleClickZoom: {
				enable: jest.fn(),
				disable: jest.fn(),
				isActive: jest.fn(),
				isEnabled: jest.fn(() => true),
				_clickZoom: jest.fn() as any,
				_tapZoom: jest.fn() as any,
			},
			dragPan: {
				enable: jest.fn(),
				disable: jest.fn(),
				isActive: jest.fn(),
				isEnabled: jest.fn(() => true),
				_el: jest.fn() as any,
				_inertiaOptions: {} as any,
				_mousePan: jest.fn() as any,
				_touchPan: jest.fn() as any,
			},
			dragRotate: {
				enable: jest.fn(),
				disable: jest.fn(),
				isActive: jest.fn(),
				isEnabled: jest.fn(() => true),
				_mousePitch: jest.fn() as any,
				_mouseRotate: jest.fn() as any,
				_pitchWithRotate: jest.fn() as any,
			},
			addSource: jest.fn(),
			addLayer: jest.fn(),
			getLayer: jest.fn(() => ({})) as unknown as mapboxgl.Map["getLayer"],
			moveLayer: jest.fn(),
			removeLayer: jest.fn(),
			removeSource: jest.fn(),
			getSource: jest.fn(() => ({ setData: jest.fn() })) as any,
			on: jest.fn(),
			off: jest.fn(),
		} as Partial<mapboxgl.Map>;
	};

	const MockPointerEvent = () =>
		({
			bubbles: true,
			cancelable: true,
			clientX: 0,
			clientY: 0,
			button: 0,
			buttons: 1,
			pointerId: 1,
			pointerType: "mouse",
			isPrimary: true,
		}) as PointerEvent;

	const MockCallbacks = (
		overrides?: Partial<TerraDrawExtend.TerraDrawCallbacks>,
	): TerraDrawExtend.TerraDrawCallbacks => ({
		getState: jest.fn(),
		onKeyUp: jest.fn(),
		onKeyDown: jest.fn(),
		onClick: jest.fn(),
		onMouseMove: jest.fn(),
		onDragStart: jest.fn(),
		onDrag: jest.fn(),
		onDragEnd: jest.fn(),
		onClear: jest.fn(),
		onReady: jest.fn(),
		...overrides,
	});

	beforeEach(() => {
		jest.restoreAllMocks();
	});

	describe("constructor", () => {
		it("instantiates the adapter correctly", () => {
			const adapter = new TerraDrawMapboxGLAdapter({
				map: createMapboxGLMap() as mapboxgl.Map,
				minPixelDragDistance: 1,
				minPixelDragDistanceSelecting: 8,
				minPixelDragDistanceDrawing: 8,
				coordinatePrecision: 9,
			});

			expect(adapter).toBeDefined();
			expect(adapter.getMapEventElement).toBeDefined();
			expect(adapter.render).toBeDefined();
			expect(adapter.register).toBeDefined();
			expect(adapter.unregister).toBeDefined();
			expect(adapter.project).toBeDefined();
			expect(adapter.unproject).toBeDefined();
			expect(adapter.setCursor).toBeDefined();
		});
	});

	describe("getLngLatFromEvent", () => {
		let adapter: TerraDrawMapboxGLAdapter;
		const map = createMapboxGLMap();
		beforeEach(() => {
			adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
		});
		it("getLngLatFromEvent returns correct coordinates", () => {
			// Mock the containerPointToLatLng function
			map.unproject = jest.fn(() => ({
				lat: 51.507222,
				lng: -0.1275,
			})) as unknown as (point: mapboxgl.PointLike) => mapboxgl.LngLat;

			const result = adapter.getLngLatFromEvent(MockPointerEvent());
			expect(result).toEqual({ lat: 51.507222, lng: -0.1275 });
		});
	});

	describe("setDraggability", () => {
		it("setDraggability enables and disables map dragging", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			// Test enabling dragging
			adapter.setDraggability(true);
			expect(map.dragPan?.enable).toHaveBeenCalledTimes(1);
			expect(map.dragPan?.disable).toHaveBeenCalledTimes(0);
			expect(map.dragRotate?.enable).toHaveBeenCalledTimes(1);
			expect(map.dragRotate?.disable).toHaveBeenCalledTimes(0);

			// Test disabling dragging
			adapter.setDraggability(false);
			expect(map.dragPan?.enable).toHaveBeenCalledTimes(1);
			expect(map.dragPan?.disable).toHaveBeenCalledTimes(1);
			expect(map.dragPan?.enable).toHaveBeenCalledTimes(1);
			expect(map.dragPan?.disable).toHaveBeenCalledTimes(1);
		});
	});

	describe("project", () => {
		it("returns the correct lat lng as expected", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			// Test enabling dragging
			adapter.project(0, 0);
			expect(map.project).toHaveBeenCalledTimes(1);
			expect(map.project).toHaveBeenCalledWith({ lat: 0, lng: 0 });
		});
	});

	describe("unproject", () => {
		it("returns the correct x y as expected", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			// Test enabling dragging
			adapter.unproject(0, 0);
			expect(map.unproject).toHaveBeenCalledTimes(1);
			expect(map.unproject).toHaveBeenCalledWith({ x: 0, y: 0 });
		});
	});

	describe("setCursor", () => {
		it("sets the cursor correctly", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			const container = {
				offsetLeft: 0,
				offsetTop: 0,
				style: { removeProperty: jest.fn(), cursor: "initial" },
			} as unknown as HTMLCanvasElement;

			map.getCanvas = jest.fn(() => container);

			adapter.setCursor("unset");

			expect(map.getCanvas).toHaveBeenCalledTimes(1);
			expect(container.style.removeProperty).toHaveBeenCalledTimes(1);

			adapter.setCursor("pointer");

			expect(map.getCanvas).toHaveBeenCalledTimes(2);
			expect(container.style.cursor).toBe("pointer");
		});
	});

	describe("setDoubleClickToZoom", () => {
		it("enables and disables double click to zoom as expected", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			adapter.setDoubleClickToZoom(true);

			expect(map.doubleClickZoom?.enable).toHaveBeenCalledTimes(1);

			adapter.setDoubleClickToZoom(false);

			expect(map.doubleClickZoom?.disable).toHaveBeenCalledTimes(1);
		});
	});

	describe("clear", () => {
		it("removes layers and sources correctly", () => {
			jest.spyOn(window, "requestAnimationFrame");

			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			adapter.register(MockCallbacks());

			adapter.render(
				{
					created: [],
					updated: [],
					unchanged: [],
					deletedIds: [],
				},
				{
					test: () => ({}) as unknown as TerraDrawAdapterStyling,
				},
			);
			const rAFCallback = (requestAnimationFrame as jest.Mock).mock.calls[0][0];
			rAFCallback();

			expect(map.addSource).toHaveBeenCalledTimes(3);
			expect(map.addLayer).toHaveBeenCalledTimes(5);

			adapter.clear();

			expect(map.removeLayer).toHaveBeenCalledTimes(0);
			expect(map.removeSource).toHaveBeenCalledTimes(0);
		});
	});

	describe("render", () => {
		it("coalesces store edits, retries failed writes and removes old geometry", () => {
			const request = jest
				.spyOn(window, "requestAnimationFrame")
				.mockReturnValue(0);
			const map = createMapboxGLMap();
			const points = {
				loaded: () => true,
				setData: jest.fn(),
				updateData: jest.fn(),
			};
			const lines = {
				loaded: () => true,
				setData: jest.fn(),
				updateData: jest.fn(),
			};
			(map.getSource as jest.Mock).mockImplementation((id: string) =>
				id === "td-point" ? points : lines,
			);
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
			adapter.register(MockCallbacks());
			const point = (id: number, x = 0): GeoJSONStoreFeatures => ({
				id,
				type: "Feature",
				properties: { mode: "point" },
				geometry: { type: "Point", coordinates: [x, 0] },
			});
			const data = new Map([
				[0, point(0)],
				[1, point(1)],
			]);
			const store = {
				has: (id: number | string) => data.has(Number(id)),
				copy: jest.fn((id: number | string) => data.get(Number(id))!),
			};
			const getStyles = () => ({ point: TerraDrawExtend.getDefaultStyling });
			const queue = (...ids: number[]) =>
				adapter.renderFromStore({ ids, store, getStyles, restyle: false });
			queue(0, 1);
			queue(0);
			data.set(0, point(0, 4));
			expect(store.copy).not.toHaveBeenCalled();
			request.mock.calls[0][0](0);
			expect(store.copy).toHaveBeenCalledTimes(2);
			expect(points.setData.mock.calls[0][0].features).toMatchObject([
				point(0, 4),
				point(1),
			]);
			points.updateData.mockImplementationOnce(() => {
				throw Error("unavailable");
			});
			data.set(1, point(1, 5));
			queue(1);
			expect(() => request.mock.calls[1][0](16)).toThrow("unavailable");
			queue(0);
			request.mock.calls[2][0](32);
			expect(points.setData.mock.calls[1][0].features).toMatchObject([
				point(0, 4),
				point(1, 5),
			]);
			data.set(0, {
				...point(0),
				geometry: {
					type: "LineString",
					coordinates: [
						[0, 0],
						[1, 1],
					],
				},
			});
			queue(0);
			request.mock.calls[3][0](48);
			expect(lines.setData.mock.calls[0][0].features).toMatchObject([
				data.get(0),
			]);
			expect(points.updateData).toHaveBeenLastCalledWith({
				type: "FeatureCollection",
				features: [{ type: "Feature", id: 0, properties: {}, geometry: null }],
			});
			data.delete(1);
			queue(1);
			request.mock.calls[4][0](64);
			expect(points.setData).toHaveBeenLastCalledWith({
				type: "FeatureCollection",
				features: [],
			});
		});

		it("sends only changed features and removed IDs between full refreshes", () => {
			const request = jest
				.spyOn(window, "requestAnimationFrame")
				.mockReturnValue(0);
			const map = createMapboxGLMap();
			const source = {
				loaded: jest.fn(() => true),
				once: jest.fn(),
				setData: jest.fn(),
				updateData: jest.fn(),
			};
			(map.getSource as jest.Mock).mockReturnValue(source);
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
			adapter.register(MockCallbacks());
			const point = (id: number, x = 0): GeoJSONStoreFeatures => ({
				type: "Feature",
				id,
				properties: { mode: "point" },
				geometry: { type: "Point", coordinates: [x, 0] },
			});
			const style = jest.fn(TerraDrawExtend.getDefaultStyling);
			const render = (change: Partial<TerraDrawChanges>) => {
				adapter.render(
					{
						created: [],
						updated: [],
						unchanged: [],
						deletedIds: [],
						...change,
					},
					{ point: style },
				);
				request.mock.calls[request.mock.calls.length - 1][0](0);
			};
			render({ created: Array.from({ length: 1000 }, (_, id) => point(id)) });
			expect(source.setData).toHaveBeenCalledTimes(1);
			style.mockClear();
			render({ updated: [point(1, 5)], deletedIds: [0] });
			expect(style).toHaveBeenCalledTimes(1);
			expect(source.setData).toHaveBeenCalledTimes(1);
			expect(source.updateData).toHaveBeenCalledTimes(1);
			expect(source.updateData.mock.calls[0][0]).toMatchObject({
				type: "FeatureCollection",
				features: [{ id: 0, geometry: null }, point(1, 5)],
			});
			expect(map.addSource).toHaveBeenCalledWith(
				"td-point",
				expect.objectContaining({ dynamic: true }),
			);
			render({});
			expect(source.setData.mock.calls[1][0].features).toHaveLength(999);
			expect(source.setData.mock.calls[1][0].features[0]).toMatchObject(
				point(1, 5),
			);
			source.loaded.mockReturnValue(false);
			render({ updated: [point(1, 6), point(2, 8)] });
			render({ updated: [point(1, 7)] });
			expect(source.once).toHaveBeenCalledTimes(1);
			expect(source.setData).toHaveBeenCalledTimes(2);
			source.once.mock.calls[0][1]();
			expect(source.updateData.mock.calls[1][0].features).toMatchObject([
				point(1, 7),
				point(2, 8),
			]);
			render({ updated: [point(2, 9)] });
			render({ deletedIds: [2] });
			source.once.mock.calls[1][1]();
			expect(source.setData.mock.calls[2][0].features).toHaveLength(998);
			expect(source.setData.mock.calls[2][0].features[1].id).toBe(3);

			render({ updated: [point(1, 10)] });
			adapter.clear();
			source.once.mock.calls[2][1]();
			expect(source.setData.mock.calls[3][0].features).toEqual([]);
			render({ created: [point(1, 10)] });
			adapter.unregister();
			source.once.mock.calls[3][1]();
			expect(source.setData).toHaveBeenCalledTimes(4);
			expect(source.updateData).toHaveBeenCalledTimes(2);
		});

		it("batches direct calls and only restyles dirty features in the affected source", () => {
			const request = jest
				.spyOn(window, "requestAnimationFrame")
				.mockReturnValue(0);
			const map = createMapboxGLMap();
			const setData = jest.fn();
			(map.getSource as jest.Mock).mockReturnValue({ setData });
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
			adapter.register(MockCallbacks());
			const point = (id: number, x: number): GeoJSONStoreFeatures => ({
				type: "Feature",
				id,
				properties: { mode: "point" },
				geometry: { type: "Point", coordinates: [x, 0] },
			});
			const style = jest.fn(TerraDrawExtend.getDefaultStyling);
			const render = (change: Partial<TerraDrawChanges>) =>
				adapter.render(
					{
						created: [],
						updated: [],
						deletedIds: [],
						unchanged: [],
						...change,
					},
					{ point: style },
				);
			const original = point(0, 1);
			render({ created: [original, point(1, 2)] });
			render({ updated: [point(1, 3)] });
			render({ created: [point(2, 4)] });
			render({ updated: [point(2, 5)] });
			render({ deletedIds: [2] });
			expect(request).toHaveBeenCalledTimes(1);
			request.mock.calls[0][0](0);
			expect(style).toHaveBeenCalledTimes(2);
			expect(original.properties).toEqual({ mode: "point" });
			expect(setData).toHaveBeenCalledTimes(1);
			expect(setData.mock.calls[0][0].features).toMatchObject([
				original,
				point(1, 3),
			]);

			style.mockClear();
			render({ updated: [point(1, 4)] });
			render({ updated: [point(1, 5)] });
			request.mock.calls[1][0](16);
			expect(style).toHaveBeenCalledTimes(1);
			expect(setData).toHaveBeenCalledTimes(2);
			expect(setData.mock.calls[1][0].features).toMatchObject([
				original,
				point(1, 5),
			]);

			render({ deletedIds: [0] });
			request.mock.calls[2][0](32);
			expect(style).toHaveBeenCalledTimes(1);
			expect(setData).toHaveBeenCalledTimes(3);
			expect(setData.mock.calls[2][0].features).toMatchObject([point(1, 5)]);

			render({ updated: [point(1, 9)], unchanged: [point(3, 8)] });
			request.mock.calls[3][0](48);
			expect(setData.mock.calls[3][0].features).toMatchObject([
				point(1, 9),
				point(3, 8),
			]);
		});

		it("discards pending and cached features across unregister and register", () => {
			const request = jest
				.spyOn(window, "requestAnimationFrame")
				.mockReturnValue(0);
			const map = createMapboxGLMap();
			const setData = jest.fn();
			(map.getSource as jest.Mock).mockReturnValue({ setData });
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
			const render = (id: number) =>
				adapter.render(
					{
						created: [
							{
								id,
								type: "Feature",
								properties: { mode: "point" },
								geometry: { type: "Point", coordinates: [id, 0] },
							},
						],
						updated: [],
						unchanged: [],
						deletedIds: [],
					},
					{ point: TerraDrawExtend.getDefaultStyling },
				);

			adapter.register(MockCallbacks());
			render(1);
			request.mock.calls[0][0](0);
			render(2);
			adapter.unregister();
			adapter.register(MockCallbacks());
			setData.mockClear();
			render(3);
			request.mock.calls[1][0](16);
			expect(setData).not.toHaveBeenCalled();
			request.mock.calls[2][0](32);
			expect(setData.mock.calls[0][0].features).toMatchObject([{ id: 3 }]);
		});

		it("does not republish a frame cleared during styling", () => {
			const request = jest
				.spyOn(window, "requestAnimationFrame")
				.mockReturnValue(0);
			const map = createMapboxGLMap();
			const setData = jest.fn();
			(map.getSource as jest.Mock).mockReturnValue({ setData });
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
			adapter.register(MockCallbacks());
			adapter.render(
				{
					created: [
						{
							id: 1,
							type: "Feature",
							properties: { mode: "point" },
							geometry: { type: "Point", coordinates: [1, 0] },
						},
					],
					updated: [],
					unchanged: [],
					deletedIds: [],
				},
				{
					point: () => {
						adapter.clear();
						return TerraDrawExtend.getDefaultStyling();
					},
				},
			);
			request.mock.calls[0][0](0);
			expect(setData).toHaveBeenCalledTimes(3);
			for (const [collection] of setData.mock.calls) {
				expect(collection.features).toEqual([]);
			}
		});

		it("creates layers and sources with no data passed", () => {
			jest.spyOn(window, "requestAnimationFrame");

			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			adapter.register(MockCallbacks());

			adapter.render(
				{
					created: [],
					updated: [],
					unchanged: [],
					deletedIds: [],
				},
				{
					test: () => ({}) as unknown as TerraDrawAdapterStyling,
				},
			);

			const rAFCallback = (requestAnimationFrame as jest.Mock).mock.calls[0][0];

			rAFCallback();

			expect(map.addSource).toHaveBeenCalledTimes(3);
			expect(map.addLayer).toHaveBeenCalledTimes(5);
		});

		it("updates layers and sources when data is passed", () => {
			jest.spyOn(window, "requestAnimationFrame");

			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			expect(map.addSource).toHaveBeenCalledTimes(0);
			expect(map.addLayer).toHaveBeenCalledTimes(0);

			adapter.register(MockCallbacks());

			expect(map.addSource).toHaveBeenCalledTimes(3);
			expect(map.addLayer).toHaveBeenCalledTimes(5);

			adapter.render(
				{
					created: [],
					updated: [],
					unchanged: [],
					deletedIds: [],
				},
				{
					test: () => ({}) as unknown as TerraDrawAdapterStyling,
				},
			);

			let rAFCallback = (requestAnimationFrame as jest.Mock).mock.calls[0][0];

			rAFCallback();

			expect(map.addSource).toHaveBeenCalledTimes(3);
			expect(map.addLayer).toHaveBeenCalledTimes(5);

			adapter.render(
				{
					created: [
						{
							id: "1",
							type: "Feature",
							geometry: {
								type: "Point",
								coordinates: [1, 1],
							},
							properties: {
								mode: "point",
							},
						},
						{
							id: "2",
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
							id: "3",
							type: "Feature",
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
					],
					updated: [],
					unchanged: [],
					deletedIds: [],
				},
				{
					point: () => ({}) as TerraDrawAdapterStyling,
					linestring: () => ({}) as TerraDrawAdapterStyling,
					polygon: () => ({}) as TerraDrawAdapterStyling,
				},
			);

			rAFCallback = (requestAnimationFrame as jest.Mock).mock.calls[1][0];

			rAFCallback();

			expect(map.getSource).toHaveBeenCalledTimes(6);

			adapter.render(
				{
					created: [],
					updated: [],
					unchanged: [],
					deletedIds: ["3"],
				},
				{
					point: () => ({}) as TerraDrawAdapterStyling,
					linestring: () => ({}) as TerraDrawAdapterStyling,
					polygon: () => ({}) as TerraDrawAdapterStyling,
				},
			);

			rAFCallback = (requestAnimationFrame as jest.Mock).mock.calls[2][0];

			rAFCallback();

			// Only the polygon source changed
			expect(map.getSource).toHaveBeenCalledTimes(7);
		});
	});

	describe("getCoordinatePrecision", () => {
		it("returns the default coordinate precision of 9", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			adapter.register(MockCallbacks());

			expect(adapter.getCoordinatePrecision()).toBe(9);
		});

		it("returns the set coordinate precision of 6", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
				coordinatePrecision: 6,
			});

			adapter.register(MockCallbacks());

			expect(adapter.getCoordinatePrecision()).toBe(6);
		});
	});

	describe("register and unregister", () => {
		it("can stop after a style replacement removes the draw layers and sources", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
			adapter.register(MockCallbacks());
			(map.getLayer as jest.Mock).mockReturnValue(undefined);
			(map.getSource as jest.Mock).mockReturnValue(undefined);
			adapter.unregister();
			expect(map.removeLayer).not.toHaveBeenCalled();
			expect(map.removeSource).not.toHaveBeenCalled();
		});

		it("keeps all five layers in draw order below the requested layer", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
				prefixId: "draw",
				renderBelowLayerId: "labels",
			});
			adapter.register(MockCallbacks());
			expect((map.moveLayer as jest.Mock).mock.calls).toEqual([
				["draw-point-marker", "labels"],
				["draw-point", "draw-point-marker"],
				["draw-linestring", "draw-point"],
				["draw-polygon-outline", "draw-linestring"],
				["draw-polygon", "draw-polygon-outline"],
			]);
			adapter.unregister();
			adapter.unregister();
			expect(map.removeLayer).toHaveBeenCalledTimes(5);
		});

		it("preserves disabled double-click zoom across mode switches", () => {
			const map = createMapboxGLMap();
			(map.doubleClickZoom!.isEnabled as jest.Mock).mockReturnValue(false);
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});
			adapter.setDoubleClickToZoom(false);
			adapter.setDoubleClickToZoom(true);
			expect(map.doubleClickZoom!.enable).not.toHaveBeenCalled();
		});

		it("keeps marker images per feature and ignores a late load after unregister", () => {
			const request = jest
				.spyOn(window, "requestAnimationFrame")
				.mockReturnValue(0);
			const images: HTMLImageElement[] = [];
			jest.spyOn(window, "Image").mockImplementation(() => {
				const image = document.createElement("img");
				images.push(image);
				return image;
			});
			const getImageData = jest.fn(() => ({}));
			jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
				drawImage: jest.fn(),
				getImageData,
			} as unknown as CanvasRenderingContext2D);
			const setData = jest.fn();
			const map = Object.assign(createMapboxGLMap(), {
				hasImage: jest.fn((id: string) => id === "draw-marker-0"),
				addImage: jest.fn(),
				removeImage: jest.fn(),
				setLayoutProperty: jest.fn(),
				getSource: jest.fn(() => ({ setData })),
			});
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as unknown as mapboxgl.Map,
				prefixId: "draw",
			});
			adapter.register(MockCallbacks());
			adapter.render(
				{
					created: [0, 1, 2, 3].map((id) => ({
						type: "Feature",
						id,
						geometry: { type: "Point", coordinates: [id, 1] },
						properties: { mode: "point" },
					})),
					updated: [],
					deletedIds: [],
					unchanged: [],
				},
				{
					point: (feature) => ({
						...TerraDrawExtend.getDefaultStyling(),
						markerUrl: feature.id === 3 ? "b" : "a",
						markerWidth: feature.id === 2 ? 30 : 20,
						markerHeight: 10,
					}),
				},
			);
			request.mock.calls[0][0](0);
			expect(images).toHaveLength(3);
			const features = setData.mock.calls[0][0].features;
			expect(
				features.map((f: GeoJSONStoreFeatures) => f.properties.markerId),
			).toEqual([
				"draw-marker-1",
				"draw-marker-1",
				"draw-marker-2",
				"draw-marker-3",
			]);
			images[1].dispatchEvent(new Event("load"));
			images[0].dispatchEvent(new Event("error"));
			adapter.render(
				{
					created: [],
					updated: [
						{
							id: 0,
							type: "Feature",
							geometry: { type: "Point", coordinates: [0, 2] },
							properties: { mode: "point" },
						},
					],
					unchanged: [],
					deletedIds: [],
				},
				{
					point: () => ({
						...TerraDrawExtend.getDefaultStyling(),
						markerUrl: "a",
						markerWidth: 20,
						markerHeight: 10,
					}),
				},
			);
			request.mock.calls[1][0](16);
			expect(images).toHaveLength(4);
			expect(setData.mock.calls[1][0].features[0].properties.markerId).toBe(
				"draw-marker-1",
			);
			images[3].dispatchEvent(new Event("load"));
			expect(getImageData.mock.calls).toEqual([
				[0, 0, 30, 10],
				[0, 0, 20, 10],
			]);
			expect(map.setLayoutProperty).not.toHaveBeenCalled();
			map.hasImage.mockImplementation((id) => id !== "draw-marker-3");
			adapter.unregister();
			images[2].dispatchEvent(new Event("load"));
			expect(map.addImage).toHaveBeenCalledTimes(2);
			expect(map.removeImage.mock.calls).toEqual([
				["draw-marker-1"],
				["draw-marker-2"],
			]);
		});

		it("can register then unregister successfully", () => {
			jest.spyOn(window, "requestAnimationFrame");

			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
			});

			adapter.register(MockCallbacks());

			adapter.render(
				{
					created: [],
					updated: [],
					unchanged: [],
					deletedIds: [],
				},
				{
					test: () => ({}) as unknown as TerraDrawAdapterStyling,
				},
			);

			const rAFCallback = (requestAnimationFrame as jest.Mock).mock.calls[0][0];

			rAFCallback();

			adapter.unregister();

			// Clears any set data
			expect(map.removeLayer).toHaveBeenCalledTimes(5);
			expect(map.removeSource).toHaveBeenCalledTimes(3);
		});

		it("reorders layers if renderBelowLayerId is set so that the polygon outline is above the polygon fill", () => {
			const map = createMapboxGLMap();
			const adapter = new TerraDrawMapboxGLAdapter({
				map: map as mapboxgl.Map,
				renderBelowLayerId: "mock-layer",
			});

			expect(map.moveLayer).toHaveBeenCalledTimes(0);

			adapter.register(MockCallbacks());

			expect((map.moveLayer as jest.Mock).mock.calls).toEqual([
				["td-point-marker", "mock-layer"],
				["td-point", "td-point-marker"],
				["td-linestring", "td-point"],
				["td-polygon-outline", "td-linestring"],
				["td-polygon", "td-polygon-outline"],
			]);
		});
	});
});
