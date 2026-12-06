import { Polygon, Position } from "geojson";
import {
	TerraDrawMouseEvent,
	TerraDrawAdapterStyling,
	TerraDrawKeyboardEvent,
	HexColorStyling,
	NumericStyling,
	Cursor,
	UpdateTypes,
	Z_INDEX,
	COMMON_PROPERTIES,
	FinishActions,
	DrawInteractions,
	DrawType,
	Snapping,
} from "../../common";
import { KeyboardEventKey } from "../../common/keys";
import { CursorValues } from "../../common/cursors";
import {
	FeatureId,
	GeoJSONStoreFeatures,
	StoreValidation,
} from "../../store/store";
import { getDefaultStyling } from "../../util/styling";
import {
	BaseModeOptions,
	CustomStyling,
	ModeUpdateOptions,
	TerraDrawBaseDrawMode,
} from "../base.mode";
import { ValidateNonIntersectingPolygonFeature } from "../../validations/polygon.validation";
import { BehaviorConfig } from "../base.behavior";
import { MutateFeatureBehavior, Mutations } from "../mutate-feature.behavior";
import {
	isBoolean,
	isDrawInteraction,
	isNonNullObject,
	isNull,
} from "../../common/checks";
import { CoordinatePointBehavior } from "../select/behaviors/coordinate-point.behavior";
import { ReadFeatureBehavior } from "../read-feature.behavior";
import { PixelDistanceBehavior } from "../pixel-distance.behavior";
import { ClickBoundingBoxBehavior } from "../click-bounding-box.behavior";
import { CoordinateSnappingBehavior } from "../coordinate-snapping.behavior";
import { LineSnappingBehavior } from "../line-snapping.behavior";
import { FeatureSnappingBehavior } from "../feature-snapping.behavior";

type TerraDrawRectangleModeKeyEvents = {
	cancel: KeyboardEvent["key"] | null;
	finish: KeyboardEvent["key"] | null;
};

const defaultKeyEvents = {
	cancel: KeyboardEventKey.Escape,
	finish: KeyboardEventKey.Enter,
};

type RectanglePolygonStyling = {
	fillColor: HexColorStyling;
	fillOpacity: NumericStyling;
	outlineColor: HexColorStyling;
	outlineOpacity: NumericStyling;
	outlineWidth: NumericStyling;
	coordinatePointWidth: NumericStyling;
	coordinatePointColor: HexColorStyling;
	coordinatePointOpacity: NumericStyling;
	coordinatePointOutlineWidth: NumericStyling;
	coordinatePointOutlineColor: HexColorStyling;
	coordinatePointOutlineOpacity: NumericStyling;
	snappingPointWidth: NumericStyling;
	snappingPointColor: HexColorStyling;
	snappingPointOpacity: NumericStyling;
	snappingPointOutlineWidth: NumericStyling;
	snappingPointOutlineColor: HexColorStyling;
	snappingPointOutlineOpacity: NumericStyling;
};

interface Cursors {
	start?: Cursor;
}

const defaultCursors = {
	start: CursorValues.Crosshair,
} as Required<Cursors>;

type RectangleSnapping = Omit<Snapping, "toDegree">;

interface TerraDrawRectangleModeOptions<
	T extends CustomStyling,
> extends BaseModeOptions<T> {
	keyEvents?: TerraDrawRectangleModeKeyEvents | null;
	cursors?: Cursors;
	drawInteraction?: DrawInteractions;
	showCoordinatePoints?: boolean;
	snapping?: RectangleSnapping;
}

export class TerraDrawRectangleMode extends TerraDrawBaseDrawMode<RectanglePolygonStyling> {
	mode = "rectangle";
	private startPosition: Position | undefined;
	private endPosition: Position | undefined;
	private currentRectangleId: FeatureId | undefined;
	private keyEvents: TerraDrawRectangleModeKeyEvents = defaultKeyEvents;
	private cursors: Required<Cursors> = defaultCursors;
	private drawInteraction = "click-move";
	private drawType: DrawType | undefined;
	private showCoordinatePoints = false;
	private snapping: RectangleSnapping | undefined;
	private snappedPointId: FeatureId | undefined;

