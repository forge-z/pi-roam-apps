# Pi Images

**0.1.0**

A still-image editor for **Pi Roam 1.12.0**. No generation, model calls, cloud service, agent tools or bundled codecs. The work happens in your browser, even if Pi runs on another machine.

## Make a copy

1. In a chat, open **Images** (under **Tools** if grouped), or run **Open Images**. Use **Choose image** to pick one local PNG, JPEG or GIF. The pane shows the detected format, displayed dimensions and file size. Don't drop private files into the chat.
2. Drag across the preview to select an area, use **Center square**, or enter **Left**, **Top**, width and height in whole pixels. The top-left corner is (0, 0). **Full image** resets the crop. Any crop change resets the copy size.
3. Choose copy dimensions and PNG or JPEG. **Keep proportions** links width and height. PNG can preserve transparency. JPEG is lossy; choose a quality level and expect white behind transparent pixels.
4. Click **Prepare copy**. Inspect the actual encoded result and size before choosing **Download**. Changes invalidate that copy. The suggested filename is `pi-image-copy.png` or `pi-image-copy.jpg`. Choose a new name if the browser asks to replace a file. **Clear** starts over.

**Still output only.** GIF and animated PNG use one browser-decoded frame, not the whole animation. No GIF export. The canvas re-encodes the pixels, not the source file; do not rely on retaining metadata, color profiles or bit depth. Input limits: 16 MiB, 8192 px per side, 16,777,216 pixels total. Output: 1–4096 px per side; larger crops initially shrink to fit. Requires a modern browser with ImageBitmap, Canvas and downloads. A browser may reject a file or a large canvas even within those bounds.

## Privacy and access

The server only registers **Images access**. The plugin does not upload the picture, read chat attachments or paths, add copies to the conversation, or keep a gallery. Each person works in their own browser, including in shared chats. The original is never written by the editor. Downloaded files are managed by your browser and OS. Clear the pane before sharing your screen. Switching chats, closing or unmounting the pane can discard unsaved work.

An admin can choose **Settings → Images access → Disable here** on a chat or project. This removes access there and below, including future chats. Restore it at the same place under **Disabled here → Enable**. The pane and download link go away when access is lost. A browser operation already started may finish; previous downloads are not canceled or erased.

## Installation and checks

Follow [SKILL.md](SKILL.md). Install only this plugin directory. With Node 26 and matching Pi Roam dependencies available, run from this directory:

```sh
node --test --test-concurrency=1 *.test.mjs
tsc --noEmit
pi-roam plugin check . --json
```

Tests use an isolated Pi test server and synthetic image headers with browser API doubles. They do not verify browser-specific codecs or a live installation. The session shortcut follows Pi Browser's pattern (MIT, [LICENSE.jan](LICENSE.jan)).
