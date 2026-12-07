import { Feature, Position } from "geojson";
import { COMMON_PROPERTIES, Snapping, TerraDrawMouseEvent } from "../common";
import { FeatureId } from "../store/store";
import { BehaviorConfig, TerraDrawModeBehavior } from "./base.behavior";
import { CoordinateSnappingBehavior } from "./coordinate-snapping.behavior";
import { DegreeSnappingBehavior } from "./degree-snapping.behavior";
import { FeatureSnappingBehavior } from "./feature-snapping.behavior";
import { LineSnappingBehavior } from "./line-snapping.behavior";
import { MutateFeatureBehavior } from "./mutate-feature.behavior";
import { NearestPointerTargetBehavior } from "./nearest-pointer-target.behavior";

type SnapContext = {
	currentId?: FeatureId;
	currentCoordinate: number;
	featureFilter?: (feature: Feature) => boolean;
};

type SnappingBehaviorOptions = {
	allowLineSnapping?: boolean;
	allowDegreeSnapping?: boolean;
	showGuidanceByDefault?: boolean;
};

export class SnappingBehavior extends TerraDrawModeBehavior {
	private readonly coordinateSnapping: CoordinateSnappingBehavior;
	private readonly lineSnapping: LineSnappingBehavior;
	private readonly featureSnapping: FeatureSnappingBehavior;
	private readonly degreeSnapping: DegreeSnappingBehavior;
	private snappingPointId?: FeatureId;

	constructor(
		config: BehaviorConfig,
		private readonly options: SnappingBehaviorOptions,
		private readonly mutateFeature: MutateFeatureBehavior,
		private readonly nearestTarget: NearestPointerTargetBehavior,
	) {
		super(config);
		this.coordinateSnapping = new CoordinateSnappingBehavior(
			this.nearestTarget,
		);
		this.lineSnapping = new LineSnappingBehavior(config, this.nearestTarget);
		this.featureSnapping = new FeatureSnappingBehavior(
			this.coordinateSnapping,
			this.lineSnapping,
		);
		this.degreeSnapping = new DegreeSnappingBehavior(config);
	}

	public getSnappedCoordinate(
		event: TerraDrawMouseEvent,
		snapping: Snapping | undefined,
		{ currentId, currentCoordinate, featureFilter }: SnapContext,
	): Position | undefined {
		if (!snapping) {
			return;
		}

		const getCurrentGeometrySnapshot = () => {
			if (currentId === undefined || !this.store.has(currentId)) {
				return null;
			}
			const geometry = this.store.getGeometryCopy(currentId);
			return geometry.type === "Point" ? null : geometry;
		};

		const filter = (feature: Feature) =>
			feature.id !== currentId &&
			(featureFilter
				? featureFilter(feature)
				: feature.properties?.mode === this.mode);
		let coordinate: Position | undefined;

		// Each successful strategy replaces the candidate from the previous one.
		if (
			this.options.allowDegreeSnapping &&
			snapping.toDegree &&
			currentCoordinate >= 2
		) {
			const geometry = getCurrentGeometrySnapshot();
			if (geometry) {
				coordinate = this.degreeSnapping.getSnappableCoordinate(
					event,
					geometry,
					currentCoordinate,
					snapping.toDegree,
				);
			}
		}
		if (this.options.allowLineSnapping && snapping.toLine) {
			coordinate =
				this.lineSnapping.getSnappable(event, filter).coordinate ?? coordinate;
		}
		if (snapping.toCoordinate) {
			coordinate =
				this.coordinateSnapping.getSnappable(event, filter).coordinate ??
				coordinate;
		}
		if (snapping.toFeature) {
			coordinate =
				this.featureSnapping.getSnappable(
					event,
					currentId,
					snapping.toFeature.filter,
					snapping.toFeature,
				).coordinate ?? coordinate;
		}
		return (
			snapping.toCustom?.(event, {
				currentId,
				currentCoordinate,
				getCurrentGeometrySnapshot,
				project: this.project,
				unproject: this.unproject,
			}) ?? coordinate
		);
	}

	public getEditableTarget(
		event: TerraDrawMouseEvent,
		filter: (feature: Feature) => boolean,
	) {
		const vertex = this.nearestTarget.findCoordinateAtPointer(event, filter);
		if (vertex.coordinate) {
			return { ...vertex, type: "coordinate" as const };
		}

		return {
			...this.lineSnapping.getSnappable(event, filter),
			type: "line" as const,
		};
	}

	public get hasGuidancePoint() {
		return this.snappingPointId !== undefined;
	}

	public updateGuidancePoint(
		coordinate: Position | undefined,
		show = this.options.showGuidanceByDefault ?? true,
	) {
		if (!show || !coordinate) {
			this.clearGuidancePoint();
		} else if (
			this.snappingPointId !== undefined &&
			this.store.has(this.snappingPointId)
		) {
			this.mutateFeature.updateGuidancePoints([
				{ featureId: this.snappingPointId, coordinate },
			]);
		} else {
			this.snappingPointId = this.mutateFeature.createGuidancePoint({
				coordinate,
				type: COMMON_PROPERTIES.SNAPPING_POINT,
			});
		}
	}

	public clearGuidancePoint() {
		const id = this.snappingPointId;
		this.snappingPointId = undefined;
		this.mutateFeature.deleteFeatureIfPresent(id);
	}
}
