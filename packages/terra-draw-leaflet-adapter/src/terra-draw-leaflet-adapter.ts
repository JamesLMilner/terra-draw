/**
 * @module terra-draw-leaflet-adapter
 */
import {
	TerraDrawChanges,
	SetCursor,
	TerraDrawStylingFunction,
	GeoJSONStoreFeatures,
	TerraDrawExtend,
} from "terra-draw";
import { TerraDrawFrameAdapter } from "../../terra-draw-adapter-common/src/frame.adapter";
import type L from "leaflet";

const markerAnchorCoordinates: Record<string, [number, number]> = {
	"top-left": [0, 0],
	top: [0.5, 0],
	"top-right": [1, 0],
	left: [0, 0.5],
	center: [0.5, 0.5],
	right: [1, 0.5],
	"bottom-left": [0, 1],
	bottom: [0.5, 1],
	"bottom-right": [1, 1],
};

function matchesStyle<T extends L.PathOptions>(current: T, style: T) {
	for (const key in style) {
		if (current[key] !== style[key]) {
			return false;
		}
	}
	return true;
}

export class TerraDrawLeafletAdapter extends TerraDrawFrameAdapter {
	constructor(
		config: {
			lib: typeof L;
			map: L.Map;
		} & TerraDrawExtend.BaseAdapterConfig,
	) {
		super(config);

		this._lib = config.lib;
		this._map = config.map;
		this._container = this._map.getContainer();
	}

	private _lib: typeof L;
	private _map: L.Map;
	private _container: HTMLElement;
	private _layers = new Map<TerraDrawExtend.FeatureId, L.GeoJSON>();

	private getPaneId(zIndex: number) {
		const id = String(zIndex);
		// Leaflet caches renderers by pane name for the lifetime of the map.
		if (!this._map.getPane(id)) {
			const pane = this._map.createPane(id);
			pane.style.zIndex = String(600 + zIndex);
		}
		return id;
	}

	/**
	 * Styles a GeoJSON layer based on the styling function
	 * @param styling - The styling function
	 * */
	private styleGeoJSONLayer(styling: TerraDrawStylingFunction) {
		return {
			// Style points - convert markers to circle markers
			pointToLayer: (
				feature: GeoJSONStoreFeatures,
				latlng: L.LatLngExpression,
				existing?: L.CircleMarker,
			) => {
				if (!feature.properties) {
					throw new Error("Feature has no properties");
				}
				if (typeof feature.properties.mode !== "string") {
					throw new Error("Feature mode is not a string");
				}

				const mode = feature.properties.mode;
				const modeStyle = styling[mode];
				const featureStyles = modeStyle(feature);
				const paneId = this.getPaneId(featureStyles.zIndex);

				const markerUrl = featureStyles.markerUrl;
				const markerHeight = featureStyles.markerHeight;
				const markerWidth = featureStyles.markerWidth;

				if (markerUrl && markerHeight && markerWidth) {
					// Backwards compatible read: older Terra Draw versions will not have this field in the interface
					const markerAnchor = (featureStyles as { markerAnchor?: string })
						.markerAnchor;
					const [anchorX, anchorY] =
						markerAnchorCoordinates[markerAnchor ?? "bottom"];

					// If a markerUrl is provided, use a divIcon to render the image
					const image = document.createElement("img");
					image.src = markerUrl;
					image.style.width = `${markerWidth}px`;
					image.style.height = `${markerHeight}px`;
					const icon = this._lib.divIcon({
						className: "",
						html: image,
						iconSize: [markerWidth, markerHeight],
						iconAnchor: [markerWidth * anchorX, markerHeight * anchorY],
					});

					return this._lib.marker(latlng, {
						icon,
						pane: paneId,
						interactive: false, // Removes mouse hover cursor styles
					});
				}

				const pointOutlineOpacity = (
					featureStyles as { pointOutlineOpacity?: number }
				).pointOutlineOpacity;
				const pointOpacity = (featureStyles as { pointOpacity?: number })
					.pointOpacity;

				const styles = {
					radius: featureStyles.pointWidth,
					stroke: featureStyles.pointOutlineWidth || false,
					opacity: pointOutlineOpacity === undefined ? 1 : pointOutlineOpacity,
					color: featureStyles.pointOutlineColor,
					weight: featureStyles.pointOutlineWidth,
					fillOpacity: pointOpacity === undefined ? 1 : pointOpacity,
					fillColor: featureStyles.pointColor,
					pane: paneId,
					interactive: false, // Removes mouse hover cursor styles
				} as L.CircleMarkerOptions;

				// Moving a circle needs only one redraw when its visual style is unchanged.
				if (existing && matchesStyle(existing.options, styles)) {
					existing.feature = feature as GeoJSONStoreFeatures<GeoJSON.Point>;
					existing.setLatLng(latlng);
					existing.bringToFront();
					return existing;
				}
				return this._lib.circleMarker(latlng, styles);
			},

			// Style LineStrings and Polygons
			style: (_feature) => {
				// Circle markers already received their styles in pointToLayer.
				if (!_feature?.properties || _feature.geometry.type === "Point") {
					return {};
				}

				const feature = _feature as GeoJSONStoreFeatures;

				const mode = feature.properties.mode as string;
				const modeStyle = styling[mode];
				const featureStyles = modeStyle(feature);
				const paneId = this.getPaneId(featureStyles.zIndex);

				if (feature.geometry.type === "LineString") {
					// Backwards compatible read: pre Terra Draw v1.24.0 will not have this field in the interface
					const lineStringOpacity = (
						featureStyles as { lineStringOpacity?: number }
					).lineStringOpacity;
					// Backwards compatible read: pre Terra Draw v1.24.0 will not have this field in the interface
					const lineStringDash = (
						featureStyles as {
							lineStringDash?: [number, number];
						}
					).lineStringDash;

					return {
						interactive: false, // Removes mouse hover cursor styles
						color: featureStyles.lineStringColor,
						weight: featureStyles.lineStringWidth,
						pane: paneId,
						opacity: lineStringOpacity === undefined ? 1 : lineStringOpacity,
						dashArray: lineStringDash
							? `${lineStringDash[0]} ${lineStringDash[1]}`
							: undefined,
					};
				} else if (feature.geometry.type === "Polygon") {
					const polygonOutlineOpacity = (
						featureStyles as { polygonOutlineOpacity?: number }
					).polygonOutlineOpacity;

					return {
						interactive: false, // Removes mouse hover cursor styles
						fillOpacity: featureStyles.polygonFillOpacity,
						fillColor: featureStyles.polygonFillColor,
						weight: featureStyles.polygonOutlineWidth,
						stroke: true,
						opacity:
							polygonOutlineOpacity === undefined ? 1 : polygonOutlineOpacity,
						color: featureStyles.polygonOutlineColor,
						pane: paneId,
					};
				}

				return {};
			},
		} satisfies L.GeoJSONOptions;
	}

