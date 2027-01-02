import { Feature, Point, Polygon, LineString } from "geojson";
import { uuid4 } from "../util/id";
import { SpatialIndex } from "./spatial-index/spatial-index";
import { isValidTimestamp } from "./store-feature-validation";
import { isValidJSONValue } from "./valid-json";
import { Validation } from "../common";

export type JSON = string | number | boolean | null | JSONArray | JSONObject;

export interface JSONObject {
	[member: string]: JSON;
}
type JSONArray = Array<JSON>;

type DefinedProperties = Record<string, JSON>;

export type GeoJSONStoreGeometries = Polygon | LineString | Point;

export type BBoxPolygon = Feature<Polygon, DefinedProperties>;

export type GeoJSONStoreFeatures<
	G extends GeoJSONStoreGeometries = GeoJSONStoreGeometries,
> = Feature<G, DefinedProperties>;

export type StoreValidation = {
	id?: FeatureId;
} & ReturnType<Validation>;

type StoreChangeEvents = "delete" | "create" | "update" | "styling";

export type StoreChangeHandler<OnChangeContext> = (
	ids: FeatureId[],
	change: StoreChangeEvents,
	context?: OnChangeContext,
) => void;

export type FeatureId = string | number;

export type IdStrategy<Id extends FeatureId> = {
	isValidId: (id: Id) => boolean;
	getId: () => Id;
};

type GeoJSONStoreConfig<Id extends FeatureId> = {
	idStrategy?: IdStrategy<Id>;
	tracked?: boolean;
};

export const defaultIdStrategy = {
	getId: <FeatureId>() => uuid4() as FeatureId,
	isValidId: (id: FeatureId) => typeof id === "string" && id.length === 36,
};

const geometryContext: JSONObject = { target: "geometry" };
const propertiesContext: JSONObject = { target: "properties" };

export class GeoJSONStore<
	OnChangeContext extends JSONObject | undefined,
	Id extends FeatureId = FeatureId,
