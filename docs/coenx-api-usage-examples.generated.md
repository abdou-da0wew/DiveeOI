# Coenx server tool usage templates

> Generated from the canonical server tool schemas. These are non-executable scaffolds: replace every string placeholder with real project data and validate the request before execution. Only required parameters are included; optional parameters are intentionally omitted.

## coenx_sandbox_exec

Run a POSIX command only inside the Coenx OS sandbox. Virtual mounts: /workspace (read-only project), /inputs (read-only session attachments), /docs (read-only internal docs), /artifacts (writable 64 MiB size-limited temporary filesystem), and private 32 MiB /tmp. Write generated files under /artifacts; they are transferred over a private output channel into the session artifact catalog and returned by artifact ID, never by host path. Output import is limited to 64 MiB and 128 files per call; the catalog enforces a 1 GiB per-session quota. Runtime limits: 1 GiB virtual address space, 120 CPU seconds, 256 open file descriptors, 64 MiB maximum file size, 30 second default wall timeout (120 seconds maximum). Network, host home, sibling sessions, host devices, and host filesystem paths are not mounted. Linux Bubblewrap and prlimit are required; execution fails closed when isolation is unavailable. This is separate from the normal shell and filesystem tools.

- Schema SHA-256: ac1a5c8fa7d7ee457a523194f6fb73d8ee3c62d955d56fec932915fddbb95bb9
- Required parameter template:

```json
{
  "command": "<replace with command>"
}
```

## coenx_video_capabilities

Coenx Video capability matrix + environment probe (renderers, nodes, fonts, ffmpeg). Call before authoring. Server-agent workflow: (1) this probe, (2) author CML/JSON using the project Coenx skills, (3) coenx_video_validate, (4) coenx_video_check_frame for representative frames, then (5) coenx_video_export or coenx_video_pack/coenx_video_lesson. This server registry does not expose the session-runner-only preview or reference tools.

- Schema SHA-256: 5911d3897562c871fbacfc8978adc0db1e7be82d67e27949080f5f4a7e25a145
- Required parameter template:

```json
{}
```

## coenx_video_check_audio

Verify an audio track (standalone or inside a video): stream presence, duration, mean/max volume, silence verdict.

- Schema SHA-256: f8fb8ec27ba92828231cd3593221f520b5b60b45dadf55c2e24683b5bae9479e
- Required parameter template:

```json
{
  "path": "<replace with path>"
}
```

## coenx_video_check_frame

Extract and inspect ONE frame of a rendered video: non-blank luma/saturation checks + per-frame verdict (frame-by-frame QA).

- Schema SHA-256: 9fc6c081fc8cc104387e9b54c089e010af71d11e7e4110e315e9aacced9349ae
- Required parameter template:

```json
{
  "path": "<replace with path>"
}
```

## coenx_video_check_video

Verify a rendered video: streams, duration, fps, resolution, black/blank segments (blackdetect), frozen frames (freezedetect). Returns a verdict.

- Schema SHA-256: 1b67c0d11055c7db9e4161618a8e0c38b04f9f8ef4465e89af999f6b9a136825
- Required parameter template:

```json
{
  "path": "<replace with path>"
}
```

## coenx_video_export

Render a Coenx CML project with coenx_video_export: format coenx4 (interactive container, default, auto-opens in the Coenx side tab) or mp4 (plain video). Validates first; rejects unbundled fonts. Profiles: low 720p24 fast drafts, balanced 1080p30 default, quality 2160p60 finals. MP4 uses the native Cairo renderer; keep finished pieces at or below 30 seconds at balanced. For style guidance, use .agents/skills/coenx-video-styles and docs/research/motion-graphics. coenx_video_reference belongs to the separate session-runner tool surface and is not registered in this server-agent registry.

- Schema SHA-256: f570cb0e87c6ee1e691d4765c95ddc957ca210a53bc396058277121790bf7a5b
- Required parameter template:

```json
{
  "cml": "<replace with cml>"
}
```

## coenx_video_lesson

Pack a Coenx CML lesson into a self-contained .coenx4 container (embedded media + fonts + player) in renders/<name>.coenx4. Plays in the app CoenX Player tab. Declare interactions (click/timer triggers, set/goto/show/hide actions) so the lesson is playable, and validate before packing.

- Schema SHA-256: e5351e1c70bf7fc8d769e69d765321fe1f9c6314d4752db4aaa21a571ab7802c
- Required parameter template:

```json
{
  "cml": "<replace with cml>"
}
```

## coenx_video_make_audio

Render a spoken narration WAV through the authenticated local Voice gateway. The server controls the gateway destination; the model cannot supply a URL. Existing WAV files are preserved unless overwrite=true. Returns a saved file path to reference from CML <audio> sources.

- Schema SHA-256: f20bc7ca1962feb6c4499c4710b582126d200cd0f74e3f13b09ede4c425510e5
- Required parameter template:

```json
{
  "text": "<replace with text>"
}
```

## coenx_video_pack

Pack a Coenx CML project into a self-contained .coenx4 container (embedded media + fonts + standalone player) in renders/<name>.coenx4. Declare interactions (click/timer triggers, set/goto/show/hide actions) and validate before packing; interactive backends support buttons, inputs, selects and bound state.

- Schema SHA-256: e5351e1c70bf7fc8d769e69d765321fe1f9c6314d4752db4aaa21a571ab7802c
- Required parameter template:

```json
{
  "cml": "<replace with cml>"
}
```

## coenx_video_validate

Compile + validate a Coenx CML project (markup/css/js) WITHOUT rendering. Reports composition summary, validation issues and font-fallback audit (unknown families -> recommended bundled fallback). Iterate until zero issues, then use coenx_video_check_frame to inspect representative frames before exporting or packing. Never export an unvalidated composition.

- Schema SHA-256: 8a80c4f022a6adc2705e2cbb26404b5e43ecab65ae45e6e267314aee95ed6c24
- Required parameter template:

```json
{
  "cml": "<replace with cml>"
}
```

## coenx_video_verify

Full pipeline verification of a render/container: file integrity, streams, frame spot-checks, audio checks, and (for .coenx4) container manifest validation. One consolidated verdict.

- Schema SHA-256: 5dcde8b2fe1e6dcd6391cf927dc34cdab2cf0af8e9ba92381ad0a8079d422ed8
- Required parameter template:

```json
{
  "path": "<replace with path>"
}
```