	/**
	 * Returns the longitude and latitude coordinates from a given PointerEvent on the map.
	 * @param event The PointerEvent or MouseEvent  containing the screen coordinates of the pointer.
	 * @returns An object with 'lng' and 'lat' properties representing the longitude and latitude, or null if the conversion is not possible.
	 */
	public getLngLatFromEvent(event: PointerEvent | MouseEvent) {
		const { containerX: x, containerY: y } =
			this.getMapElementXYPosition(event);

		// x and y are guaranteed to be numeric as they come from getBoundingClientRect
		const point = { x, y } as L.Point;

		const latLng = this._map.containerPointToLatLng(point);
		if (
			latLng.lng === null ||
			isNaN(latLng.lng) ||
			latLng.lat === null ||
			isNaN(latLng.lat)
		) {
			return null;
		}

		return { lng: latLng.lng, lat: latLng.lat };
	}

	/**
	 * Retrieves the HTML element of the Leaflet element that handles interaction events
	 * @returns The HTMLElement representing the map container.
	 */
	public getMapEventElement() {
		return this._container;
	}

	protected isMapPointerUpTarget(target: EventTarget | null) {
		if (super.isMapPointerUpTarget(target)) {
			return true;
		}

		// Interactive layers receive pointer events instead of the map container.
		const { mapPane, popupPane, tooltipPane } = this._map.getPanes();
		return (
			target instanceof Element &&
			mapPane.contains(target) &&
			!popupPane.contains(target) &&
			!tooltipPane.contains(target)
		);
	}

	/**
	 * Enables or disables the draggable functionality of the map.
	 * @param enabled Set to true to enable map dragging, or false to disable it.
	 */
	public setDraggability(enabled: boolean) {
		if (enabled) {
			this._map.dragging.enable();
		} else {
			this._map.dragging.disable();
		}
	}

	/**
	 * Converts longitude and latitude coordinates to pixel coordinates in the map container.
	 * @param lng The longitude coordinate to project.
	 * @param lat The latitude coordinate to project.
	 * @returns An object with 'x' and 'y' properties representing the pixel coordinates within the map container.
	 */
	public project(lng: number, lat: number) {
		const { x, y } = this._map.latLngToContainerPoint({ lng, lat });
		return { x, y };
	}

	/**
	 * Converts pixel coordinates in the map container to longitude and latitude coordinates.
	 * @param x The x-coordinate in the map container to unproject.
	 * @param y The y-coordinate in the map container to unproject.
	 * @returns An object with 'lng' and 'lat' properties representing the longitude and latitude coordinates.
	 */
	public unproject(x: number, y: number) {
		const { lng, lat } = this._map.containerPointToLatLng({
			x,
			y,
		} as L.PointExpression);
		return { lng, lat };
	}

