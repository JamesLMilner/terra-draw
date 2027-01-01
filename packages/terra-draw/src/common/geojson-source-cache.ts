import type { TerraDrawChanges } from "../common";
import type {
	FeatureId,
	GeoJSONStoreFeatures,
	GeoJSONStoreGeometries,
} from "../store/store";
type GeometryType = GeoJSONStoreGeometries["type"];

const types: GeometryType[] = ["Point", "LineString", "Polygon"];

export type SourceChanges = {
	add: GeoJSONStoreFeatures[];
	remove: FeatureId[];
};

type Publish = (
	type: GeometryType,
	features: Iterable<GeoJSONStoreFeatures>,
	diff?: SourceChanges,
) => void;

// Keep styled features for full refreshes and sources without incremental updates.
export class GeoJSONSourceCache {
	private dirty = new Map<GeometryType, SourceChanges>();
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
		publish: Publish,
	) {
		// A style or publish callback may submit newer changes during this batch.
		if (this.updating) {
			this.queued ??= [];
			this.queued.push(() =>
				this.applyChanges(changes, restyle, style, publish),
			);
			return;
		}
		this.updating = true;
		try {
			this.applyChanges(changes, restyle, style, publish);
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

	private changesFor(type: GeometryType) {
		let diff = this.dirty.get(type);
		if (!diff) {
			diff = { add: [], remove: [] };
			this.dirty.set(type, diff);
		}
		return diff;
	}

	private remove(id: FeatureId, except?: GeometryType) {
		for (const type of types) {
			if (type !== except && this.sources[type].delete(id)) {
				this.changesFor(type).remove.push(id);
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
		publish: Publish,
	) {
		const dirty = this.dirty;
		// A failed batch may have partially reached the map. Retry from the cache.
		const retry = dirty.size > 0;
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
		let additions: GeoJSONStoreFeatures[] | undefined;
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
				if (type !== lastType || !additions) {
					additions = this.changesFor(type).add;
					lastType = type;
				}
				additions.push(feature);
			}
		}

		// Restyles include every live feature. Only an explicit empty refresh
		// needs to publish all sources without any changed IDs.
		if (restyle && !dirty.size) {
			for (const type of types) {
				this.changesFor(type);
			}
		}
		dirty.forEach((diff, type) => {
			// Remove before calling map code so a nested update cannot retry this write.
			dirty.delete(type);
			try {
				const source = this.sources[type];
				const full = retry || restyle || source.size === diff.add.length;
				publish(type, source.values(), full ? undefined : diff);
			} catch (error) {
				this.changesFor(type);
				throw error;
			}
		});
	}
}
