import { Feature } from "geojson";
import { Snappable, TerraDrawMouseEvent } from "../common";
import { NearestPointerTargetBehavior } from "./nearest-pointer-target.behavior";

export class CoordinateSnappingBehavior {
	constructor(private readonly nearestTarget: NearestPointerTargetBehavior) {}

	public getSnappable(
		event: TerraDrawMouseEvent,
		filter?: (feature: Feature) => boolean,
	): Snappable {
		return this.nearestTarget.findCoordinateAtPointer(event, filter);
	}
}