	// Behaviors
	private mutateFeature!: MutateFeatureBehavior;
	private readFeature!: ReadFeatureBehavior;
	private coordinatePoints!: CoordinatePointBehavior;
	private coordinateSnapping!: CoordinateSnappingBehavior;
	private lineSnapping!: LineSnappingBehavior;
	private featureSnapping!: FeatureSnappingBehavior;

	constructor(
		options?: TerraDrawRectangleModeOptions<RectanglePolygonStyling>,
	) {
		super(options, true);
		this.updateOptions(options);
	}

	override updateOptions(
		options?: ModeUpdateOptions<
			TerraDrawRectangleModeOptions<RectanglePolygonStyling>
		>,
	) {
		super.updateOptions(options);

		if (isNonNullObject(options?.cursors)) {
			this.cursors = { ...this.cursors, ...options.cursors };
		}

		if (isNull(options?.keyEvents)) {
			this.keyEvents = { cancel: null, finish: null };
		} else if (isNonNullObject(options?.keyEvents)) {
			this.keyEvents = { ...this.keyEvents, ...options.keyEvents };
		}

		if (isDrawInteraction(options?.drawInteraction)) {
			this.drawInteraction = options.drawInteraction;
		}

		if (isBoolean(options?.showCoordinatePoints)) {
			this.showCoordinatePoints = options.showCoordinatePoints;
			this.coordinatePoints?.setEnabled(this.showCoordinatePoints);
		}

		if (isNonNullObject(options?.snapping)) {
			this.snapping = options.snapping;
			this.deleteSnappedPoint();
		}
	}

	private getSnappedCoordinate(
		event: TerraDrawMouseEvent,
	): Position | undefined {
		const { snapping, currentRectangleId } = this;
		if (!snapping) {
			return;
		}

		let coordinate: Position | undefined;
		if (snapping.toLine) {
			coordinate =
				currentRectangleId === undefined
					? this.lineSnapping.getSnappableCoordinateFirstClick(event)
					: this.lineSnapping.getSnappableCoordinate(event, currentRectangleId);
		}

		if (snapping.toCoordinate) {
			const vertex =
				currentRectangleId === undefined
					? this.coordinateSnapping.getSnappableCoordinateFirstClick(event)
					: this.coordinateSnapping.getSnappableCoordinate(
							event,
							currentRectangleId,
						);
			coordinate = vertex ?? coordinate;
		}

		if (snapping.toFeature) {
			const { filter, toLine, toCoordinate } = snapping.toFeature;
			const target = this.featureSnapping.getSnappable(
				event,
				currentRectangleId,
				filter,
				{
					toLine,
					toCoordinate,
				},
			);
			coordinate = target.coordinate ?? coordinate;
		}

		return (
			snapping.toCustom?.(event, {
				currentId: currentRectangleId,
				currentCoordinate: currentRectangleId === undefined ? 0 : 2,
				getCurrentGeometrySnapshot: () =>
					currentRectangleId === undefined
						? null
						: this.readFeature.getGeometry<Polygon>(currentRectangleId),
				project: this.project,
				unproject: this.unproject,
			}) ?? coordinate
		);
	}

	private updateSnappedPoint(coordinate: Position | undefined) {
		if (!coordinate || this.snapping?.showSnappingPoint === false) {
			this.deleteSnappedPoint();
		} else if (
			this.snappedPointId !== undefined &&
			this.readFeature.hasFeature(this.snappedPointId)
		) {
			this.mutateFeature.updateGuidancePoints([
				{ featureId: this.snappedPointId, coordinate },
			]);
		} else {
			this.snappedPointId = this.mutateFeature.createGuidancePoint({
				coordinate,
				type: COMMON_PROPERTIES.SNAPPING_POINT,
			});
		}
	}

