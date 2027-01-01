import { TerraDrawBaseAdapter } from "./base.adapter";
import type { TerraDrawChanges, TerraDrawStylingFunction } from "../common";
import type {
	FeatureId,
	GeoJSONStore,
	GeoJSONStoreFeatures,
} from "../store/store";
type RenderStore = Pick<GeoJSONStore<undefined>, "has" | "copy">;

// Store notifications only invalidate IDs. Direct render callers supply snapshots.
class PendingFrame {
	// undefined reads the store at flush time, null is a direct deletion.
	ids = new Map<FeatureId, GeoJSONStoreFeatures | null | undefined>();
	unchanged?: Map<FeatureId, GeoJSONStoreFeatures>;
	created?: Set<FeatureId>;
	deleted?: Set<FeatureId>;
	// A direct edit can supply newer coordinates for a pending store read.
	editedStoreIds?: Set<FeatureId>;
	hasDirectUpdates = false;
	restyle = false;
	store?: RenderStore;
	singleStoreId?: FeatureId;
	styling!: () => TerraDrawStylingFunction;
	frameId?: number;
}

export abstract class TerraDrawFrameAdapter extends TerraDrawBaseAdapter {
	// Adapters backed by whole GeoJSON sources can start with a partial update
	// whose unchanged features have not yet been cached.
	protected usesFullSources = false;
	// Some libraries restyle the entire layer via a callback.
	protected restylesLayer = false;
	private pending?: PendingFrame;
	private flushing?: PendingFrame;
	private rendered?: Set<FeatureId> | Map<FeatureId, GeoJSONStoreFeatures>;

	private getPendingFrame() {
		if (this.pending === undefined) {
			this.pending = new PendingFrame();
		}
		return this.pending;
	}

	public renderFromStore({
		ids,
		restyle,
		store,
		getStyles,
	}: {
		ids: FeatureId[];
		restyle: boolean;
		store: RenderStore;
		getStyles: () => TerraDrawStylingFunction;
	}) {
		const frame = this.getPendingFrame();
		frame.store = store;
		if (restyle) {
			frame.restyle = true;
		}
		// Drag events often invalidate the same feature many times before paint.
		if (frame.ids.size <= 1 && ids.length === 1) {
			const id = ids[0];
			if (frame.singleStoreId !== id) {
				frame.ids.set(id, undefined);
				frame.singleStoreId = id;
			}
		} else {
			for (const id of ids) {
				frame.ids.set(id, undefined);
			}
		}
		this.schedule(frame, getStyles);
	}

	public render(changes: TerraDrawChanges, styling: TerraDrawStylingFunction) {
		const frame = this.getPendingFrame();
		// A direct snapshot or deletion can replace a queued store read.
		frame.singleStoreId = undefined;
		const { created, updated, deletedIds, unchanged } = changes;

		if (
			created.length === 0 &&
			updated.length === 0 &&
			deletedIds.length === 0
		) {
			frame.restyle = true;
		}

		if (this.usesFullSources && unchanged.length) {
			// A paint in progress can still remove IDs. Defer that check to flush.
			const rendered = this.flushing ? undefined : this.rendered;
			frame.unchanged ??= new Map();
			for (const feature of unchanged) {
				if (feature.id !== undefined && !rendered?.has(feature.id)) {
					frame.unchanged.set(feature.id, feature);
				}
			}
		}

		for (const id of deletedIds) {
			if (frame.ids.get(id) === null) {
				continue;
			}
			// A feature created and removed before its first paint needs no map operation.
			if (!frame.created?.delete(id) || this.rendered?.has(id)) {
				if (!frame.deleted) {
					frame.deleted = new Set();
				}
				frame.deleted.add(id);
			}
			frame.ids.set(id, null);
		}

		frame.hasDirectUpdates ||= updated.length > 0;
		for (const feature of updated) {
			const id = feature.id;
			if (id === undefined) {
				continue;
			}
			const pending = frame.ids.get(id);
			if (pending === null) {
				continue;
			}
			if (pending === undefined && frame.ids.has(id)) {
				frame.editedStoreIds ??= new Set();
				frame.editedStoreIds.add(id);
			}
			frame.ids.set(id, feature);
		}

		for (const feature of created) {
			if (feature.id === undefined) {
				continue;
			}
			if (!frame.created) {
				frame.created = new Set();
			}
			frame.created.add(feature.id);
			frame.ids.set(feature.id, feature);
		}

		this.schedule(frame, () => styling);
	}

