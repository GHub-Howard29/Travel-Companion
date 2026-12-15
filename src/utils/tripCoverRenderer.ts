import {
  getTripCoverPlacement,
  type TripCoverCropTransform,
} from "./tripCoverCrop";

export const drawTripCover = (
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  transform: TripCoverCropTransform,
): void => {
  const outputWidth = context.canvas.width;
  const outputHeight = context.canvas.height;
  if (outputWidth <= 0 || outputHeight <= 0) {
    throw new Error("封面預覽尺寸無效。");
  }

  context.clearRect(0, 0, outputWidth, outputHeight);

  const foreground = getTripCoverPlacement(sourceWidth, sourceHeight, transform, outputWidth, outputHeight);

  if (foreground.mode === "blurred-vertical-fill") {
    const backgroundScale = Math.max(outputWidth / sourceWidth, outputHeight / sourceHeight) * 1.12;
    const backgroundWidth = sourceWidth * backgroundScale;
    const backgroundHeight = sourceHeight * backgroundScale;
    const fillHeight = Math.max(0, (outputHeight - foreground.height) / 2);
    const blurRadius = Math.max(10, Math.round(Math.min(outputWidth, outputHeight) * 0.035));
    context.save();
    context.beginPath();
    context.rect(0, 0, outputWidth, fillHeight);
    context.rect(0, outputHeight - fillHeight, outputWidth, fillHeight);
    context.clip();
    context.filter = `blur(${blurRadius}px)`;
    context.drawImage(
      image,
      (outputWidth - backgroundWidth) / 2,
      (outputHeight - backgroundHeight) / 2,
      backgroundWidth,
      backgroundHeight,
    );
    context.restore();
    context.fillStyle = "rgba(15, 23, 42, 0.08)";
    context.fillRect(0, 0, outputWidth, fillHeight);
    context.fillRect(0, outputHeight - fillHeight, outputWidth, fillHeight);
  }

  context.save();
  context.beginPath();
  context.rect(0, 0, outputWidth, outputHeight);
  context.clip();
  context.drawImage(image, foreground.x, foreground.y, foreground.width, foreground.height);
  context.restore();
};
