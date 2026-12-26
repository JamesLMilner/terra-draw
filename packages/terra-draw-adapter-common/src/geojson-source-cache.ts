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
	private dirty = new Set<GeometryType>();
	private sources = {
		Point: new Map<FeatureId, GeoJSONStoreFeatures>(),
		LineString: new Map<FeatureId, GeoJSONStoreFeatures>(),
		Polygon: new Map<FeatureId, GeoJSONStoreFeatures>(),
	};

	private updating = false;
	private queued?: Array<() => void>;

	update(
		changes: TerraDrawChanges,
		restyle: boolean,
		style: (feature: GeoJSONStoreFeatures) => void,
		setData: (type: GeometryType, features: GeoJSONStoreFeatures[]) => void,
	) {
		// A style or setData callback may submit newer changes during this batch.
		if (this.updating) {
			this.queued ??= [];
			this.queued.push(() =>
				this.applyChanges(changes, restyle, style, setData),
			);
			return;
		}
		this.updating = true;
		try {
			this.applyChanges(changes, restyle, style, setData);
			if (this.queued) {
				for (const apply of this.queued) {
					apply();
				}
			}
		} finally {
			this.queued = undefined;
			this.updating = false;
		}
	}

	private remove(id: FeatureId, except?: GeometryType) {
		for (const type of types) {
			if (type !== except && this.sources[type].delete(id)) {
				this.dirty.add(type);
				return;
			}
		}
	}

	private hasOtherGeometry(id: FeatureId, type: GeometryType) {
		for (const other of types) {
			if (other !== type && this.sources[other].has(id)) {
				return true;
			}
		}
		return false;
	}

	private applyChanges(
		changes: TerraDrawChanges,
		restyle: boolean,
		style: (feature: GeoJSONStoreFeatures) => void,
		setData: (type: GeometryType, features: GeoJSONStoreFeatures[]) => void,
	) {
		const dirty = this.dirty;
		const { created, updated, unchanged, deletedIds } = changes;
		for (const id of deletedIds) {
			this.remove(id);
		}

		// Only mixed batches need to check for conflicting snapshots.
		const deleted =
			deletedIds.length && (updated.length || unchanged.length)
				? new Set(deletedIds)
				: undefined;
		const changed =
			unchanged.length && (created.length || updated.length)
				? new Set<FeatureId>()
				: undefined;
		let lastType: GeometryType | undefined;
		for (const group of [created, updated, unchanged]) {
			const isUnchanged = group === unchanged;
			const skipDeleted = group === created ? undefined : deleted;
			for (const raw of group) {
				const id = raw.id;
				if (id === undefined || skipDeleted?.has(id)) {
					continue;
				}
				const type = raw.geometry.type;
				const source = this.sources[type];
				if (isUnchanged) {
					const cached = source.has(id);
					if (changed?.has(id) || (cached && !restyle)) {
						continue;
					}
					// An unchanged snapshot can seed a source, but cannot move an ID.
					if (!cached && this.hasOtherGeometry(id, type)) {
						continue;
					}
				} else {
					changed?.add(id);
				}
				const feature = { ...raw, properties: { ...raw.properties } };
				style(feature);
				// Only an insertion can require removal from another geometry source.
				const size = source.size;
				source.set(id, feature);
				if (source.size !== size && !isUnchanged) {
					this.remove(id, type);
				}
				if (type !== lastType) {
					dirty.add(type);
					lastType = type;
				}
			}
		}

		// Restyles include every live feature. Only an explicit empty refresh
		// needs to publish all sources without any changed IDs.
		if (restyle && !dirty.size) {
			for (const type of types) {
				dirty.add(type);
			}
		}
		for (const type of dirty) {
			// Remove before calling map code so a nested update cannot retry this write.
			dirty.delete(type);
			try {
				setData(type, Array.from(this.sources[type].values()));
			} catch (error) {
				dirty.add(type);
				throw error;
			}
		}
	}
}
