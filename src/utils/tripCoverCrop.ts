export const TRIP_COVER_ASPECT_WIDTH = 9;
export const TRIP_COVER_ASPECT_HEIGHT = 19.5;
export const TRIP_COVER_OUTPUT_WIDTH = 540;
export const TRIP_COVER_OUTPUT_HEIGHT = 1170;
export const TRIP_COVER_MAX_BYTES = 120 * 1024;
export const TRIP_COVER_CROP_MIN_ZOOM = 1;
export const TRIP_COVER_CROP_MAX_ZOOM = 2.5;

export interface TripCoverCropTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface TripCoverPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  mode: "horizontal-crop" | "blurred-vertical-fill";
}

export const DEFAULT_TRIP_COVER_CROP: TripCoverCropTransform = {
  zoom: TRIP_COVER_CROP_MIN_ZOOM,
  offsetX: 0,
  offsetY: 0,
};

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

export const clampTripCoverCrop = (
  transform: TripCoverCropTransform,
): TripCoverCropTransform => ({
  zoom: clamp(transform.zoom, TRIP_COVER_CROP_MIN_ZOOM, TRIP_COVER_CROP_MAX_ZOOM),
  offsetX: clamp(transform.offsetX, -1, 1),
  offsetY: clamp(transform.offsetY, -1, 1),
});

export const getTripCoverPlacement = (
  sourceWidth: number,
  sourceHeight: number,
  transform: TripCoverCropTransform,
  outputWidth = TRIP_COVER_OUTPUT_WIDTH,
  outputHeight = TRIP_COVER_OUTPUT_HEIGHT,
): TripCoverPlacement => {
  if (
    !Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) ||
    sourceWidth <= 0 || sourceHeight <= 0 ||
    !Number.isFinite(outputWidth) || !Number.isFinite(outputHeight) ||
    outputWidth <= 0 || outputHeight <= 0
  ) {
    throw new Error("照片尺寸無效，請改選其他照片。");
  }

  const safeTransform = clampTripCoverCrop(transform);
  const outputAspect = outputWidth / outputHeight;
  const sourceAspect = sourceWidth / sourceHeight;
  const aspectTolerance = 0.035;
  const mode = sourceAspect > outputAspect * (1 + aspectTolerance)
    ? "horizontal-crop"
    : sourceAspect < outputAspect * (1 - aspectTolerance)
      ? "blurred-vertical-fill"
      : "horizontal-crop";
  const baseScale = mode === "horizontal-crop"
    ? outputHeight / sourceHeight
    : outputWidth / sourceWidth;
  const scale = baseScale * safeTransform.zoom;
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  const overflowX = Math.max(0, width - outputWidth);
  const overflowY = Math.max(0, height - outputHeight);

  return {
    x: (outputWidth - width) / 2 - safeTransform.offsetX * overflowX / 2,
    y: (outputHeight - height) / 2 - safeTransform.offsetY * overflowY / 2,
    width,
    height,
    mode,
  };
};
