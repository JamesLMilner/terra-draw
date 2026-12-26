import {
	TerraDrawExtend,
	type GeoJSONStoreFeatures,
	type TerraDrawChanges,
	type TerraDrawStylingFunction,
} from "terra-draw";

type FeatureId = TerraDrawExtend.FeatureId;
type RenderStore = Pick<
	TerraDrawExtend.GeoJSONStore<undefined>,
	"has" | "copy"
>;

// Store notifications only invalidate IDs. Direct render callers supply snapshots.
class PendingFrame {
	// undefined reads the store at flush time, null is a direct deletion.
	ids = new Map<FeatureId, GeoJSONStoreFeatures | null | undefined>();
	unchanged?: Map<FeatureId, GeoJSONStoreFeatures>;
	created?: Set<FeatureId>;
	deleted?: Set<FeatureId>;
	restyle = false;
	store?: RenderStore;
	styling!: () => TerraDrawStylingFunction;
	frameId?: number;
}

export abstract class TerraDrawFrameAdapter
	extends TerraDrawExtend.TerraDrawBaseAdapter
{
	// Adapters backed by whole GeoJSON sources can start with a partial update
	// whose unchanged features have not yet been cached.
	protected usesFullSources = false;
	// Some libraries restyle the entire layer via a callback.
	protected restylesLayer = false;
	private pending?: PendingFrame;
	private rendered = new Map<FeatureId, GeoJSONStoreFeatures>();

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
		for (const id of ids) {
			frame.ids.set(id, undefined);
		}
		this.schedule(frame, getStyles);
	}

	public render(changes: TerraDrawChanges, styling: TerraDrawStylingFunction) {
		const frame = this.getPendingFrame();
		const { created, updated, deletedIds, unchanged } = changes;

		if (
			created.length === 0 &&
			updated.length === 0 &&
			deletedIds.length === 0
		) {
			frame.restyle = true;
		}

		if (this.usesFullSources && unchanged.length) {
			frame.unchanged ??= new Map();
			for (const feature of unchanged) {
				if (feature.id !== undefined && !this.rendered.has(feature.id)) {
					frame.unchanged.set(feature.id, feature);
				}
			}
		}

		for (const id of deletedIds) {
			if (frame.ids.get(id) === null) {
				continue;
			}
			// A feature created and removed before its first paint needs no map operation.
			if (!frame.created?.delete(id) || this.rendered.has(id)) {
				if (!frame.deleted) {
					frame.deleted = new Set();
				}
				frame.deleted.add(id);
			}
			frame.ids.set(id, null);
		}

		for (const feature of updated) {
			if (feature.id !== undefined && frame.ids.get(feature.id) !== null) {
				frame.ids.set(feature.id, feature);
			}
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
		if (frame.frameId !== undefined) {
			return;
		}

		frame.frameId = requestAnimationFrame(() => {
			if (this.pending !== frame) {
				return;
			}
			// Detach before calling any styling or map code. Reentrant work belongs to the next frame.
			this.pending = undefined;
			this.flush(frame);
		});
	}

	private flush(frame: PendingFrame) {
		// A store or styling callback may clear this adapter during the flush.
		const rendered = this.rendered;
		const changes: TerraDrawChanges = {
			created: [],
			updated: [],
			deletedIds: [],
			unchanged: [],
		};

		frame.ids.forEach((snapshot, id) => {
			let feature = snapshot;
			if (snapshot === undefined && frame.store) {
				feature = frame.store.has(id) ? frame.store.copy(id) : null;
			}
			const deleted = frame.deleted?.has(id);
			if (deleted || (!feature && rendered.has(id))) {
				changes.deletedIds.push(id);
			}
			if (!feature) {
				return;
			}
			if (
				frame.created?.has(id) ||
				(snapshot === undefined && (deleted || !rendered.has(id)))
			) {
				changes.created.push(feature);
			} else {
				changes.updated.push(feature);
			}
		});

		if (rendered !== this.rendered) {
			return;
		}

		if (frame.restyle && !this.restylesLayer) {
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
		if (frame.unchanged) {
			for (const [id, feature] of frame.unchanged) {
				if (!frame.ids.has(id) && !rendered.has(id)) {
					changes.unchanged.push(feature);
				}
			}
		}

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
			for (const feature of changes.created) {
				rendered.set(feature.id as FeatureId, feature);
			}
			for (let i = 0; i < changes.updated.length; i++) {
				const feature = changes.updated[i];
				rendered.set(feature.id as FeatureId, feature);
			}
			for (let i = seedStart; i < changes.unchanged.length; i++) {
				const feature = changes.unchanged[i];
				rendered.set(feature.id as FeatureId, feature);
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
			this.rendered = new Map();
		}
	}

	protected abstract renderFrame(
		changes: TerraDrawChanges,
		styling: TerraDrawStylingFunction,
		restyle: boolean,
	): void;
}
