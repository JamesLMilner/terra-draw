/**
 * @module terra-draw-mapbox-gl-adapter
 */
import {
	TerraDrawChanges,
	SetCursor,
	TerraDrawStylingFunction,
	TerraDrawExtend,
	GeoJSONStoreGeometries,
	type GeoJSONStoreFeatures,
} from "terra-draw";

import { Feature, LineString, Point, Polygon } from "geojson";
import {
	CircleLayerSpecification,
	FillLayerSpecification,
	type Map as MapboxMap,
	LineLayerSpecification,
	GeoJSONSource,
	PointLike,
} from "mapbox-gl";

export class TerraDrawMapboxGLAdapter
	extends TerraDrawExtend.TerraDrawBaseAdapter
{
	constructor(
		config: {
			map: MapboxMap;
			renderBelowLayerId?: string;
			prefixId?: string;
		} & TerraDrawExtend.BaseAdapterConfig,
	) {
		super(config);
		this._map = config.map;
		this._container = this._map.getContainer();

		// We want to respect the initial map settings
		this._initialDragRotate = this._map.dragRotate.isEnabled();
		this._initialDragPan = this._map.dragPan.isEnabled();
		this._renderBeforeLayerId = config.renderBelowLayerId;
		this._prefixId = config.prefixId || "td";
		this.markers = new GLMarkerImages(this._map, this._prefixId);
		this._initialDoubleClickZoom = this._map.doubleClickZoom.isEnabled();
	}

	private _renderBeforeLayerId: string | undefined;
	private _prefixId: string;
	private markers: GLMarkerImages;
	private _initialDoubleClickZoom: boolean;
	private _initialDragPan: boolean;
	private _initialDragRotate: boolean;
	private pending?: PendingFrame;
	private rendered = new RenderState();
	private _map: MapboxMap;
	private _container: HTMLElement;

	private toGlDashArrayFromPixels(
		dash: [number, number] | undefined,
		lineWidth: number,
	): [number, number] | null {
		if (!dash) {
			return null;
		}

		const [onPx, offPx] = dash;
		if (
			!Number.isFinite(onPx) ||
			!Number.isFinite(offPx) ||
			onPx < 0 ||
			offPx < 0
		) {
			return null;
		}

		const width = Math.max(0.0001, lineWidth);
		return [onPx / width, offPx / width];
	}

	private _addGeoJSONSource(id: string, features: Feature[]) {
		const source = {
			type: "geojson",
			data: {
				type: "FeatureCollection",
				features: features,
			},
			tolerance: 0,
			dynamic: true,
		} as const;
		this._map.addSource(id, source);
	}

	private _addFillLayer(id: string) {
		return this._map.addLayer({
			id,
			source: id,
			type: "fill",
			layout: {
				"fill-sort-key": ["get", "zIndex"],
			},
			// No need for filters as style is driven by properties
			paint: {
				"fill-color": ["get", "polygonFillColor"],
				"fill-opacity": ["get", "polygonFillOpacity"],
			},
		} as FillLayerSpecification);
	}

	private _addFillOutlineLayer(id: string) {
		const layer = this._map.addLayer({
			id: id + "-outline",
			source: id,
			type: "line",
			layout: {
				"line-sort-key": ["get", "zIndex"],
			},
			// No need for filters as style is driven by properties
			paint: {
				"line-width": ["get", "polygonOutlineWidth"],
				"line-color": ["get", "polygonOutlineColor"],
				"line-opacity": ["get", "polygonOutlineOpacity"],
			},
		} as LineLayerSpecification);

		return layer;
	}

	private _addLineLayer(id: string) {
		const paint: { "line-dasharray"?: any[] } = {};

		paint["line-dasharray"] = [
			"coalesce",
			["get", "lineStringDash"],
			["literal", []],
		];

		const layer = this._map.addLayer({
			id,
			source: id,
			type: "line",
			layout: {
				"line-sort-key": ["get", "zIndex"],
			},
			// No need for filters as style is driven by properties
			paint: {
				...paint,
				"line-width": ["get", "lineStringWidth"],
				"line-color": ["get", "lineStringColor"],
				"line-opacity": ["get", "lineStringOpacity"],
			},
		} as LineLayerSpecification);

		return layer;
	}

	private _addPointLayer(id: string) {
		const layer = this._map.addLayer({
			id,
			source: id,
			type: "circle",
			layout: {
				"circle-sort-key": ["get", "zIndex"],
			},
			// No need for filters as style is driven by properties
			paint: {
				"circle-stroke-color": ["get", "pointOutlineColor"],
				"circle-stroke-width": ["get", "pointOutlineWidth"],
				"circle-stroke-opacity": ["get", "pointOutlineOpacity"],
				"circle-radius": ["get", "pointWidth"],
				"circle-color": ["get", "pointColor"],
				"circle-opacity": ["get", "pointOpacity"],
			},
		} as CircleLayerSpecification);

		return layer;
	}

	private _addMarkerLayer(id: string) {
		const layer = this._map.addLayer({
			id: id + "-marker",
			source: id,
			type: "symbol",
			filter: ["has", "markerId"],
			layout: {
				"icon-image": ["get", "markerId"],
				"icon-anchor": ["get", "markerAnchor"],
				"icon-allow-overlap": true,
			},
		});

		return layer;
	}

	private _addLayer(
		id: string,
		featureType: "Point" | "LineString" | "Polygon",
	) {
		if (featureType === "Point") {
			this._addPointLayer(id);
			this._addMarkerLayer(id);
		}
		if (featureType === "LineString") {
			this._addLineLayer(id);
		}
		if (featureType === "Polygon") {
			this._addFillLayer(id);
			this._addFillOutlineLayer(id);
		}
	}

	private _addGeoJSONLayer<T extends GeoJSONStoreGeometries>(
		featureType: Feature<T>["geometry"]["type"],
		features: Feature<T>[],
	) {
		const id = `${this._prefixId}-${featureType.toLowerCase()}`;
		this._addGeoJSONSource(id, features);
		this._addLayer(id, featureType);

		return id;
	}

	private pendingSources = new WeakMap<
		GeoJSONSource,
		{
			features: Iterable<Feature>;
			updates?: Map<Feature["id"], Feature>;
		}
	>();

	private _setGeoJSONLayerData(
		type: GeoJSONStoreGeometries["type"],
		features: Iterable<Feature>,
		diff?: SourceChanges,
	) {
		const id = `${this._prefixId}-${type.toLowerCase()}`;
		const source = this._map.getSource(id) as GeoJSONSource | undefined;
		// Replacing the map style can remove our sources before draw.stop().
		if (!source) return;
		// Mapbox 3.9 coalesces writes using the in-flight operation's mode.
		// Queue the latest edit per ID until that write completes. A clear,
		// restyle or deletion supersedes the queue with the live collection.
		let pending = this.pendingSources.get(source);
		if (
			pending ||
			(typeof source.updateData === "function" && !source.loaded())
		) {
			if (!pending) {
				pending = { features, updates: new Map() };
				this.pendingSources.set(source, pending);
				source.once("data", () => {
					const latest = this.pendingSources.get(source);
					this.pendingSources.delete(source);
					if (!latest || this._map.getSource(id) !== source) return;
					if (latest.updates) {
						source.updateData({
							type: "FeatureCollection",
							features: Array.from(latest.updates.values()),
						});
					} else {
						source.setData({
							type: "FeatureCollection",
							features: Array.from(latest.features),
						});
					}
				});
			}
			pending.features = features;
			if (!diff || diff.remove.length) {
				pending.updates = undefined;
			} else if (pending.updates) {
				for (const feature of diff.add)
					pending.updates.set(feature.id, feature);
			}
			return;
		}
		if (diff && source.updateData) {
			source.updateData({
				type: "FeatureCollection",
				// Mapbox uses null geometry for deletion, which its GeoJSON types omit.
				features: [
					...diff.remove.map((id) => ({
						type: "Feature" as const,
						id,
						geometry: null,
						properties: {},
					})),
					...diff.add,
				] as Feature[],
			});
			return;
		}
		source.setData({
			type: "FeatureCollection",
			features: Array.from(features),
		});
	}

	/**
	 * Returns the longitude and latitude coordinates from a given PointerEvent on the map.
	 * @param event The PointerEvent or MouseEvent  containing the screen coordinates of the pointer.
	 * @returns An object with 'lng' and 'lat' properties representing the longitude and latitude, or null if the conversion is not possible.
	 */
	public getLngLatFromEvent(event: PointerEvent | MouseEvent) {
		const { left, top } = this._container.getBoundingClientRect();
		const x = event.clientX - left;
		const y = event.clientY - top;

		return this.unproject(x, y);
	}

	/**
	 *Retrieves the HTML element of the Mapbox element that handles interaction events
	 * @returns The HTMLElement representing the map container.
	 */
	public getMapEventElement() {
		return this._map.getCanvas();
	}

	/**
	 * Enables or disables the draggable functionality of the map.
	 * @param enabled Set to true to enable map dragging, or false to disable it.
	 */
	public setDraggability(enabled: boolean) {
		if (enabled) {
			// Mapbox GL has both drag rotation and drag panning interactions
			// hence having to enable/disable both
			if (this._initialDragRotate) {
				this._map.dragRotate.enable();
			}
			if (this._initialDragPan) {
				this._map.dragPan.enable();
			}
		} else {
			if (this._initialDragRotate) {
				this._map.dragRotate.disable();
			}
			if (this._initialDragPan) {
				this._map.dragPan.disable();
			}
		}
	}

	/**
	 * Converts longitude and latitude coordinates to pixel coordinates in the map container.
	 * @param lng The longitude coordinate to project.
	 * @param lat The latitude coordinate to project.
	 * @returns An object with 'x' and 'y' properties representing the pixel coordinates within the map container.
	 */
	public project(lng: number, lat: number) {
		const { x, y } = this._map.project({ lng, lat });
		return { x, y };
	}

	/**
	 * Converts pixel coordinates in the map container to longitude and latitude coordinates.
	 * @param x The x-coordinate in the map container to unproject.
	 * @param y The y-coordinate in the map container to unproject.
	 * @returns An object with 'lng' and 'lat' properties representing the longitude and latitude coordinates.
	 */
	public unproject(x: number, y: number) {
		const { lng, lat } = this._map.unproject({ x, y } as PointLike);
		return { lng, lat };
	}

	/**
	 * Sets the cursor style for the map container.
	 * @param cursor The CSS cursor style to apply, or 'unset' to remove any previously applied cursor style.
	 */
	public setCursor(cursor: Parameters<SetCursor>[0]) {
		const canvas = this._map.getCanvas();
		if (cursor === "unset") {
			canvas.style.removeProperty("cursor");
		} else {
			canvas.style.cursor = cursor;
		}
	}

	/**
	 * Enables or disables the double-click to zoom functionality on the map.
	 * @param enabled Set to true to enable double-click to zoom, or false to disable it.
	 */
	public setDoubleClickToZoom(enabled: boolean) {
		if (!this._initialDoubleClickZoom) return;
		if (enabled) {
			this._map.doubleClickZoom.enable();
		} else {
			this._map.doubleClickZoom.disable();
		}
	}

	// Resolve store IDs at paint time, once per feature even during a drag.
	public renderFromStore({
		ids,
		store,
		restyle,
		getStyles,
	}: {
		ids: FeatureId[];
		store: RenderStore;
		restyle: boolean;
		getStyles: () => TerraDrawStylingFunction;
	}) {
		const frame = this.schedule(getStyles);
		frame.store = store;
		frame.restyle ||= restyle;
		for (const id of ids) frame.edits.set(id, undefined);
	}

	public render(changes: TerraDrawChanges, styling: TerraDrawStylingFunction) {
		const frame = this.schedule(() => styling);
		const { created, updated, deletedIds, unchanged } = changes;
		frame.restyle ||= !created.length && !updated.length && !deletedIds.length;
		for (const id of deletedIds) frame.edits.set(id, null);
		for (const feature of updated) {
			if (feature.id !== undefined && frame.edits.get(feature.id) !== null) {
				frame.edits.set(feature.id, feature);
			}
		}
		for (const feature of created) {
			if (feature.id !== undefined) frame.edits.set(feature.id, feature);
		}
		// Partial direct renders can seed features the adapter has never seen.
		for (const feature of unchanged) {
			if (feature.id === undefined) continue;
			frame.seeds ??= new Map();
			frame.seeds.set(feature.id, feature);
		}
	}

	private schedule(getStyles: () => TerraDrawStylingFunction) {
		if (this.pending) {
			this.pending.getStyles = getStyles;
			return this.pending;
		}
		const frame = new PendingFrame(getStyles);
		this.pending = frame;
		frame.id = requestAnimationFrame(() => {
			if (this.pending !== frame) return;
			// Reentrant calls from styling or map callbacks belong to the next frame.
			this.pending = undefined;
			this.renderFrame(frame);
		});
		return frame;
	}

	private renderFrame(frame: PendingFrame) {
		const state = this.rendered;
		const { edits, store, seeds, restyle } = frame;
		if (restyle) {
			state.raw.forEach((feature, id) => {
				if (!edits.has(id)) edits.set(id, feature);
			});
		}
		seeds?.forEach((feature, id) => {
			if (!state.raw.has(id) && !edits.has(id)) edits.set(id, feature);
		});
		const retry = state.dirty.size > 0;
		const styling = frame.getStyles();
		for (const [id, snapshot] of edits) {
			if (this.rendered !== state) return;
			let raw = snapshot;
			if (raw === undefined && store?.has(id)) {
				if (this.rendered !== state) return;
				raw = store.copy(id);
				if (this.rendered !== state) return;
			}
			const previous = state.raw.get(id)?.geometry.type;
			if (!raw) {
				if (previous) state.remove(id, previous);
				continue;
			}
			const type = raw.geometry.type;
			const feature = { ...raw, properties: { ...raw.properties } };
			this.styleFeature(feature, styling);
			if (previous && previous !== type) state.remove(id, previous);
			state.raw.set(id, raw);
			state.sources[type].set(id, feature);
			state.changesFor(type).add.push(feature);
		}
		if (restyle && !state.dirty.size) {
			for (const type of geometryTypes) state.changesFor(type);
		}
		for (const [type, diff] of state.dirty) {
			if (this.rendered !== state) return;
			const source = state.sources[type];
			// A failed write can leave the map partially updated. Retry from the cache.
			const full = retry || restyle || source.size === diff.add.length;
			this._setGeoJSONLayerData(type, source.values(), full ? undefined : diff);
			state.dirty.delete(type);
		}
	}

	private styleFeature(
		feature: GeoJSONStoreFeatures,
		styling: TerraDrawStylingFunction,
	) {
		const { properties } = feature;
		const mode = properties.mode as string;
		const styles = styling[mode](feature);

		// Set the zIndex property for the feature regardless of geometry type
		// NOTE: Render ordering is predominately controlled by the layer order.
		// In this instance we are only controlling the zIndex order in relation to the layer itself. Since we have a
		// layer for each geometry type, the zIndex is only used to control the order of features within that layer.
		// Long term we need to consider how to handle zIndex ordering across multiple geometry types.
		properties.zIndex = styles.zIndex;

		if (feature.geometry.type === "Point") {
			const pointOpacity = (styles as { pointOpacity?: number }).pointOpacity;
			const pointOutlineOpacity = (styles as { pointOutlineOpacity?: number })
				.pointOutlineOpacity;

			properties.pointColor = styles.pointColor;
			properties.pointOutlineColor = styles.pointOutlineColor;
			properties.pointOutlineWidth = styles.pointOutlineWidth;
			properties.pointOutlineOpacity =
				pointOutlineOpacity === undefined ? 1 : pointOutlineOpacity;
			properties.pointWidth = styles.pointWidth;
			properties.pointOpacity = pointOpacity === undefined ? 1 : pointOpacity;
			// Backwards compatible read: older Terra Draw versions will not have this field in the interface
			const markerAnchor = (styles as { markerAnchor?: string }).markerAnchor;
			properties.markerAnchor = markerAnchor ?? "bottom";

			const { markerUrl, markerWidth, markerHeight } = styles;
			if (markerUrl && markerWidth && markerHeight) {
				properties.markerId = this.markers.get(
					markerUrl,
					markerWidth,
					markerHeight,
				);
				properties.pointWidth = 0;
				properties.pointOutlineWidth = 0;
			}
		} else if (feature.geometry.type === "LineString") {
			properties.lineStringDash = this.toGlDashArrayFromPixels(
				// Backwards compatible read: pre Terra Draw v1.24.0 will not have this field in the interface
				(styles as { lineStringDash?: [number, number] }).lineStringDash,
				styles.lineStringWidth,
			);

			properties.lineStringColor = styles.lineStringColor;
			properties.lineStringWidth = styles.lineStringWidth;
			// Backwards compatible read: pre Terra Draw v1.24.0 will not have this field in the interface
			const lineStringOpacity = (styles as { lineStringOpacity?: number })
				.lineStringOpacity;
			properties.lineStringOpacity =
				lineStringOpacity === undefined ? 1 : lineStringOpacity;
		} else if (feature.geometry.type === "Polygon") {
			const polygonOutlineOpacity = (
				styles as { polygonOutlineOpacity?: number }
			).polygonOutlineOpacity;

			properties.polygonFillColor = styles.polygonFillColor;
			properties.polygonFillOpacity = styles.polygonFillOpacity;
			properties.polygonOutlineOpacity =
				polygonOutlineOpacity === undefined ? 1 : polygonOutlineOpacity;
			properties.polygonOutlineColor = styles.polygonOutlineColor;
			properties.polygonOutlineWidth = styles.polygonOutlineWidth;
		}
	}

	public clear() {
		try {
			this._currentModeCallbacks?.onClear();
		} finally {
			if (this.pending) cancelAnimationFrame(this.pending.id);
			this.pending = undefined;
			this.rendered = new RenderState();
			if (this._currentModeCallbacks) {
				for (const type of geometryTypes) this._setGeoJSONLayerData(type, []);
			}
		}
	}

	public getCoordinatePrecision(): number {
		return super.getCoordinatePrecision();
	}

	public unregister(): void {
		if (!this._currentModeCallbacks) return;
		super.unregister();
		this.pendingSources = new WeakMap();

		for (const suffix of [
			"point",
			"point-marker",
			"linestring",
			"polygon",
			"polygon-outline",
		]) {
			const id = `${this._prefixId}-${suffix}`;
			if (this._map.getLayer(id)) this._map.removeLayer(id);
		}
		for (const suffix of ["point", "linestring", "polygon"]) {
			const id = `${this._prefixId}-${suffix}`;
			if (this._map.getSource(id)) this._map.removeSource(id);
		}
		this.markers.clear();
	}

	public register(callbacks: TerraDrawExtend.TerraDrawCallbacks) {
		super.register(callbacks);

		const polygonStringId = this._addGeoJSONLayer<Polygon>(
			"Polygon",
			[] as Feature<Polygon>[],
		);

		const lineStringId = this._addGeoJSONLayer<LineString>(
			"LineString",
			[] as Feature<LineString>[],
		);

		const pointId = this._addGeoJSONLayer<Point>(
			"Point",
			[] as Feature<Point>[],
		);

		if (this._renderBeforeLayerId) {
			this._map.moveLayer(`${pointId}-marker`, this._renderBeforeLayerId);
			this._map.moveLayer(pointId, `${pointId}-marker`);
			this._map.moveLayer(lineStringId, pointId);
			this._map.moveLayer(polygonStringId + "-outline", lineStringId);
			this._map.moveLayer(polygonStringId, `${polygonStringId}-outline`);
		}

		if (this._currentModeCallbacks?.onReady) {
			this._currentModeCallbacks.onReady();
		}
	}
}

