import type {
	TerraDrawChanges,
	TerraDrawExtend,
	GeoJSONStoreFeatures,
	GeoJSONStoreGeometries,
} from "terra-draw";

type FeatureId = TerraDrawExtend.FeatureId;
type GeometryType = GeoJSONStoreGeometries["type"];

const types: GeometryType[] = ["Point", "LineString", "Polygon"];

// GL sources require a complete collection per geometry type. Keep the styled
// features separate from the raw snapshots passed to user styling functions.
export class GeoJSONSourceCache {
	private sources = {
		Point: new Map<FeatureId, GeoJSONStoreFeatures>(),
		LineString: new Map<FeatureId, GeoJSONStoreFeatures>(),
		Polygon: new Map<FeatureId, GeoJSONStoreFeatures>(),
	};

	update(
		changes: TerraDrawChanges,
		restyle: boolean,
		style: (feature: GeoJSONStoreFeatures) => void,
		setData: (type: GeometryType, features: GeoJSONStoreFeatures[]) => void,
	) {
		const dirty = new Set<GeometryType>();
		const remove = (id: FeatureId, except?: GeometryType) => {
			for (const type of types) {
				if (type !== except && this.sources[type].delete(id)) {
					dirty.add(type);
					return;
				}
			}
		};

		for (const id of changes.deletedIds) {
			remove(id);
		}

		for (const group of [changes.created, changes.updated, changes.unchanged]) {
			for (const raw of group) {
				const id = raw.id as FeatureId;
				const type = raw.geometry.type;
				if (!this.sources[type].has(id)) {
					remove(id, type);
				}
				const feature = { ...raw, properties: { ...raw.properties } };
				style(feature);
				this.sources[type].set(id, feature);
				dirty.add(type);
			}
		}

		// Restyles include every live feature. Only an explicit empty refresh
		// needs to publish all sources without any changed IDs.
		for (const type of restyle && !dirty.size ? types : dirty) {
			setData(type, Array.from(this.sources[type].values()));
		}
	}
}
