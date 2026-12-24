import { Position } from "geojson";
import { FeatureId, GeoJSONStoreFeatures } from "../store";
import { RBush, Node } from "./rbush";

export class SpatialIndex {
	private tree: RBush;
	private idToNode: Map<FeatureId, Node>;
	private nodeToId: Map<Node, FeatureId>;

	constructor(options?: { maxEntries: number }) {
		this.tree = new RBush(
			options && options.maxEntries ? options.maxEntries : 9,
		);
		this.idToNode = new Map();
		this.nodeToId = new Map();
	}

	private setMaps(feature: GeoJSONStoreFeatures, bbox: Node) {
		this.idToNode.set(feature.id as FeatureId, bbox);
		this.nodeToId.set(bbox, feature.id as FeatureId);
	}

	private toBBox(feature: GeoJSONStoreFeatures) {
		let coordinates: Position[];
		if (feature.geometry.type === "Polygon") {
			coordinates = feature.geometry.coordinates[0];
		} else if (feature.geometry.type === "LineString") {
			coordinates = feature.geometry.coordinates;
		} else if (feature.geometry.type === "Point") {
			const [x, y] = feature.geometry.coordinates;
			return { minX: x, maxX: x, minY: y, maxY: y } as Node;
		} else {
			throw new Error("Not a valid feature to turn into a bounding box");
		}

		let minLat = Infinity;
		let maxLat = -Infinity;
		let minLng = Infinity;
		let maxLng = -Infinity;

		for (let i = 0; i < coordinates.length; i++) {
			const longitude = coordinates[i][0];
			const latitude = coordinates[i][1];

			if (longitude < minLng) {
				minLng = longitude;
			}
			if (longitude > maxLng) {
				maxLng = longitude;
			}
			if (Number.isNaN(longitude)) {
				minLng = longitude;
				maxLng = longitude;
			}

			if (latitude < minLat) {
				minLat = latitude;
			}
			if (latitude > maxLat) {
				maxLat = latitude;
			}
			if (Number.isNaN(latitude)) {
				minLat = latitude;
				maxLat = latitude;
			}
		}

		return {
			minX: minLng,
			minY: minLat,
			maxX: maxLng,
			maxY: maxLat,
		} as Node;
	}

	insert(feature: GeoJSONStoreFeatures): void {
		if (this.idToNode.has(feature.id as FeatureId)) {
			throw new Error("Feature already exists");
		}
		const bbox = this.toBBox(feature);
		this.setMaps(feature, bbox);
		this.tree.insert(bbox);
	}

	load(features: GeoJSONStoreFeatures[]): void {
		const load: Node[] = [];
		const seenIds: Set<string> = new Set();
		features.forEach((feature) => {
			const bbox = this.toBBox(feature);
			this.setMaps(feature, bbox);
			if (seenIds.has(String(feature.id))) {
				throw new Error(`Duplicate feature ID found ${feature.id}`);
			}
			seenIds.add(String(feature.id));
			load.push(bbox);
		});
		this.tree.load(load);
	}

	update(feature: GeoJSONStoreFeatures): void {
		const node = this.getNode(feature.id as FeatureId);
		const bbox = this.toBBox(feature);
		if (
			node.minX === bbox.minX &&
			node.minY === bbox.minY &&
			node.maxX === bbox.maxX &&
			node.maxY === bbox.maxY
		) {
			return;
		}

		// Removal searches using the old bounds. Reuse the indexed leaf and both ID mappings.
		this.tree.removeOne(node);
		node.minX = bbox.minX;
		node.minY = bbox.minY;
		node.maxX = bbox.maxX;
		node.maxY = bbox.maxY;
		this.tree.insert(node);
	}

	private getNode(featureId: FeatureId) {
		const node = this.idToNode.get(featureId);
		if (!node) {
			throw new Error(`${featureId} not inserted into the spatial index`);
		}

		return node;
	}

	remove(featureId: FeatureId): void {
		const node = this.getNode(featureId);
		this.tree.removeOne(node);
		this.idToNode.delete(featureId);
		this.nodeToId.delete(node);
	}

	clear(): void {
		this.tree.clear();
		this.idToNode.clear();
		this.nodeToId.clear();
	}

	search(feature: GeoJSONStoreFeatures): FeatureId[] {
		const found = this.tree.search(this.toBBox(feature));
		return found.map((node) => {
			return this.nodeToId.get(node) as FeatureId;
		});
	}

	collides(feature: GeoJSONStoreFeatures): boolean {
		return this.tree.collides(this.toBBox(feature));
	}
}