	private deleteSnappedPoint() {
		if (this.snappedPointId !== undefined) {
			const id = this.snappedPointId;
			this.snappedPointId = undefined;
			this.mutateFeature.deleteFeatureIfPresent(id);
		}
	}

	private previewRectangle(event: TerraDrawMouseEvent) {
		const snapped = this.getSnappedCoordinate(event);
		this.updateSnappedPoint(snapped);
		this.endPosition = snapped ?? [event.lng, event.lat];
		this.updateRectangle(this.endPosition, UpdateTypes.Provisional);
	}

	private updateRectangle(endPosition: Position, updateType: UpdateTypes) {
		if (!this.startPosition || !this.currentRectangleId) {
			return;
		}

		const isFinish = updateType === UpdateTypes.Finish;

		const updated = this.mutateFeature.updatePolygon({
			featureId: this.currentRectangleId,
			coordinateMutations: [
				{
					type: Mutations.Update,
					index: 1,
					coordinate: [endPosition[0], this.startPosition[1]],
				},
				{
					type: Mutations.Update,
					index: 2,
					coordinate: endPosition,
				},
				{
					type: Mutations.Update,
					index: 3,
					coordinate: [this.startPosition[0], endPosition[1]],
				},
			],
			propertyMutations: isFinish
				? {
						[COMMON_PROPERTIES.CURRENTLY_DRAWING]: undefined,
					}
				: {},
			context: isFinish
				? {
						updateType,
						action: FinishActions.Draw,
					}
				: { updateType },
		});

		if (updated && this.showCoordinatePoints) {
			this.coordinatePoints.createOrUpdate({
				featureId: this.currentRectangleId,
				featureCoordinates: updated.geometry.coordinates,
			});
		}

		return updated;
	}

	private close(event?: TerraDrawMouseEvent) {
		if (event) {
			this.endPosition = this.getSnappedCoordinate(event) ?? [
				event.lng,
				event.lat,
			];
		}

		if (!this.currentRectangleId || !this.endPosition) {
			return;
		}

		const updated = this.updateRectangle(this.endPosition, UpdateTypes.Finish);

		if (!updated) {
			return;
		}

		const featureId = this.currentRectangleId;

		this.startPosition = undefined;
		this.currentRectangleId = undefined;
		this.drawType = undefined;
		this.deleteSnappedPoint();
		// Go back to started state
		if (this.state === "drawing") {
			this.setStarted();
		}

		this.onFinish(featureId, {
			mode: this.mode,
			action: FinishActions.Draw,
		});
	}

	private beginDrawing(
		event: TerraDrawMouseEvent,
		drawType: DrawType = "click",
	) {
		const start = this.getSnappedCoordinate(event) ?? [event.lng, event.lat];
		this.deleteSnappedPoint();
		this.startPosition = start;
		this.endPosition = start;

		const feature = this.mutateFeature.createPolygon({
			coordinates: [start, start, start, start, start],
			properties: {
				mode: this.mode,
				[COMMON_PROPERTIES.CURRENTLY_DRAWING]: true,
			},
		});
		this.currentRectangleId = feature.id;

		if (this.showCoordinatePoints) {
			this.coordinatePoints.createOrUpdate({
				featureId: feature.id,
				featureCoordinates: feature.geometry.coordinates,
			});
		}

		this.drawType = drawType;
		this.setDrawing();
	}

	/** TODO: Probably should be private? */
	/** @internal */
	moveDrawAllowed() {
		return (
			this.drawInteraction === "click-move" ||
			this.drawInteraction === "click-move-or-drag"
		);
	}

	/** TODO: Probably should be private? */
	/** @internal */
	dragDrawAllowed() {
		return (
			this.drawInteraction === "click-drag" ||
			this.drawInteraction === "click-move-or-drag"
		);
	}

	/** @internal */
	start() {
		this.setStarted();
		this.setCursor(this.cursors.start);
	}

