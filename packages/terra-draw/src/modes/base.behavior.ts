import {
	Project,
	Projection,
	TerraDrawGeoJSONStore,
	Unproject,
} from "../common";

export type BehaviorConfig = {
	store: TerraDrawGeoJSONStore;
	mode: string;
	project: Project;
	unproject: Unproject;
	pointerDistance: number;
	coordinatePrecision: number;
	projection: Projection;
	undoRedoMaxStackSize?: number;
};

export class TerraDrawModeBehavior {
	protected store: TerraDrawGeoJSONStore;
	protected mode: string;
	protected project: Project;
	protected unproject: Unproject;
	protected get pointerDistance() {
		return this.behaviorConfig.pointerDistance;
	}
	protected coordinatePrecision: number;
	protected projection: Projection;
	protected undoRedoMaxStackSize?: number;

	constructor(private readonly behaviorConfig: BehaviorConfig) {
		const {
			store,
			mode,
			project,
			unproject,
			coordinatePrecision,
			projection,
			undoRedoMaxStackSize,
		} = behaviorConfig;
		this.store = store;
		this.mode = mode;
		this.project = project;
		this.unproject = unproject;
		this.coordinatePrecision = coordinatePrecision;
		this.projection = projection;
		this.undoRedoMaxStackSize = undoRedoMaxStackSize;
	}
}