type FeatureId = TerraDrawExtend.FeatureId;
type RenderStore = Pick<
	TerraDrawExtend.GeoJSONStore<undefined>,
	"has" | "copy"
>;
type GeometryType = GeoJSONStoreGeometries["type"];
const geometryTypes: GeometryType[] = ["Point", "LineString", "Polygon"];
type SourceChanges = { add: GeoJSONStoreFeatures[]; remove: FeatureId[] };

class PendingFrame {
	id!: number;
	restyle = false;
	store?: RenderStore;
	// undefined means read from the store, null means an explicit deletion.
	edits = new Map<FeatureId, GeoJSONStoreFeatures | null | undefined>();
	seeds?: Map<FeatureId, GeoJSONStoreFeatures>;
	constructor(public getStyles: () => TerraDrawStylingFunction) {}
}

class RenderState {
	// Keep the original properties for restyles and styled copies for full writes.
	raw = new Map<FeatureId, GeoJSONStoreFeatures>();
	sources = {
		Point: new Map<FeatureId, GeoJSONStoreFeatures>(),
		LineString: new Map<FeatureId, GeoJSONStoreFeatures>(),
		Polygon: new Map<FeatureId, GeoJSONStoreFeatures>(),
	};
	dirty = new Map<GeometryType, SourceChanges>();

