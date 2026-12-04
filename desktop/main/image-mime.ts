export function imageMime(data: Buffer) {
  const hex = data.subarray(0, 12).toString("hex");
  return hex.startsWith("89504e470d0a1a0a")
    ? "image/png"
    : hex.startsWith("ffd8ff")
      ? "image/jpeg"
      : data
            .subarray(0, 6)
            .toString()
            .match(/^GIF8[79]a$/)
        ? "image/gif"
        : data.subarray(0, 4).toString() === "RIFF" &&
            data.subarray(8, 12).toString() === "WEBP"
          ? "image/webp"
          : undefined;
}