	private schedule(
		frame: PendingFrame,
		styling: () => TerraDrawStylingFunction,
	) {
		frame.styling = styling;
		if (frame.frameId === undefined) {
			this.requestFrame(frame);
		}
	}

	private requestFrame(frame: PendingFrame) {
		frame.frameId = requestAnimationFrame(() => {
			if (this.pending !== frame) {
				return;
			}
			// Detach before calling any styling or map code. Reentrant work belongs to the next frame.
			this.pending = undefined;
			this.flushing = frame;
			try {
				this.flush(frame);
			} finally {
				this.flushing = undefined;
			}
		});
	}

	private flush(frame: PendingFrame) {
		// A store or styling callback may clear this adapter during the flush.
		// Layers that restyle themselves only need membership for future changes.
		const rendered = (this.rendered ??= this.restylesLayer
			? new Set<FeatureId>()
			: new Map<FeatureId, GeoJSONStoreFeatures>());
		const changes: TerraDrawChanges = {
			created: [],
			updated: [],
			deletedIds: [],
			unchanged: [],
		};

		frame.ids.forEach((snapshot, id) => {
			let feature = snapshot;
			if (snapshot === undefined && frame.store) {
				const exists = frame.store.has(id);
				if (rendered !== this.rendered) {
					return;
				}
				feature = exists ? frame.store.copy(id) : null;
			}
			const deleted = frame.deleted?.has(id);
			if (deleted || (!feature && rendered.has(id))) {
				changes.deletedIds.push(id);
			}
			if (!feature) {
				return;
			}
			if (
				deleted ||
				frame.created?.has(id) ||
				((snapshot === undefined || frame.editedStoreIds?.has(id)) &&
					!rendered.has(id))
			) {
				changes.created.push(feature);
			} else {
				changes.updated.push(feature);
			}
		});

		if (rendered !== this.rendered) {
			return;
		}

		if (frame.restyle && rendered instanceof Map) {
			if (frame.ids.size === 0) {
				changes.unchanged = Array.from(rendered.values());
			} else {
				rendered.forEach((feature, id) => {
					if (!frame.ids.has(id)) {
						changes.unchanged.push(feature);
					}
				});
			}
		}

		const seedStart = changes.unchanged.length;
		// Seed only IDs that were not supplied by a change or an earlier paint.
		frame.unchanged?.forEach((feature, id) => {
			if (!frame.ids.has(id) && !rendered.has(id)) {
				changes.unchanged.push(feature);
			}
		});

		if (
			frame.restyle ||
			changes.created.length ||
			changes.updated.length ||
			changes.deletedIds.length ||
			changes.unchanged.length
		) {
			const styling = frame.styling();
			if (rendered !== this.rendered) {
				return;
			}
			this.renderFrame(changes, styling, frame.restyle);

			// Commit only after a successful paint so a retry sees the previous state.
			for (const id of changes.deletedIds) {
				rendered.delete(id);
			}
			const remember = (feature: GeoJSONStoreFeatures) => {
				const id = feature.id as FeatureId;
				if (rendered instanceof Set) {
					rendered.add(id);
				} else {
					rendered.set(id, feature);
				}
			};
			changes.created.forEach(remember);
			// Store updates already have an ID in the set. Direct updates may not.
			if (rendered instanceof Map || frame.hasDirectUpdates) {
				changes.updated.forEach(remember);
			}
			for (let i = seedStart; i < changes.unchanged.length; i++) {
				remember(changes.unchanged[i]);
			}
		}
	}

	public clear() {
		// Mode cleanup and store.clear() can themselves trigger change events.
		try {
			this._currentModeCallbacks?.onClear();
		} finally {
			if (this.pending?.frameId !== undefined) {
				cancelAnimationFrame(this.pending.frameId);
			}
			this.pending = undefined;
			// Stop Map.forEach from reading more IDs if a store callback cleared us.
			this.flushing?.ids.clear();
			this.rendered = undefined;
		}
	}

	protected abstract renderFrame(
		changes: TerraDrawChanges,
		styling: TerraDrawStylingFunction,
		restyle: boolean,
	): void;
}
