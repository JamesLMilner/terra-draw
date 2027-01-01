/** @jest-environment jsdom */
import {
	TerraDraw,
	TerraDrawPointMode,
	type TerraDrawChanges,
	type TerraDrawStylingFunction,
	type GeoJSONStoreFeatures,
} from "../terra-draw";
import { TerraDrawFrameAdapter } from "./frame.adapter";

class FrameAdapter extends TerraDrawFrameAdapter {
	getMapEventElement = () => document.body;
	project = jest.fn();
	unproject = jest.fn();
	setCursor = jest.fn();
	getLngLatFromEvent = jest.fn();
	setDraggability = jest.fn();
	setDoubleClickToZoom = jest.fn();
	usesFullSources = true;
	renderFrame = jest.fn<
		void,
		[TerraDrawChanges, TerraDrawStylingFunction, boolean]
	>();
}

const empty: TerraDrawChanges = {
	created: [],
	updated: [],
	unchanged: [],
	deletedIds: [],
};

const point = (id: number, x = 1): GeoJSONStoreFeatures => ({
	id,
	type: "Feature",
	properties: { mode: "point" },
	geometry: { type: "Point", coordinates: [x, 2] },
});

describe("TerraDrawFrameAdapter", () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});
	afterEach(() => {
		jest.useRealTimers();
	});

	it("resolves invalidated IDs against the store after nested change listeners run", () => {
		const adapter = new FrameAdapter({});
		const draw = new TerraDraw({
			adapter,
			modes: [new TerraDrawPointMode()],
			tracked: false,
			idStrategy: { isValidId: Number.isInteger, getId: () => 100 },
		});
		draw.start();
		draw.on("change", (ids, event) => {
			if (event === "create" && ids.includes(1)) {
				draw.removeFeatures([1]);
				draw.updateFeatureGeometry(2, point(2, 4).geometry);
			}
		});
		draw.addFeatures([point(1), point(2), point(3)]);
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenCalledTimes(1);
		expect(adapter.renderFrame.mock.calls[0][0]).toEqual({
			...empty,
			created: [point(2, 4), point(3)],
		});

		const initialStyle = adapter.renderFrame.mock.calls[0][1].point(point(2));
		draw.setModeStyles("point", { pointColor: "#123456" });
		draw.updateFeatureGeometry(2, point(2, 5).geometry);
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[1]).toEqual([
			{
				...empty,
				updated: [point(2, 5)],
				unchanged: [point(3)],
			},
			expect.any(Object),
			true,
		]);
		const updatedStyle = adapter.renderFrame.mock.calls[1][1].point(point(2));
		expect(updatedStyle.pointColor).toBe("#123456");
		expect(initialStyle.pointColor).not.toBe(updatedStyle.pointColor);
		draw.removeFeatures([2]);
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[2][0].deletedIds).toEqual([2]);
		draw.stop();
	});

	it("discards snapshots if the store clears the adapter during a read", () => {
		const adapter = new FrameAdapter({});
		adapter.renderFromStore({
			ids: [1],
			store: {
				has: () => true,
				copy: () => {
					adapter.clear();
					return point(1);
				},
			},
			restyle: false,
			getStyles: () => ({}),
		});
		jest.advanceTimersToNextFrame();
		adapter.render(empty, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls).toEqual([[empty, {}, true]]);
	});

	it("stops reading the store if has clears the adapter", () => {
		const adapter = new FrameAdapter({});
		const store = {
			has: jest.fn(() => {
				adapter.clear();
				return true;
			}),
			copy: jest.fn(() => point(1)),
		};
		adapter.renderFromStore({
			ids: [1, 2],
			store,
			restyle: false,
			getStyles: () => ({}),
		});
		jest.advanceTimersToNextFrame();
		expect(store.copy).not.toHaveBeenCalled();
		expect(store.has).toHaveBeenCalledTimes(1);
		expect(adapter.renderFrame).not.toHaveBeenCalled();
	});

	it("stops reading after copy clears the adapter and preserves newly queued work", () => {
		const adapter = new FrameAdapter({});
		const store = {
			has: jest.fn(() => true),
			copy: jest.fn(() => {
				adapter.clear();
				adapter.render({ ...empty, created: [point(3)] }, {});
				return point(1);
			}),
		};
		adapter.renderFromStore({
			ids: [1, 2],
			store,
			restyle: false,
			getStyles: () => ({}),
		});
		jest.advanceTimersToNextFrame();
		expect(store.has).toHaveBeenCalledTimes(1);
		expect(store.copy).toHaveBeenCalledTimes(1);
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls).toEqual([
			[{ ...empty, created: [point(3)] }, {}, false],
		]);
	});

	it("cancels a pending frame even if a clear listener throws", () => {
		const adapter = new FrameAdapter({});
		const draw = new TerraDraw({ adapter, modes: [new TerraDrawPointMode()] });
		draw.start();
		draw.on("change", (_, event) => {
			if (event === "delete") throw new Error("listener failed");
		});
		adapter.render({ ...empty, created: [point(1)] }, {});
		expect(() => adapter.clear()).toThrow("listener failed");
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).not.toHaveBeenCalled();
		draw.stop();
	});

	it("keeps repeated deletes of an unpainted creation as a no-op", () => {
		const adapter = new FrameAdapter({});
		adapter.render({ ...empty, created: [point(1)] }, {});
		adapter.render({ ...empty, deletedIds: [1, 1] }, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).not.toHaveBeenCalled();
	});

	it("does not paint a frame cleared while resolving styles", () => {
		const adapter = new FrameAdapter({});
		adapter.renderFromStore({
			ids: [1],
			store: { has: () => true, copy: () => point(1) },
			restyle: false,
			getStyles: () => {
				adapter.clear();
				return {};
			},
		});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).not.toHaveBeenCalled();
	});

	it("seeds a full source during a layer restyle only once", () => {
		class LayerAdapter extends FrameAdapter {
			protected restylesLayer = true;
		}
		const adapter = new LayerAdapter({});
		const changes = { ...empty, unchanged: [point(1)] };
		adapter.render(changes, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenLastCalledWith(changes, {}, true);

		adapter.render(changes, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenLastCalledWith(empty, {}, true);
	});

	it("still creates a feature on retry after its first paint fails", () => {
		const adapter = new FrameAdapter({});
		const render = () =>
			adapter.renderFromStore({
				ids: [1],
				store: { has: () => true, copy: () => point(1) },
				restyle: false,
				getStyles: () => ({}),
			});
		adapter.renderFrame.mockImplementationOnce(() => {
			throw new Error("paint failed");
		});
		render();
		expect(() => jest.advanceTimersToNextFrame()).toThrow("paint failed");
		render();
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenLastCalledWith(
			{ ...empty, created: [point(1)] },
			{},
			false,
		);
	});

	it("retains the last painted snapshot when style lookup fails", () => {
		const adapter = new FrameAdapter({});
		adapter.render({ ...empty, created: [point(1)] }, {});
		jest.advanceTimersToNextFrame();
		adapter.renderFromStore({
			ids: [1],
			store: { has: () => true, copy: () => point(1, 9) },
			restyle: false,
			getStyles: () => {
				throw new Error("style failed");
			},
		});
		expect(() => jest.advanceTimersToNextFrame()).toThrow("style failed");
		adapter.render(empty, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[1][0].unchanged).toEqual([point(1)]);
	});

	it("copies each invalidated feature only once per frame", () => {
		const adapter = new FrameAdapter({});
		const store = { has: () => true, copy: jest.fn(() => point(1)) };
		const options = {
			store,
			ids: [1],
			restyle: false,
			getStyles: jest.fn(() => ({})),
		};
		adapter.renderFromStore(options);
		adapter.renderFromStore(options);
		jest.advanceTimersToNextFrame();
		expect(store.copy).toHaveBeenCalledTimes(1);
		expect(options.getStyles).toHaveBeenCalledTimes(1);
	});

	it("uses the latest store and styling when the same ID is queued again", () => {
		const adapter = new FrameAdapter({});
		const first = {
			ids: [0],
			restyle: true,
			store: { has: () => true, copy: jest.fn(() => point(0)) },
			getStyles: jest.fn(() => ({})),
		};
		const styles = { point: jest.fn() };
		adapter.renderFromStore(first);
		adapter.renderFromStore({
			ids: [0],
			restyle: false,
			store: { has: () => true, copy: () => point(0, 4) },
			getStyles: () => styles,
		});
		jest.advanceTimersToNextFrame();
		expect(first.store.copy).not.toHaveBeenCalled();
		expect(first.getStyles).not.toHaveBeenCalled();
		expect(adapter.renderFrame.mock.calls).toEqual([
			[{ ...empty, created: [point(0, 4)] }, styles, true],
		]);
	});

	it("resolves a repeated store ID after an intervening direct snapshot", () => {
		const adapter = new FrameAdapter({});
		const options = {
			ids: [1],
			restyle: false,
			store: {
				has: () => true,
				copy: (id: string | number) => point(Number(id), 5),
			},
			getStyles: () => ({}),
		};
		adapter.renderFromStore(options);
		adapter.render({ ...empty, updated: [point(1, 2)] }, {});
		adapter.renderFromStore(options);
		adapter.renderFromStore({ ...options, ids: [2, 3] });
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[0][0]).toEqual({
			...empty,
			created: [point(1, 5), point(2, 5), point(3, 5)],
		});
	});

	it("passes layer restyles through without collecting unchanged snapshots", () => {
		class LayerAdapter extends FrameAdapter {
			protected restylesLayer = true;
		}
		const adapter = new LayerAdapter({});
		const store = {
			has: () => true,
			copy: jest.fn((id: string | number) => point(Number(id))),
		};
		const options = { store, getStyles: () => ({}) };
		adapter.renderFromStore({ ...options, ids: [1, 2], restyle: false });
		jest.advanceTimersToNextFrame();
		store.copy.mockClear();

		adapter.renderFromStore({ ...options, ids: [], restyle: true });
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenLastCalledWith(empty, {}, true);
		expect(store.copy).not.toHaveBeenCalled();

		adapter.renderFromStore({ ...options, ids: [2], restyle: true });
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenLastCalledWith(
			{ ...empty, updated: [point(2)] },
			{},
			true,
		);
		expect(store.copy).toHaveBeenCalledTimes(1);
	});

	it("remembers direct updates mixed with store changes on a self-restyling layer", () => {
		class LayerAdapter extends FrameAdapter {
			protected restylesLayer = true;
		}
		const adapter = new LayerAdapter({});
		const options = {
			store: {
				has: () => true,
				copy: (id: string | number) => point(Number(id), 2),
			},
			restyle: false,
			getStyles: () => ({}),
		};
		adapter.render(
			{ ...empty, updated: [point(1)], unchanged: [point(2)] },
			{},
		);
		adapter.renderFromStore({ ...options, ids: [3] });
		jest.advanceTimersToNextFrame();

		adapter.renderFromStore({ ...options, ids: [1, 2, 3] });
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenLastCalledWith(
			{ ...empty, updated: [point(1, 2), point(2, 2), point(3, 2)] },
			{},
			false,
		);
	});

	it("tracks layer membership across failed paints, edits, deletion and clear", () => {
		class LayerAdapter extends FrameAdapter {
			protected restylesLayer = true;
		}
		const adapter = new LayerAdapter({});
		const paint = (exists: boolean) => {
			adapter.renderFromStore({
				ids: [0],
				store: { has: () => exists, copy: () => point(0) },
				restyle: false,
				getStyles: () => ({}),
			});
			jest.advanceTimersToNextFrame();
		};
		adapter.renderFrame.mockImplementationOnce(() => {
			throw new Error("paint failed");
		});
		expect(() => paint(true)).toThrow("paint failed");
		paint(true);
		paint(true);
		paint(false);
		paint(false);
		paint(true);
		adapter.clear();
		paint(true);

		const created = { ...empty, created: [point(0)] };
		expect(adapter.renderFrame.mock.calls.map(([changes]) => changes)).toEqual([
			created,
			created,
			{ ...empty, updated: [point(0)] },
			{ ...empty, deletedIds: [0] },
			created,
			created,
		]);
	});

	it("restyles live snapshots in order after a direct create and delete cancel out", () => {
		const adapter = new FrameAdapter({});
		adapter.render({ ...empty, created: [point(0), point(1), point(2)] }, {});
		adapter.render({ ...empty, deletedIds: [1] }, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[0][0]).toEqual({
			...empty,
			created: [point(0), point(2)],
		});

		adapter.render({ ...empty, unchanged: [point(0, 9), point(3)] }, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[1]).toEqual([
			{ ...empty, unchanged: [point(0), point(2), point(3)] },
			{},
			true,
		]);
	});

	it("keeps uncached features from both partial renders in one frame", () => {
		const adapter = new FrameAdapter({});
		adapter.render(
			{ ...empty, updated: [point(1)], unchanged: [point(2)] },
			{},
		);
		adapter.render(
			{ ...empty, updated: [point(3)], unchanged: [point(4)] },
			{},
		);
		jest.advanceTimersToNextFrame();

		expect(adapter.renderFrame.mock.calls[0][0].unchanged).toEqual([
			point(2),
			point(4),
		]);
	});

	it("recreates a deleted feature when the store supplies its replacement", () => {
		const adapter = new FrameAdapter({});
		adapter.render({ ...empty, created: [point(1)] }, {});
		jest.advanceTimersToNextFrame();

		adapter.render({ ...empty, deletedIds: [1] }, {});
		adapter.renderFromStore({
			ids: [1],
			store: { has: () => true, copy: () => point(1, 9) },
			restyle: false,
			getStyles: () => ({}),
		});
		jest.advanceTimersToNextFrame();

		expect(adapter.renderFrame.mock.calls[1][0]).toEqual({
			...empty,
			deletedIds: [1],
			created: [point(1, 9)],
		});
	});

	it("keeps a first store paint as a creation when a newer snapshot arrives", () => {
		const adapter = new FrameAdapter({});
		adapter.render({ ...empty, created: [point(1)] }, {});
		jest.advanceTimersToNextFrame();
		adapter.renderFromStore({
			ids: [1, 2],
			store: { has: () => true, copy: (id) => point(Number(id)) },
			restyle: false,
			getStyles: () => ({}),
		});
		adapter.render(
			{ ...empty, updated: [point(1, 3), point(2, 3), point(3, 3)] },
			{},
		);
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[1][0]).toEqual({
			...empty,
			created: [point(2, 3)],
			updated: [point(1, 3), point(3, 3)],
		});
	});

	it("creates the latest snapshot when a direct update follows a store replacement", () => {
		const adapter = new FrameAdapter({});
		adapter.render({ ...empty, created: [point(1)] }, {});
		jest.advanceTimersToNextFrame();
		adapter.render({ ...empty, deletedIds: [1] }, {});
		adapter.renderFromStore({
			ids: [1],
			store: { has: () => true, copy: () => point(1, 2) },
			restyle: false,
			getStyles: () => ({}),
		});
		adapter.render({ ...empty, updated: [point(1, 3)] }, {});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[1][0]).toEqual({
			...empty,
			deletedIds: [1],
			created: [point(1, 3)],
		});
	});

	it("seeds a partial render queued during deletion against the committed layer", () => {
		const adapter = new FrameAdapter({});
		adapter.render({ ...empty, created: [point(1)] }, {});
		jest.advanceTimersToNextFrame();
		const next = { ...empty, created: [point(2)], unchanged: [point(1, 3)] };
		adapter.renderFrame.mockImplementationOnce(() => adapter.render(next, {}));
		adapter.render({ ...empty, deletedIds: [1] }, {});
		jest.advanceTimersToNextFrame();
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[2][0]).toEqual(next);
	});

	it("ignores stale snapshots and cancels a reentrant frame on clear", () => {
		const adapter = new FrameAdapter({});
		const render = (changes: Partial<TerraDrawChanges>) =>
			adapter.render({ ...empty, ...changes }, {});
		adapter.renderFrame.mockImplementationOnce(() =>
			render({ created: [point(4)] }),
		);
		render({ created: [point(0), point(1)] });
		render({
			updated: [point(0, 3)],
			deletedIds: [1],
			unchanged: [point(0), point(1), point(2)],
		});
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame.mock.calls[0][0]).toEqual({
			...empty,
			created: [point(0, 3)],
			unchanged: [point(2)],
		});
		expect(jest.getTimerCount()).toBe(1);
		adapter.clear();
		expect(jest.getTimerCount()).toBe(0);
		jest.advanceTimersToNextFrame();
		expect(adapter.renderFrame).toHaveBeenCalledTimes(1);
	});
});
