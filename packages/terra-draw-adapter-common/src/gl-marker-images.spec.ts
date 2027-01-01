/** @jest-environment jsdom */
import { GLMarkerImages } from "./gl-marker-images";

it("retries a failed marker under the ID already referenced by other features", () => {
	const images: HTMLImageElement[] = [];
	const constructor = jest.spyOn(window, "Image").mockImplementation(() => {
		const image = document.createElement("img");
		images.push(image);
		return image;
	});
	try {
		const cache = new GLMarkerImages(
			{ hasImage: () => false, addImage: jest.fn(), removeImage: jest.fn() },
			"draw",
		);
		const id = cache.get("icon.png", 16, 16);
		images[0].dispatchEvent(new Event("error"));
		expect(cache.get("icon.png", 16, 16)).toBe(id);
		expect(cache.get("icon.png", 16, 16)).toBe(id);
		expect(images).toHaveLength(2);
	} finally {
		constructor.mockRestore();
	}
});