> {
	constructor(config?: GeoJSONStoreConfig<Id>) {
		this.store = {};
		this.spatialIndex = new SpatialIndex();

		// Setting tracked has to happen first
		// because we use it in featureValidation
		this.tracked = config && config.tracked === false ? false : true;
		this.idStrategy =
			config && config.idStrategy ? config.idStrategy : defaultIdStrategy;
	}

	public idStrategy: IdStrategy<Id>;

	private tracked: boolean;

	private spatialIndex: SpatialIndex;

	private store: {
		[key: FeatureId]: GeoJSONStoreFeatures;
	};

	// Default to no-op
	private _onChange: StoreChangeHandler<OnChangeContext | undefined> = () => {};

	private clone<T>(obj: T): T {
		return JSON.parse(JSON.stringify(obj));
	}

	// Flat properties need only a shallow copy. Use the JSON path for nested
	// values and anything that JSON serialization would omit or convert.
	private cloneProperties(properties: DefinedProperties): DefinedProperties {
		for (const key in properties) {
			const value = properties[key];
			if (
				key === "__proto__" ||
				(value !== null &&
					typeof value !== "string" &&
					typeof value !== "boolean" &&
					!Number.isFinite(value)) ||
				Object.is(value, -0)
			) {
				return this.clone(properties);
			}
		}
		return { ...properties };
	}

	private clonePosition(position: number[]): number[] {
		// Preserve the same number conversions as copyAll's JSON round trip.
		for (const value of position) {
			if (!Number.isFinite(value) || Object.is(value, -0)) {
				return this.clone(position);
			}
		}
		return position.slice();
	}

	// Copy coordinate arrays directly on the edit and render paths. Geometries
	// with a bbox or foreign members still need a deep copy of those fields.
	private cloneGeometry(
		geometry: GeoJSONStoreGeometries,
	): GeoJSONStoreGeometries {
		if (Object.keys(geometry).length !== 2) {
			return this.clone(geometry);
		}
		switch (geometry.type) {
			case "Point":
				return {
					type: "Point",
					coordinates: this.clonePosition(geometry.coordinates),
				};
			case "LineString":
				return {
					type: "LineString",
					coordinates: geometry.coordinates.map((position) =>
						this.clonePosition(position),
					),
				};
			case "Polygon":
				return {
					type: "Polygon",
					coordinates: geometry.coordinates.map((ring) =>
						ring.map((position) => this.clonePosition(position)),
					),
				};
			default:
				return this.clone(geometry);
		}
	}

	getId(): FeatureId {
		return this.idStrategy.getId();
	}

	has(id: FeatureId): boolean {
		return Boolean(this.store[id]);
	}

	load(
		data: GeoJSONStoreFeatures[],
		featureValidation?: (
			feature: unknown,
			tracked?: boolean,
		) => StoreValidation,
		afterFeatureAdded?: (feature: GeoJSONStoreFeatures) => void,
		context?: OnChangeContext,
	): StoreValidation[] {
		if (data.length === 0) {
			return [];
		}

		// Properties must be checked before cloning, as cloning silently drops or converts invalid JSON values.
		// As in updateFeatureProperties, a top level undefined value is allowed
		const invalidProperties = data.map((feature) =>
			featureValidation
				? Object.entries(feature?.properties ?? {}).find(
						([, value]) => value !== undefined && !isValidJSONValue(value),
					)?.[0]
				: undefined,
		);

		// We don't want to update the original data
		let clonedInputFeatures = this.clone(
			data.map((feature, index) =>
				invalidProperties[index] === undefined
					? feature
					: { ...feature, properties: {} },
			),
		);

		const validations: StoreValidation[] = []; // The list of validations that we will return
		const createdFeatures: GeoJSONStoreFeatures[] = []; // Keep track of the features we created

		// We filter out the features that are not valid and do not add them to the store
		clonedInputFeatures = clonedInputFeatures.filter((feature, index) => {
			if (feature.id === undefined || feature.id === null) {
				feature.id = this.idStrategy.getId();
			}

			const id = feature.id as FeatureId;
			if (invalidProperties[index] !== undefined) {
				validations.push({
					id,
					valid: false,
					reason: `Invalid JSON value provided for property ${invalidProperties[index]}`,
				});
				return false;
			}

			if (featureValidation) {
				const validation = featureValidation(feature);

				// Generic error handling if the featureValidation function
				// does not throw something more specific itself
				if (!validation.valid) {
					validations.push({ id, valid: false, reason: validation.reason });
					return false;
				}
			}

			if (this.tracked) {
				if (!feature.properties.createdAt) {
					feature.properties.createdAt = +new Date();
				} else {
					const valid = isValidTimestamp(feature.properties.createdAt);
					if (!valid) {
						validations.push({
							id: feature.id as FeatureId,
							valid: false,
							reason: "createdAt is not a valid numeric timestamp",
						});
						return false;
					}
				}

				if (!feature.properties.updatedAt) {
					feature.properties.updatedAt = +new Date();
				} else {
					const valid = isValidTimestamp(feature.properties.updatedAt);
					if (!valid) {
						validations.push({
							id: feature.id as FeatureId,
							valid: false,
							reason: "updatedAt is not a valid numeric timestamp",
						});
						return false;
					}
				}
			}

			// We have to be sure that the feature does not already exist with this ID
			if (this.has(id)) {
				validations.push({
					id,
					valid: false,
					reason: `Feature already exists with this id: ${id}`,
				});
				return false;
			}

			this.store[id] = feature;

			createdFeatures.push(feature);

			validations.push({ id, valid: true });

			// Feature is valid so keep it in the list
			return true;
		});

		this.spatialIndex.load(clonedInputFeatures);

		// The list of changes that we will trigger to onChange
		const changes = createdFeatures.map(({ id }) => id as FeatureId);

		// Only trigger onChange with a 'create' change type if we have actually created features
		if (changes.length > 0) {
			this._onChange(changes, "create", context);

			if (afterFeatureAdded) {
				createdFeatures.forEach((feature) => {
					afterFeatureAdded(feature);
				});
			}
		}

		return validations;
	}

	search(
		bbox: BBoxPolygon,
		filter?: (feature: GeoJSONStoreFeatures) => boolean,
	) {
		const features = this.spatialIndex.search(bbox).map((id) => this.store[id]);
		if (filter) {
			return this.clone(features.filter(filter));
		} else {
			return this.clone(features);
		}
	}

	registerOnChange(onChange: StoreChangeHandler<OnChangeContext | undefined>) {
		this._onChange = (ids, change, context) => {
			onChange(ids, change, context);
		};
	}

	getGeometryCopy<T extends GeoJSONStoreGeometries>(id: FeatureId): T {
		const feature = this.store[id];
		if (!feature) {
			throw new Error(
				`No feature with this id (${id}), can not get geometry copy`,
			);
		}
		return this.cloneGeometry(feature.geometry) as T;
	}

	getPropertiesCopy(id: FeatureId) {
		const feature = this.store[id];
		if (!feature) {
			throw new Error(
				`No feature with this id (${id}), can not get properties copy`,
			);
		}
		return this.cloneProperties(feature.properties);
	}

	updateProperty(
		propertiesToUpdate: {
			id: FeatureId;
			property: string;
			value: JSON | undefined;
		}[],
		context?: OnChangeContext,
	): void {
		const ids: Set<FeatureId> = new Set();
		propertiesToUpdate.forEach(({ id, property, value }) => {
			const feature = this.store[id];

			if (!feature) {
				throw new Error(
					`No feature with this (${id}), can not update geometry`,
				);
			}

			if (feature.properties[property] === value) {
				// If the value is the same, we don't need to update
				return;
			}

			ids.add(id);

			if (value === undefined) {
				delete feature.properties[property];
			} else {
				feature.properties[property] = value;
			}

			// Update the time the feature was updated
			if (this.tracked) {
				feature.properties.updatedAt = +new Date();
			}
		});

		if (this._onChange && ids.size > 0) {
			this._onChange(
				// NOTE: We use Array.from to convert Set to Array because microbundle cannot handle spreading Sets
				Array.from(ids),
				"update",
				context
					? { ...context, ...propertiesContext }
					: (propertiesContext as OnChangeContext),
			);
		}
	}

	updateGeometry(
		geometriesToUpdate: { id: FeatureId; geometry: GeoJSONStoreGeometries }[],
		context?: OnChangeContext,
	): void {
		const ids: Set<FeatureId> = new Set();
		geometriesToUpdate.forEach(({ id, geometry }) => {
			ids.add(id);

			const feature = this.store[id];

			if (!feature) {
				throw new Error(
					`No feature with this (${id}), can not update geometry`,
				);
			}

			feature.geometry = this.cloneGeometry(geometry);

			this.spatialIndex.update(feature);

			// Update the time the feature was updated
			if (this.tracked) {
				feature.properties.updatedAt = +new Date();
			}
		});

		if (this._onChange && ids.size > 0) {
			this._onChange(
				// NOTE: We use Array.from to convert Set to Array because microbundle cannot handle spreading Sets
				Array.from(ids),
				"update",
				context
					? { ...context, ...geometryContext }
					: (geometryContext as OnChangeContext),
			);
		}
	}

	create<Id extends FeatureId>(
		features: {
			geometry: GeoJSONStoreGeometries;
			properties?: JSONObject;
		}[],
		context?: OnChangeContext,
	): Id[] {
		const ids: FeatureId[] = [];
		features.forEach(({ geometry, properties }) => {
			let createdAt;
			let createdProperties = { ...properties };

			if (this.tracked) {
				createdAt = +new Date();

				if (properties) {
					createdProperties.createdAt =
						typeof properties.createdAt === "number"
							? properties.createdAt
							: createdAt;
					createdProperties.updatedAt =
						typeof properties.updatedAt === "number"
							? properties.updatedAt
							: createdAt;
				} else {
					createdProperties = { createdAt, updatedAt: createdAt };
				}
			}

			const id = this.getId();
			const feature = {
				id,
				type: "Feature",
				geometry,
				properties: createdProperties,
			} as GeoJSONStoreFeatures;

			this.store[id] = feature;
			this.spatialIndex.insert(feature);

			ids.push(id);
		});

		if (this._onChange) {
			this._onChange([...ids], "create", context);
		}

		return ids as Id[];
	}

	delete(ids: FeatureId[], context?: OnChangeContext): void {
		ids.forEach((id) => {
			if (this.store[id]) {
				delete this.store[id];
				this.spatialIndex.remove(id as FeatureId);
			} else {
				throw new Error(`No feature with id ${id}, can not delete`);
			}
		});

		if (this._onChange) {
			this._onChange([...ids], "delete", context);
		}
	}

	copy(id: FeatureId): GeoJSONStoreFeatures {
		const feature = this.store[id];
		if (!feature || Object.keys(feature).length !== 4) {
			return this.clone(feature);
		}
		return {
			id: feature.id,
			type: feature.type,
			geometry: this.cloneGeometry(feature.geometry),
			properties: this.cloneProperties(feature.properties),
		};
	}

	copyAll(): GeoJSONStoreFeatures[] {
		return this.clone(Object.keys(this.store).map((id) => this.store[id]));
	}

	copyAllWhere(
		equals: (properties: JSONObject) => boolean,
	): GeoJSONStoreFeatures[] {
		return this.clone(
			Object.keys(this.store)
				.map((id) => this.store[id])
				.filter((feature) => {
					return feature.properties && equals(feature.properties);
				}),
		);
	}

	clear(context: OnChangeContext): void {
		const keys = Object.keys(this.store);
		this.store = {};
		this.spatialIndex.clear();
		this._onChange(keys, "delete", context);
	}

	size(): number {
		return Object.keys(this.store).length;
	}
}
