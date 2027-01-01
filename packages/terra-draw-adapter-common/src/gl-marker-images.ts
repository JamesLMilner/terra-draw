// Both GL libraries accept ImageData, so resize once without encoding and
// loading a second image. IDs belong to this adapter's layer prefix.
interface ImageMap {
	hasImage(id: string): boolean;
	addImage(id: string, image: ImageData): void;
	removeImage(id: string): void;
}

export class GLMarkerImages {
	private nextId = 0;
	private images = new Map<
		string,
		{ id: string; state: "loading" | "loaded" | "failed" }
	>();

	constructor(
		private map: ImageMap,
		private prefix: string,
	) {}

	get(url: string, width: number, height: number) {
		const key = `${width}x${height}:${url}`;
		// Retry a failed request under the same ID so existing features recover too.
		let entry = this.images.get(key);
		if (entry && entry.state !== "failed") return entry.id;
		if (!entry) {
			let id: string;
			do {
				id = `${this.prefix}-marker-${this.nextId++}`;
			} while (this.map.hasImage(id));
			entry = { id, state: "loading" };
			this.images.set(key, entry);
		}
		entry.state = "loading";
		const { id } = entry;
		const image = new Image();
		image.crossOrigin = "anonymous";
		image.onerror = () => {
			entry.state = "failed";
		};
		image.onload = () => {
			// A late callback may belong to a previous registration.
			if (this.images.get(key) !== entry || this.map.hasImage(id)) return;
			const canvas = document.createElement("canvas");
			canvas.width = Math.max(1, Math.round(width));
			canvas.height = Math.max(1, Math.round(height));
			const context = canvas.getContext("2d");
			if (!context) {
				entry.state = "failed";
				return;
			}
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
			this.map.addImage(
				id,
				context.getImageData(0, 0, canvas.width, canvas.height),
			);
			entry.state = "loaded";
		};
		image.src = url;
		return id;
	}

	clear() {
		for (const { id, state } of this.images.values()) {
			if (state === "loaded" && this.map.hasImage(id)) this.map.removeImage(id);
		}
		this.images.clear();
	}
}