	remove(id: FeatureId, type: GeometryType) {
		this.raw.delete(id);
		this.sources[type].delete(id);
		this.changesFor(type).remove.push(id);
	}

	changesFor(type: GeometryType) {
		let diff = this.dirty.get(type);
		if (!diff) {
			diff = { add: [], remove: [] };
			this.dirty.set(type, diff);
		}
		return diff;
	}
}

// Resize once per URL and size without encoding and loading a second image.
class GLMarkerImages {
	private nextId = 0;
	private images = new Map<
		string,
		{ id: string; state: "loading" | "loaded" | "failed" }
	>();

	constructor(
		private map: MapboxMap,
		private prefix: string,
	) {}

	get(url: string, width: number, height: number) {
		const key = `${width}x${height}:${url}`;
		// Retry a failed request under the same ID so existing features recover too.
		let entry = this.images.get(key);
		if (entry && entry.state !== "failed") return entry.id;
		if (!entry) {
			let id: string;
			do {
				id = `${this.prefix}-marker-${this.nextId++}`;
			} while (this.map.hasImage(id));
			entry = { id, state: "loading" };
			this.images.set(key, entry);
		}
		entry.state = "loading";
		const { id } = entry;
		const image = new Image();
		image.crossOrigin = "anonymous";
		image.onerror = () => {
			entry.state = "failed";
		};
		image.onload = () => {
			// A late callback may belong to a previous registration.
			if (this.images.get(key) !== entry || this.map.hasImage(id)) return;
			const canvas = document.createElement("canvas");
			canvas.width = Math.max(1, Math.round(width));
			canvas.height = Math.max(1, Math.round(height));
			const context = canvas.getContext("2d");
			if (!context) {
				entry.state = "failed";
				return;
			}
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
			this.map.addImage(
				id,
				context.getImageData(0, 0, canvas.width, canvas.height),
			);
			entry.state = "loaded";
		};
		image.src = url;
		return id;
	}

	clear() {
		for (const { id, state } of this.images.values()) {
			if (state === "loaded" && this.map.hasImage(id)) this.map.removeImage(id);
		}
		this.images.clear();
	}
}
