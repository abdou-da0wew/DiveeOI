export function isPrimaryPointer(event: PointerEvent) {
  return event.pointerType === "touch" || (event.isPrimary && event.button === 0)
}

export function isCaptureNotFound(error: unknown) {
  return error instanceof DOMException && error.name === "NotFoundError"
}
