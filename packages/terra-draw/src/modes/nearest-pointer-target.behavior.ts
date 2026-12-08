import { Feature, Position } from "geojson";
import {
	COMMON_PROPERTIES,
	SELECT_PROPERTIES,
	Snappable,
	TerraDrawMouseEvent,
} from "../common";
import { BBoxPolygon } from "../store/store";
import { BehaviorConfig, TerraDrawModeBehavior } from "./base.behavior";
import { ClickBoundingBoxBehavior } from "./click-bounding-box.behavior";
import { PixelDistanceBehavior } from "./pixel-distance.behavior";

export class NearestPointerTargetBehavior extends TerraDrawModeBehavior {
	constructor(
		config: BehaviorConfig,
		private readonly pixelDistance: PixelDistanceBehavior,
		private readonly clickBoundingBox: ClickBoundingBoxBehavior,
	) {
		super(config);
	}

	public findCoordinateAtPointer(
		event: TerraDrawMouseEvent,
		filter?: (feature: Feature) => boolean,
	): Snappable {
		return this.findNearest(
			event,
			(feature, consider) => {
				let coordinates: Position[];
				if (feature.geometry.type === "Polygon") {
					coordinates = feature.geometry.coordinates[0];
				} else if (feature.geometry.type === "LineString") {
					coordinates = feature.geometry.coordinates;
				} else if (feature.geometry.type === "Point") {
					if (
						feature.properties?.[COMMON_PROPERTIES.EDITED] ||
						feature.properties?.[COMMON_PROPERTIES.CLOSING_POINT] ||
						feature.properties?.[COMMON_PROPERTIES.SNAPPING_POINT] ||
						feature.properties?.[COMMON_PROPERTIES.COORDINATE_POINT] ||
						feature.properties?.[SELECT_PROPERTIES.SELECTION_POINT] ||
						feature.properties?.[SELECT_PROPERTIES.MID_POINT]
					) {
						return;
					}

					coordinates = [feature.geometry.coordinates];
				} else {
					return;
				}

				coordinates.forEach(consider);
			},
			filter,
		);
	}

	public findNearest(
		event: TerraDrawMouseEvent,
		forEachCandidate: (
			feature: Feature,
			consider: (coordinate: Position, index: number) => void,
		) => void,
		filter?: (feature: Feature) => boolean,
	): Snappable {
		const bounds = this.clickBoundingBox.create(event) as BBoxPolygon;
		const closest: Snappable = {
			featureId: undefined,
			featureCoordinateIndex: undefined,
			coordinate: undefined,
			minDistance: Infinity,
		};

		for (const feature of this.store.search(bounds, filter)) {
			forEachCandidate(feature, (coordinate, index) => {
				const distance = this.pixelDistance.measure(event, coordinate);
				if (distance < closest.minDistance && distance < this.pointerDistance) {
					closest.coordinate = coordinate;
					closest.minDistance = distance;
					closest.featureId = feature.id;
					closest.featureCoordinateIndex = index;
				}
			});
		}

		return closest;
	}
}
