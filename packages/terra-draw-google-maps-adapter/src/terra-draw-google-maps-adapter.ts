/**
 * @module terra-draw-google-maps-adapter
 */
import {
	TerraDrawChanges,
	SetCursor,
	TerraDrawStylingFunction,
	TerraDrawExtend,
} from "terra-draw";

import { GeoJsonObject, Position } from "geojson";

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

export class TerraDrawGoogleMapsAdapter
	extends TerraDrawExtend.TerraDrawFrameAdapter
{
	protected restylesLayer = true;

	constructor(
		config: {
			lib: typeof google.maps;
			map: google.maps.Map;
			forwardMapElementEvents?: boolean;
			isolatedData?: boolean;
		} & TerraDrawExtend.BaseAdapterConfig,
	) {
		super(config);
		this._lib = config.lib;
		this._map = config.map;
		this._forwardMapElementEvents =
			typeof config.forwardMapElementEvents === "boolean"
				? config.forwardMapElementEvents
				: false;
		this._isolatedData = config.isolatedData || false;

		this._coordinatePrecision =
			typeof config.coordinatePrecision === "number"
				? config.coordinatePrecision
				: 9;
	}

	private _forwardMapElementEvents: boolean = false;
	private _isolatedData: boolean = false;
	private _data: google.maps.Data | undefined;
	private _cursor: string | undefined;
	private _cursorStyleSheet: HTMLStyleElement | undefined;
	private _lib: typeof google.maps;
	private _map: google.maps.Map;
	private _overlay: google.maps.OverlayView | undefined;
	// Cached so listeners are always removed from the element they were added to
	private _mapEventElement: HTMLElement | undefined;
	private _markerClickListener: any | undefined;
	private _markerMouseMoveListener: ((event: MouseEvent) => void) | undefined;
	private _pointerCaptureDownListener:
		| ((event: PointerEvent) => void)
		| undefined;
	private _pointerCaptureUpListener:
		| ((event: PointerEvent) => void)
		| undefined;
	private _touchMoveListener: ((event: TouchEvent) => void) | undefined;
	private _mapDraggable = true;
	private _clickEventListener: google.maps.MapsEventListener | undefined;
	private _mouseMoveEventListener: google.maps.MapsEventListener | undefined;
	private _readyCalled = false;

	private _interactiveTargetSelector = [
		'[role="dialog"]',
		"a",
		"button",
		"input",
		"select",
		"textarea",
		"summary",
		'[role="button"]',
		'[role="link"]',
		'[contenteditable=""]',
		'[contenteditable="true"]',
	].join(", ");

	private _advancedMarkerElementTag = "gmp-advanced-marker";

	private getPointerTargetElement(target: EventTarget | null) {
		if (!target) {
			return null;
		}

		if (target instanceof Element) {
			return target;
		}

		if (target instanceof Node) {
			return target.parentElement;
		}

		return null;
	}

	private shouldCapturePointer(event: PointerEvent) {
		const targetElement = this.getPointerTargetElement(event.target);
		if (!targetElement) {
			return true;
		}

		if (targetElement.closest(this._advancedMarkerElementTag)) {
			return true;
		}

		// Avoid pointer capture on interactive controls so native map UI keeps working.
		return !targetElement.closest(this._interactiveTargetSelector);
	}

	public register(callbacks: TerraDrawExtend.TerraDrawCallbacks) {
		super.register(callbacks);

		// The overlay is responsible for allow us to
		// get the projection, which in turn allows us to
		// go through lng/lat to pixel space and vice versa
		this._overlay = new this._lib.OverlayView();
		this._overlay.draw = function () {
			// No-op
		};

		// Unfortunately it is only ready after the onAdd
		// method is called, which is why we need to use the 'ready'
		// listener with the Google Maps adapter
		this._overlay.onAdd = () => {
			if (this._currentModeCallbacks?.onReady && !this._readyCalled) {
				this._currentModeCallbacks.onReady();
				this._readyCalled = true;
			}
		};
		this._overlay.setMap(this._map);

		// Required to avoid runtime error in Google Maps API
		this._overlay.onRemove = () => {
			// No-op
		};

		// With cooperative gesture handling Google Maps lets a one finger touch scroll the page.
		// If that happens the browser cancels the pointer, so the drag never gets to finish.
		this._touchMoveListener = (event: TouchEvent) => {
			if (
				this._dragState === "dragging" &&
				!this._mapDraggable &&
				event.cancelable
			) {
				event.preventDefault();
			}
		};
		this.getMapEventElement().addEventListener(
			"touchmove",
			this._touchMoveListener,
			{ passive: false },
		);

		if (this._forwardMapElementEvents) {
			const mapEventElement = this.getMapEventElement();
			this._pointerCaptureDownListener = (event: PointerEvent) => {
				if (!event.isPrimary) {
					return;
				}

				if (!this.shouldCapturePointer(event)) {
					return;
				}

				if (typeof mapEventElement.setPointerCapture === "function") {
					try {
						mapEventElement.setPointerCapture(event.pointerId);
					} catch {
						// Pointer capture can throw if the pointer is not active.
					}
				}
			};

			this._pointerCaptureUpListener = (event: PointerEvent) => {
				if (
					typeof mapEventElement.releasePointerCapture === "function" &&
					typeof mapEventElement.hasPointerCapture === "function" &&
					mapEventElement.hasPointerCapture(event.pointerId)
				) {
					try {
						mapEventElement.releasePointerCapture(event.pointerId);
					} catch {
						// Pointer may already be released by browser.
					}
				}
			};

			mapEventElement.addEventListener(
				"pointerdown",
				this._pointerCaptureDownListener,
			);
			mapEventElement.addEventListener(
				"pointerup",
				this._pointerCaptureUpListener,
			);
			mapEventElement.addEventListener(
				"pointercancel",
				this._pointerCaptureUpListener,
			);

			this._markerClickListener = (event: MouseEvent) => {
				const target = event.target as HTMLElement;

				if (!target?.closest(this._advancedMarkerElementTag)) {
					return;
				}

				const drawEvent = this.getDrawEventFromEvent(event);
				if (drawEvent) {
					callbacks.onClick(drawEvent);
				}
			};

			mapEventElement.addEventListener(
				"pointerdown",
				this._markerClickListener,
			);

			this._markerMouseMoveListener = (event: MouseEvent) => {
				const target = event.target as HTMLElement;

				if (!target?.closest(this._advancedMarkerElementTag)) {
					return;
				}

				const drawEvent = this.getDrawEventFromEvent(event);
				if (drawEvent) {
					callbacks.onMouseMove(drawEvent);
				}
			};

			mapEventElement.addEventListener(
				"pointermove",
				this._markerMouseMoveListener,
			);
		}

		// Clicking on data geometries triggers
		// swallows the map onclick event,
		// so we need to forward it to the click callback handler
		this._clickEventListener = this.data().addListener(
			"click",
			(
				event: google.maps.MapMouseEvent & {
					domEvent: MouseEvent;
				},
			) => {
				const clickListener = this._listeners.find(
					({ name }) => name === "click",
				);
				if (clickListener) {
					clickListener.callback(event);
				}
			},
		);

		this._mouseMoveEventListener = this.data().addListener(
			"mousemove",
			(
				event: google.maps.MapMouseEvent & {
					domEvent: MouseEvent;
				},
			) => {
				const mouseMoveListener = this._listeners.find(
					({ name }) => name === "mousemove",
				);
				if (mouseMoveListener) {
					mouseMoveListener.callback(event);
				}
			},
		);

		if (this._isolatedData) {
			this._data = new this._lib.Data();
			this._data.setMap(this._map);
		}
	}

	protected data() {
		if (this._isolatedData && this._data) {
			return this._data;
		}
		return this._map.data;
	}

	private styling: TerraDrawStylingFunction | undefined;

	private style(feature: google.maps.Data.Feature) {
		if (!this.styling) {
			throw new Error("Styling function not defined");
		}

		const id = String(feature.getId());

		// Style callback has been called for a feature that is not rendered
		if (!this.renderedFeatureIds.has(id)) {
			return {};
		}

		const gmGeometry = feature.getGeometry();
		if (!gmGeometry) {
			throw new Error("Google Maps geometry not found");
		}
		const type = gmGeometry.getType();
		const properties: Record<string, any> = {};

		feature.forEachProperty((value, property) => {
			properties[property] = value;
		});

		const calculatedStyles = this.styling[properties.mode]({
			type: "Feature",
			id,
			geometry: {
				type: type as "Point" | "LineString" | "Polygon",
				coordinates: [],
			},
			properties,
		});

		switch (type) {
			case "Point":
				if (calculatedStyles.markerUrl) {
					const markerWidth = calculatedStyles.markerWidth;
					const markerHeight = calculatedStyles.markerHeight;
					// Backwards compatible read: older Terra Draw versions will not have this field in the interface
					const markerAnchor = (calculatedStyles as { markerAnchor?: string })
						.markerAnchor;
					const [anchorX, anchorY] =
						markerAnchorCoordinates[markerAnchor ?? "bottom"];

					return {
						clickable: false,
						icon: {
							url: calculatedStyles.markerUrl as string,
							scaledSize:
								markerWidth && markerHeight
									? new this._lib.Size(markerWidth, markerHeight)
									: undefined,
							anchor:
								markerWidth && markerHeight
									? new this._lib.Point(
											markerWidth * anchorX,
											markerHeight * anchorY,
										)
									: undefined,
						},
						zIndex: calculatedStyles.zIndex,
					};
				}

				// Backwards compatible read: pre Terra Draw v1.24.0 will not have this field in the interface
				const strokeOpacity = (
					calculatedStyles as { pointOutlineOpacity?: number }
				).pointOutlineOpacity;
				const fillOpacity = (calculatedStyles as { pointOpacity?: number })
					.pointOpacity;

				return {
					clickable: false,
					icon: {
						// Scale a unit circle instead of building an SVG path per point.
						path: "M 0 0 m -1,0 a 1,1 0 1,0 2,0 a 1,1 0 1,0 -2,0",
						fillColor: calculatedStyles.pointColor,
						fillOpacity: fillOpacity === undefined ? 1 : fillOpacity,
						strokeColor: calculatedStyles.pointOutlineColor,
						strokeWeight: calculatedStyles.pointOutlineWidth,
						strokeOpacity: strokeOpacity === undefined ? 1 : strokeOpacity,
						scale: calculatedStyles.pointWidth,
					},
					zIndex: calculatedStyles.zIndex,
				};

			case "LineString":
				// Backwards compatible read: pre Terra Draw v1.24.0 will not have this field in the interface
				const lineStringOpacity = (
					calculatedStyles as { lineStringOpacity?: number }
				).lineStringOpacity;
				// Backwards compatible read: pre Terra Draw v1.24.0 will not have this field in the interface
				const lineStringDash = (
					calculatedStyles as {
						lineStringDash?: [number, number];
					}
				).lineStringDash;

				const dashedLineStyles = lineStringDash
					? {
							strokeOpacity: 0,
							icons: [
								{
									icon: {
										path: "M 0,0 0," + lineStringDash[0],
										strokeOpacity: 1,
										strokeWeight: calculatedStyles.lineStringWidth,
										color: calculatedStyles.lineStringColor,
										scale: 1,
									},
									offset: "0",
									repeat: `${lineStringDash[0] + lineStringDash[1]}px`,
									fixedRotation: false,
								},
							],
						}
					: {};

				return {
					strokeColor: calculatedStyles.lineStringColor,
					strokeWeight: calculatedStyles.lineStringWidth,
					strokeOpacity:
						lineStringOpacity === undefined ? 1 : lineStringOpacity,
					zIndex: calculatedStyles.zIndex,
					...dashedLineStyles,
				};
			case "Polygon":
				const polygonOutlineOpacity = (
					calculatedStyles as { polygonOutlineOpacity?: number }
				).polygonOutlineOpacity;

				return {
					strokeColor: calculatedStyles.polygonOutlineColor,
					strokeWeight: calculatedStyles.polygonOutlineWidth,
					strokeOpacity:
						polygonOutlineOpacity === undefined ? 1 : polygonOutlineOpacity,
					fillOpacity: calculatedStyles.polygonFillOpacity,
					fillColor: calculatedStyles.polygonFillColor,
					zIndex: calculatedStyles.zIndex,
				};
		}

		throw Error("Unknown feature type");
	}

	public unregister(): void {
		super.unregister();
		this._clickEventListener?.remove();
		this._mouseMoveEventListener?.remove();

		if (this._touchMoveListener) {
			this.getMapEventElement().removeEventListener(
				"touchmove",
				this._touchMoveListener,
			);
		}

		if (this._markerClickListener) {
			this.getMapEventElement().removeEventListener(
				"pointerdown",
				this._markerClickListener,
			);
		}

		if (this._markerMouseMoveListener) {
			this.getMapEventElement().removeEventListener(
				"pointermove",
				this._markerMouseMoveListener,
			);
		}

		if (this._pointerCaptureDownListener) {
			this.getMapEventElement().removeEventListener(
				"pointerdown",
				this._pointerCaptureDownListener,
			);
		}

		if (this._pointerCaptureUpListener) {
			this.getMapEventElement().removeEventListener(
				"pointerup",
				this._pointerCaptureUpListener,
			);
			this.getMapEventElement().removeEventListener(
				"pointercancel",
				this._pointerCaptureUpListener,
			);
		}

		if (this._overlay && this._overlay.getMap()) {
			this._overlay.setMap(null);
		}
		this._overlay = undefined;
		this._readyCalled = false;
		this._mapEventElement = undefined;

		if (this._isolatedData && this._data) {
			this._data.setMap(null);
			this._data = undefined;
		}
	}

	/**
	 * Returns the longitude and latitude coordinates from a given PointerEvent on the map.
	 * @param event The PointerEvent or MouseEvent containing the screen coordinates of the pointer.
	 * @returns An object with 'lng' and 'lat' properties representing the longitude and latitude, or null if the conversion is not possible.
	 */
	getLngLatFromEvent(event: PointerEvent | MouseEvent) {
		if (!this._overlay) {
			throw new Error("cannot get overlay");
		}

		const bounds = this._map.getBounds();

		if (!bounds) {
			return null;
		}

		const ne = bounds.getNorthEast();
		const sw = bounds.getSouthWest();
		const latLngBounds = new this._lib.LatLngBounds(sw, ne);

		// In fullscreen mode, use coordinates relative to the fullscreen element
		const mapElement = document.fullscreenElement ?? this._map.getDiv();
		const mapCanvasRect = mapElement.getBoundingClientRect();
		const offsetX = event.clientX - mapCanvasRect.left;
		const offsetY = event.clientY - mapCanvasRect.top;
		const screenCoord = new this._lib.Point(offsetX, offsetY);

		const projection = this._overlay.getProjection();
		if (!projection) {
			return null;
		}

		const latLng = projection.fromContainerPixelToLatLng(screenCoord);

		if (latLng && latLngBounds.contains(latLng)) {
			return { lng: latLng.lng(), lat: latLng.lat() };
		} else {
			return null;
		}
	}

	/**
	 * Retrieves the HTML element of the Google Map element that handles interaction events
	 * @returns The HTMLElement representing the map container.
	 */
	public getMapEventElement(
		eventType?: // TODO: Import TerraDrawHandledEvents - however is a breaking change currently
			| "pointerdown"
			| "pointerup"
			| "pointermove"
			| "contextmenu"
			| "keyup"
			| "keydown",
	): HTMLElement {
		if (eventType && (eventType === "keyup" || eventType === "keydown")) {
			return this._map.getDiv();
		}

		if (!this._mapEventElement) {
			// TODO: This is a bit hacky, maybe there is a better solution here
			const selector = 'div[style*="z-index: 3;"]';
			this._mapEventElement = this._map
				.getDiv()
				.querySelector(selector) as HTMLElement;
		}

		return this._mapEventElement;
	}

	/**
	 * Converts longitude and latitude coordinates to pixel coordinates in the map container.
	 * @param lng The longitude coordinate to project.
	 * @param lat The latitude coordinate to project.
	 * @returns An object with 'x' and 'y' properties representing the pixel coordinates within the map container.
	 */
	project(lng: number, lat: number) {
		if (!this._overlay) {
			throw new Error("cannot get overlay");
		}

		const bounds = this._map.getBounds();

		if (bounds === undefined) {
			throw new Error("cannot get bounds");
		}

		const projection = this._overlay.getProjection();
		if (projection === undefined) {
			throw new Error("cannot get projection");
		}

		const point = projection.fromLatLngToContainerPixel(
			new this._lib.LatLng(lat, lng),
		);

		if (point === null) {
			throw new Error("cannot project coordinates");
		}

		return { x: point.x, y: point.y };
	}

	/**
	 * Converts pixel coordinates in the map container to longitude and latitude coordinates.
	 * @param x The x-coordinate in the map container to unproject.
	 * @param y The y-coordinate in the map container to unproject.
	 * @returns An object with 'lng' and 'lat' properties representing the longitude and latitude coordinates.
	 */
	unproject(x: number, y: number) {
		if (!this._overlay) {
			throw new Error("cannot get overlay");
		}

		const projection = this._overlay.getProjection();
		if (projection === undefined) {
			throw new Error("cannot get projection");
		}

		const latLng = projection.fromContainerPixelToLatLng(
			new this._lib.Point(x, y),
		);

		if (latLng === null) {
			throw new Error("cannot unproject coordinates");
		}

		return { lng: latLng.lng(), lat: latLng.lat() };
	}

	/**
	 * Sets the cursor style for the map container.
	 * @param cursor The CSS cursor style to apply, or 'unset' to remove any previously applied cursor style.
	 */
	setCursor(cursor: Parameters<SetCursor>[0]) {
		if (cursor === this._cursor) {
			return;
		}

		if (this._cursorStyleSheet) {
			this._cursorStyleSheet.remove();
			this._cursorStyleSheet = undefined;
		}

		if (cursor !== "unset") {
			// TODO: We could cache these individually per cursor

			const div = this._map.getDiv();
			const styleDiv = div.querySelector(".gm-style > div");

			if (styleDiv) {
				styleDiv.classList.add("terra-draw-google-maps");

				const style = document.createElement("style");
				style.innerHTML = `.terra-draw-google-maps { cursor: ${cursor} !important; }`;
				document.getElementsByTagName("head")[0].appendChild(style);
				this._cursorStyleSheet = style;
			}
		}

		this._cursor = cursor;
	}

	/**
	 * Enables or disables the double-click to zoom functionality on the map.
	 * @param enabled Set to true to enable double-click to zoom, or false to disable it.
	 */
	setDoubleClickToZoom(enabled: boolean) {
		if (enabled) {
			this._map.setOptions({ disableDoubleClickZoom: false });
		} else {
			this._map.setOptions({ disableDoubleClickZoom: true });
		}
	}

	/**
	 * Enables or disables the draggable functionality of the map.
	 * @param enabled Set to true to enable map dragging, or false to disable it.
	 */
	setDraggability(enabled: boolean) {
		this._mapDraggable = enabled;
		this._map.setOptions({ draggable: enabled });
	}

	private renderedFeatureIds = new Set<string>();

	public render(changes: TerraDrawChanges, styling: TerraDrawStylingFunction) {
		for (const group of [changes.created, changes.updated]) {
			for (const feature of group) {
				if (feature?.id === undefined) {
					throw new Error("Feature is not valid");
				}
			}
		}
		super.render(changes, styling);
	}

	protected renderFrame(
		{ created, updated, deletedIds }: TerraDrawChanges,
		styling: TerraDrawStylingFunction,
		restyle: boolean,
	) {
		const data = this.data();
		this.styling = styling;
		if (restyle || !data.getStyle()) {
			data.setStyle((feature) => this.style(feature));
		}

		const initial = this.renderedFeatureIds.size === 0;
		for (const deletedId of deletedIds) {
			const id = String(deletedId);
			// The default Data layer may also contain features owned by the app.
			if (!this.renderedFeatureIds.delete(id)) {
				continue;
			}
			const feature = data.getFeatureById(id);
			if (feature) {
				data.remove(feature);
			}
		}

		for (const updatedFeature of updated) {
			const id = String(updatedFeature.id);
			const featureToUpdate =
				this.renderedFeatureIds.has(id) && data.getFeatureById(id);
			if (!featureToUpdate) {
				throw new Error("Feature could not be found by Google Maps API");
			}

			// Each property write can trigger a Data layer redraw.
			const properties = updatedFeature.properties;
			const names = Object.keys(properties);
			let unchanged = 0;
			featureToUpdate.forEachProperty((value, name) => {
				if (!Object.prototype.hasOwnProperty.call(properties, name)) {
					featureToUpdate.setProperty(name, undefined);
				} else if (value === properties[name]) {
					unchanged++;
				}
			});
			// Geometry-only updates already compared every property above.
			if (unchanged !== names.length) {
				for (const name of names) {
					if (featureToUpdate.getProperty(name) !== properties[name]) {
						featureToUpdate.setProperty(name, properties[name]);
					}
				}
			}

			this.updateGeometry(featureToUpdate, updatedFeature.geometry);
		}

		if (created.length) {
			// Register IDs before addGeoJson can synchronously request styles.
			for (const feature of created) {
				this.renderedFeatureIds.add(String(feature.id));
			}
			data.addGeoJson(
				!initial && created.length === 1
					? created[0]
					: ({
							type: "FeatureCollection",
							features: created,
						} as GeoJsonObject),
			);
		}
	}

	private updateGeometry(
		feature: google.maps.Data.Feature,
		geometry: TerraDrawChanges["updated"][number]["geometry"],
	) {
		const current = feature.getGeometry();
		switch (geometry.type) {
			case "Point": {
				const [lng, lat] = geometry.coordinates;
				if (current?.getType() === "Point") {
					const point = (current as google.maps.Data.Point).get();
					if (point.lng() === lng && point.lat() === lat) {
						break;
					}
				}
				feature.setGeometry({ lat, lng });
				break;
			}
			case "LineString": {
				const line =
					current?.getType() === "LineString"
						? (current as google.maps.Data.LineString)
						: undefined;
				const path = this.changedPath(geometry.coordinates, line, false);
				if (path) {
					feature.setGeometry(new this._lib.Data.LineString(path));
				}
				break;
			}
			case "Polygon": {
				const polygon =
					current?.getType() === "Polygon"
						? (current as google.maps.Data.Polygon)
						: undefined;
				const rings = geometry.coordinates;
				const count = polygon?.getLength() ?? 0;
				let paths:
					| (google.maps.Data.LinearRing | google.maps.LatLng[])[]
					| undefined;
				if (!polygon || count !== rings.length) {
					paths = polygon?.getArray() ?? [];
					paths.length = rings.length;
				}
				for (let i = 0; i < rings.length; i++) {
					const ring = i < count ? polygon?.getAt(i) : undefined;
					const path = this.changedPath(rings[i], ring, true);
					if (path) {
						paths ??= polygon?.getArray() ?? [];
						paths[i] = path;
					}
				}
				if (paths) {
					feature.setGeometry(new this._lib.Data.Polygon(paths));
				}
				break;
			}
		}
	}

	// Maps paths are immutable. Copy only on the first difference and reuse
	// existing LatLngs for all vertices that did not move.
	private changedPath(
		coordinates: Position[],
		current:
			| google.maps.Data.LineString
			| google.maps.Data.LinearRing
			| undefined,
		isRing: boolean,
	) {
		let length = coordinates.length;
		// Google closes rings implicitly, while GeoJSON repeats the first vertex.
		if (
			isRing &&
			length > 1 &&
			coordinates[0][0] === coordinates[length - 1][0] &&
			coordinates[0][1] === coordinates[length - 1][1]
		) {
			length--;
		}
		const count = current?.getLength() ?? 0;
		if (current && count === length) {
			let path: google.maps.LatLng[] | undefined;
			for (let i = 0; i < length; i++) {
				const position = coordinates[i];
				const point = path ? path[i] : current.getAt(i);
				if (point.lng() !== position[0] || point.lat() !== position[1]) {
					path ??= current.getArray();
					path[i] = new this._lib.LatLng(position[1], position[0]);
				}
			}
			return path;
		}

		// Insertions and deletions shift the suffix. Match it from the end,
		// then compare the remaining vertices at their original indices.
		const path = new Array<google.maps.LatLng>(length);
		let end = length;
		if (current) {
			let previous = count;
			while (end > 0 && previous > 0) {
				const position = coordinates[end - 1];
				const point = current.getAt(--previous);
				if (point.lng() !== position[0] || point.lat() !== position[1]) {
					break;
				}
				path[--end] = point;
			}
		}
		for (let i = 0; i < end; i++) {
			const position = coordinates[i];
			const point = i < count ? current?.getAt(i) : undefined;
			path[i] =
				point && point.lng() === position[0] && point.lat() === position[1]
					? point
					: new this._lib.LatLng(position[1], position[0]);
		}
		return path;
	}

	private clearLayers() {
		const data = this.data();
		for (const id of this.renderedFeatureIds) {
			const feature = data.getFeatureById(id);
			if (feature) {
				data.remove(feature);
			}
		}
		this.renderedFeatureIds.clear();
	}

	/**
	 * Clears the map and store of all rendered data layers
	 * @returns void
	 * */
	public clear() {
		super.clear();
		if (this._currentModeCallbacks) {
			this.clearLayers();
		}

		// clean up any styles set on the default data layer
		if (this.data()) {
			this.data().setStyle(null);
		}
	}

	public getCoordinatePrecision(): number {
		// TODO: It seems this shouldn't be necessary as extends BaseAdapter which as this method
		return super.getCoordinatePrecision();
	}
}
