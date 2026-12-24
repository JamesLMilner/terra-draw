/** @jest-environment jsdom */
import {
	TerraDraw,
	TerraDrawPointMode,
	type TerraDrawChanges,
	type TerraDrawStylingFunction,
	type GeoJSONStoreFeatures,
} from "terra-draw";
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
