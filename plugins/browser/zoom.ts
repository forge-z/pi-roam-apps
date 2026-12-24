// Local-only magnification. Never change Chromium's viewport to zoom a picture.
export function fit(width: number, height: number, room: { width: number; height: number }, zoom: number) {
	const scale = Math.min(1, room.width / width, room.height / height) * Math.min(3, Math.max(1, zoom));
	return { inlineSize: width * scale, blockSize: height * scale };
}
export function centered(offset: number, visible: number, before: number, after: number) {
	if (before <= 0 || after <= visible) return 0;
	const center = before <= visible ? 0.5 : (offset + visible / 2) / before;
	return Math.max(0, Math.min(after - visible, center * after - visible / 2));
}
