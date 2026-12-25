const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"], [role="textbox"]'
const SEMANTIC_SELECTOR = [
  "[data-coenx-semantic]",
  "button[data-coenx-node]",
  "input[data-coenx-node]",
  "textarea[data-coenx-node]",
  "select[data-coenx-node]",
].join(", ")

export function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(EDITABLE_SELECTOR)
}

export function isSemanticTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(SEMANTIC_SELECTOR)
}

export function isButtonActivationTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('button, [role="button"]')
}

export function isDisabledSemanticNode(root: ParentNode, targetId: string) {
  for (const element of root.querySelectorAll<HTMLElement>("[data-coenx-node]")) {
    if (element.dataset.coenxNode !== targetId) continue
    return (
      element.getAttribute("aria-disabled") === "true" ||
      ("disabled" in element && Boolean((element as HTMLButtonElement).disabled))
    )
  }
  return false
}
