import { Feature, Polygon } from "geojson";
import { Unproject } from "../../common";

export function createBBoxFromPoint({
	unproject,
	point,
	pointerDistance,
}: {
	point: {
		x: number;
		y: number;
	};
	unproject: Unproject;
	pointerDistance: number;
}) {
	const { x, y } = point;

	return {
		type: "Feature",
		properties: {},
		geometry: {
			type: "Polygon",
			coordinates: [
				[
					unproject(x - pointerDistance, y - pointerDistance), // TopLeft
					unproject(x + pointerDistance, y - pointerDistance), // TopRight
					unproject(x + pointerDistance, y + pointerDistance), // BottomRight
					unproject(x - pointerDistance, y + pointerDistance), // BottomLeft
					unproject(x - pointerDistance, y - pointerDistance), // TopLeft
				].map((c) => [c.lng, c.lat]),
			],
		},
	} as Feature<Polygon>;
}
