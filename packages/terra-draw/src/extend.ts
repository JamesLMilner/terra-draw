export { TerraDrawFrameAdapter } from "./common/frame.adapter";
export {
	GeoJSONSourceCache,
	type SourceChanges,
} from "./common/geojson-source-cache";
import { TerraDrawBaseAdapter, BaseAdapterConfig } from "./common/base.adapter";
import {
	Cursor,
	HexColorStyling,
	NumericStyling,
	SELECT_PROPERTIES,
	TerraDrawCallbacks,
} from "./common";
import {
	BaseModeOptions,
	CustomStyling,
	TerraDrawBaseDrawMode,
	TerraDrawBaseSelectMode,
} from "./modes/base.mode";
import { FeatureId, GeoJSONStore } from "./store/store";
import { getDefaultStyling } from "./util/styling";

// This object allows 3rd party developers to
// extend these abstract classes and create there
// own modes and adapters
export {
	GeoJSONStore,
	TerraDrawBaseDrawMode,
	TerraDrawBaseSelectMode,
	TerraDrawBaseAdapter,
	getDefaultStyling,
	SELECT_PROPERTIES,

	// Types
	type FeatureId,
	type Cursor,
	type BaseModeOptions,
	type CustomStyling,
	type NumericStyling,
	type HexColorStyling,
	type TerraDrawCallbacks,
	type BaseAdapterConfig,
};