	/**
	 * Sets the cursor style for the map container.
	 * @param cursor The CSS cursor style to apply, or 'unset' to remove any previously applied cursor style.
	 */
	public setCursor(cursor: Parameters<SetCursor>[0]) {
		if (cursor === "unset") {
			this.getMapEventElement().style.removeProperty("cursor");
		} else {
			this.getMapEventElement().style.cursor = cursor;
		}
	}

	/**
	 * Enables or disables the double-click to zoom functionality on the map.
	 * @param enabled Set to true to enable double-click to zoom, or false to disable it.
	 */
	public setDoubleClickToZoom(enabled: boolean) {
		if (enabled) {
			this._map.doubleClickZoom.enable();
		} else {
			this._map.doubleClickZoom.disable();
		}
	}

	private updatePath(
		path: L.Layer,
		feature: GeoJSONStoreFeatures,
		style: L.PathOptions,
		updateGeometry: boolean,
	) {
		const geometry = feature.geometry;
		// A caller can mutate the original feature. Check the actual Leaflet layer.
		// Polygons inherit from Polyline and paths are bound to their original pane.
		if (
			!(path instanceof this._lib.Polyline) ||
			path instanceof this._lib.Polygon !== (geometry.type === "Polygon") ||
			path.options.pane !== style.pane
		) {
			return false;
		}

		path.feature = feature;
		if (updateGeometry) {
			path.setLatLngs(
				this._lib.GeoJSON.coordsToLatLngs(
					geometry.coordinates,
					geometry.type === "Polygon" ? 1 : 0,
				),
			);
		}
		if (!matchesStyle(path.options, style)) {
			path.setStyle(style);
		}
		// Preserve the stacking order of removing and re-adding the path.
		path.bringToFront();
		return true;
	}

	/**
	 * Renders GeoJSON features on the map using the provided styling configuration.
	 * @param changes An object containing arrays of created, updated, and unchanged features to render.
	 * @param styling An object mapping draw modes to feature styling functions
	 */
	protected renderFrame(
		changes: TerraDrawChanges,
		styling: TerraDrawStylingFunction,
	) {
		// Leaflet events can synchronously clear or stop the draw instance.
		// clear() replaces the registry, invalidating this frame.
		const layers = this._layers;
		for (const id of changes.deletedIds) {
			const layer = layers.get(id);
			if (layer) {
				layers.delete(id);
				this._map.removeLayer(layer);
			}
		}
		const options = this.styleGeoJSONLayer(styling);
		for (const group of [changes.created, changes.updated, changes.unchanged]) {
			for (const feature of group) {
				if (layers !== this._layers) {
					return;
				}
				const id = feature.id as TerraDrawExtend.FeatureId;
				const existing = layers.get(id);
				const child = existing?.getLayers?.()[0];
				// Applications can remove either the group or its child via Leaflet.
				const attached =
					existing &&
					child &&
					this._map.hasLayer(existing) &&
					this._map.hasLayer(child);
				let layerOptions: L.GeoJSONOptions = options;
				if (attached && feature.geometry.type === "Point") {
					if (child instanceof this._lib.CircleMarker) {
						const latlng = this._lib.GeoJSON.coordsToLatLng(
							feature.geometry.coordinates as [number, number],
						);
						const next = options.pointToLayer(feature, latlng, child);
						if (next === child) {
							continue;
						}
						layerOptions = { ...options, pointToLayer: () => next };
					}
				} else if (attached) {
					const style = options.style(feature);
					const updateGeometry = group !== changes.unchanged;
					if (this.updatePath(child, feature, style, updateGeometry)) {
						existing.options.style = options.style;
						continue;
					}
					layerOptions = { ...options, style };
				}
				if (existing) {
					layers.delete(id);
					this._map.removeLayer(existing);
				}
				const layer = this._lib.geoJSON(feature, layerOptions);
				// Precomputed styles and markers apply only to the initial feature.
				if (layerOptions !== options) {
					Object.assign(layer.options, options);
				}
				if (layers !== this._layers) {
					return;
				}
				// A layeradd listener may clear while Leaflet is still attaching a child.
				this._map.addLayer(layer);
				if (layers !== this._layers) {
					this._map.removeLayer(layer);
					return;
				}
				layers.set(id, layer);
			}
		}
	}

	/**
	 * Clears the map and store of all rendered data layers
	 * @returns void
	 * */
	public clear() {
		super.clear();
		const layers = this._layers;
		this._layers = new Map();
		for (const layer of layers.values()) {
			this._map.removeLayer(layer);
		}
	}

	public register(callbacks: TerraDrawExtend.TerraDrawCallbacks) {
		super.register(callbacks);

		if (this._currentModeCallbacks?.onReady) {
			this._currentModeCallbacks.onReady();
		}
	}

	public getCoordinatePrecision(): number {
		// TODO: It seems this shouldn't be necessary as extends BaseAdapter which as this method
		return super.getCoordinatePrecision();
	}

	public unregister(): void {
		// TODO: It seems this shouldn't be necessary as extends BaseAdapter which as this method
		return super.unregister();
	}
}