	/** @internal */
	stop() {
		this.cleanUp();
		this.setStopped();
		this.setCursor(CursorValues.Unset);
	}

	/** @internal */
	onClick(event: TerraDrawMouseEvent) {
		if (
			this.moveDrawAllowed() &&
			((event.button === "right" &&
				this.allowPointerEvent(this.pointerEvents.rightClick, event)) ||
				(event.button === "left" &&
					this.allowPointerEvent(this.pointerEvents.leftClick, event)) ||
				(event.isContextMenu &&
					this.allowPointerEvent(this.pointerEvents.contextMenu, event)))
		) {
			if (!this.startPosition) {
				this.beginDrawing(event);
			} else {
				this.close(event);
			}
		}
	}

	/** @internal */
	onMouseMove(event: TerraDrawMouseEvent) {
		this.previewRectangle(event);
	}

	/** @internal */
	onKeyDown() {}

	/** @internal */
	onKeyUp(event: TerraDrawKeyboardEvent) {
		if (event.key === this.keyEvents.cancel) {
			this.cleanUp();
		} else if (event.key === this.keyEvents.finish) {
			this.close();
		}
	}

	/** @internal */
	onDragStart(
		event: TerraDrawMouseEvent,
		setMapDraggability: (enabled: boolean) => void,
	) {
		if (this.state === "drawing") {
			return;
		}

		if (
			this.allowPointerEvent(this.pointerEvents.onDragStart, event) &&
			this.dragDrawAllowed()
		) {
			this.beginDrawing(event, "drag");
			setMapDraggability(false);
		}
	}

	/** @internal */
	onDrag(
		event: TerraDrawMouseEvent,
		_setMapDraggability: (enabled: boolean) => void,
	) {
		if (
			this.allowPointerEvent(this.pointerEvents.onDrag, event) &&
			this.dragDrawAllowed() &&
			this.drawType === "drag"
		) {
			this.previewRectangle(event);
		}
	}

	/** @internal */
	onDragEnd(
		event: TerraDrawMouseEvent,
		setMapDraggability: (enabled: boolean) => void,
	) {
		if (
			this.allowPointerEvent(this.pointerEvents.onDragEnd, event) &&
			this.dragDrawAllowed() &&
			this.drawType === "drag"
		) {
			this.close(event);
			setMapDraggability(true);
		}
	}

	/** @internal */
	cleanUp() {
		const cleanUpId = this.currentRectangleId;

		this.startPosition = undefined;
		this.currentRectangleId = undefined;

		this.drawType = undefined;
		this.deleteSnappedPoint();

		if (this.state === "drawing") {
			this.setStarted();
		}

		if (cleanUpId && this.showCoordinatePoints) {
			this.coordinatePoints.deletePointsByFeatureIds([cleanUpId]);
		}

		this.mutateFeature.deleteFeatureIfPresent(cleanUpId);
	}

	/** @internal */
	styleFeature(feature: GeoJSONStoreFeatures): TerraDrawAdapterStyling {
		const styles = { ...getDefaultStyling() };

		if (
			feature.type === "Feature" &&
			feature.properties.mode === this.mode &&
			feature.geometry.type === "Polygon"
		) {
			styles.polygonFillColor = this.getHexColorStylingValue(
				this.styles.fillColor,
				styles.polygonFillColor,
				feature,
			);

			styles.polygonOutlineColor = this.getHexColorStylingValue(
				this.styles.outlineColor,
				styles.polygonOutlineColor,
				feature,
			);

			styles.polygonOutlineOpacity = this.getNumericStylingValue(
				this.styles.outlineOpacity,
				1,
				feature,
			);

			styles.polygonOutlineWidth = this.getNumericStylingValue(
				this.styles.outlineWidth,
				styles.polygonOutlineWidth,
				feature,
			);

			styles.polygonFillOpacity = this.getNumericStylingValue(
				this.styles.fillOpacity,
				styles.polygonFillOpacity,
				feature,
			);

			styles.zIndex = Z_INDEX.LAYER_ONE;

			return styles;
		} else if (
			feature.type === "Feature" &&
			feature.properties.mode === this.mode &&
			feature.geometry.type === "Point"
		) {
			const isSnappingPoint =
				feature.properties[COMMON_PROPERTIES.SNAPPING_POINT];
			if (
				!isSnappingPoint &&
				!feature.properties[COMMON_PROPERTIES.COORDINATE_POINT]
			) {
				return styles;
			}

			const pointStyle = isSnappingPoint ? "snappingPoint" : "coordinatePoint";
			styles.pointWidth = this.getNumericStylingValue(
				this.styles[`${pointStyle}Width`],
				styles.pointWidth,
				feature,
			);
			styles.pointColor = this.getHexColorStylingValue(
				this.styles[`${pointStyle}Color`],
				styles.pointColor,
				feature,
			);
			styles.pointOpacity = this.getNumericStylingValue(
				this.styles[`${pointStyle}Opacity`],
				1,
				feature,
			);
			styles.pointOutlineWidth = this.getNumericStylingValue(
				this.styles[`${pointStyle}OutlineWidth`],
				2,
				feature,
			);
			styles.pointOutlineColor = this.getHexColorStylingValue(
				this.styles[`${pointStyle}OutlineColor`],
				styles.pointOutlineColor,
				feature,
			);
			styles.pointOutlineOpacity = this.getNumericStylingValue(
				this.styles[`${pointStyle}OutlineOpacity`],
				1,
				feature,
			);
			styles.zIndex = isSnappingPoint ? Z_INDEX.LAYER_THREE : Z_INDEX.LAYER_TWO;

			return styles;
		}

		return styles;
	}

	validateFeature(feature: unknown): StoreValidation {
		return this.validateModeFeature(feature, (baseValidatedFeature) =>
			ValidateNonIntersectingPolygonFeature(
				baseValidatedFeature,
				this.coordinatePrecision,
			),
		);
	}

	afterFeatureUpdated(feature: GeoJSONStoreFeatures): void {
		if (this.showCoordinatePoints && feature.geometry.type === "Polygon") {
			this.coordinatePoints.createOrUpdate({
				featureId: feature.id as FeatureId,
				featureCoordinates: feature.geometry.coordinates,
			});
		}

		// If we are in the middle of drawing a rectangle and the feature being updated is the current rectangle,
		// we need to reset the drawing state
		if (this.currentRectangleId === feature.id) {
			this.startPosition = undefined;
			this.currentRectangleId = undefined;
			this.drawType = undefined;
			this.deleteSnappedPoint();
			if (this.state === "drawing") {
				this.setStarted();
			}
		}
	}

	afterFeatureAdded(feature: GeoJSONStoreFeatures): void {
		if (this.showCoordinatePoints && feature.geometry.type === "Polygon") {
			this.coordinatePoints.createOrUpdate({
				featureId: feature.id as FeatureId,
				featureCoordinates: feature.geometry.coordinates,
			});
		}
	}

	registerBehaviors(config: BehaviorConfig) {
		this.readFeature = new ReadFeatureBehavior(config);
		this.mutateFeature = new MutateFeatureBehavior(config, {
			validate: this.validate,
		});
		this.coordinatePoints = new CoordinatePointBehavior(
			config,
			this.readFeature,
			this.mutateFeature,
		);
		const pixelDistance = new PixelDistanceBehavior(config);
		const clickBoundingBox = new ClickBoundingBoxBehavior(config);
		this.coordinateSnapping = new CoordinateSnappingBehavior(
			config,
			pixelDistance,
			clickBoundingBox,
		);
		this.lineSnapping = new LineSnappingBehavior(
			config,
			pixelDistance,
			clickBoundingBox,
		);
		this.featureSnapping = new FeatureSnappingBehavior(
			this.coordinateSnapping,
			this.lineSnapping,
		);
	}
}
