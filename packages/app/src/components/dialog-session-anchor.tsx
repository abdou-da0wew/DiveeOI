import { Dialog } from "@diveeoi/ui/v2/dialog-v2"
import { Icon as IconV2 } from "@diveeoi/ui/v2/icon"
import { Icon } from "@diveeoi/ui/icon"
import { Spinner } from "@diveeoi/ui/spinner"
import { For, Match, Show, Switch, createResource } from "solid-js"
import { useServerSDK } from "@/context/server-sdk"
import { useLanguage } from "@/context/language"

/**
 * Read-only view of the session's working memory.
 *
 * The anchor is what the agent carries in place of compacted history, so showing it is the
 * honest way to answer "what does it think it's doing" - and every entry carries a ref that
 * resolves to the original message, so a claim here is always checkable rather than something
 * the user has to take on trust.
 */

/** Mirrors the server's AnchorTree. Decoded defensively: the tree is stored verbatim. */
type Entry = { ref: string; label: string }
type Tree = {
  objective?: { ref: string; label?: string }
  status?: { ref: string; label?: string }
  decisions?: Entry[]
  files?: Entry[]
  open_questions?: Entry[]
  open_todos?: { content: string }[]
}

const list = (value: unknown): Entry[] => {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) =>
    item && typeof item === "object" && typeof (item as Entry).ref === "string" && typeof (item as Entry).label === "string"
      ? [item as Entry]
      : [],
  )
}

const todos = (value: unknown): Entry[] => {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) =>
    item && typeof item === "object" && typeof (item as { content?: unknown }).content === "string"
      ? [{ ref: "", label: (item as { content: string }).content }]
      : [],
  )
}

const text = (value: unknown): string | undefined => {
  if (!value || typeof value !== "object") return undefined
  const label = (value as { label?: unknown }).label
  return typeof label === "string" ? label : undefined
}

const Section = (section: { title: string; entries?: Entry[]; count?: boolean }) => (
  <Show when={(section.entries?.length ?? 0) > 0}>
    <div class="flex min-w-0 flex-col gap-2">
      <div class="flex items-center gap-x-2">
        <span class="text-13-medium text-text-weak">{section.title}</span>
        <Show when={section.count}>
          <span class="text-12-regular text-text-weak">{section.entries?.length ?? 0}</span>
        </Show>
      </div>
      <div class="flex flex-col gap-2">
        <For each={section.entries}>
          {(entry) => (
            <div class="flex min-w-0 flex-col gap-1">
              <span class="text-14-regular text-text-base">{entry.label}</span>
              <Show when={entry.ref}>
                {(ref) => (
                  <code class="text-12-regular text-text-weak w-fit max-w-full truncate rounded bg-transparent px-0">
                    {ref()}
                  </code>
                )}
              </Show>
            </div>
          )}
        </For>
      </div>
    </div>
  </Show>
)

export function DialogSessionAnchor(props: { sessionID: string }) {
  const serverSDK = useServerSDK()
  const language = useLanguage()

  // A failed read renders as "no anchor" rather than an error toast: this panel is informational,
  // and an outage here should not interrupt the user's work.
  const [result] = createResource(
    () => props.sessionID,
    async (sessionID) => {
      const res = await serverSDK().client.session.anchor.list({ sessionID })
      return res.data?.anchors ?? []
    },
  )

  return (
    <Dialog
      title={language.t("session.anchor.title")}
      description={language.t("session.anchor.footer")}
      size="large"
    >
      <div class="flex min-w-0 flex-1 flex-col gap-4 px-4 pb-4">
        <Switch>
          <Match when={result.loading}>
            <div class="text-14-regular text-text-base flex items-center gap-x-2">
              <Spinner />
              <span>{language.t("common.loading")}</span>
            </div>
          </Match>

          <Match when={(result.latest ?? []).length === 0}>
            <div class="flex flex-col items-center gap-3 py-10 text-center">
              <IconV2 name="brain" />
              <div class="text-14-regular text-text-soft max-w-sm">{language.t("session.anchor.empty")}</div>
            </div>
          </Match>

          <Match when={true}>
            <For each={result.latest ?? []}>
              {(anchor, index) => {
                const tree = (): Tree => (anchor.tree ?? {}) as Tree
                return (
                  <div class="flex min-w-0 flex-col gap-4 rounded-lg border border-border-weak-base p-4">
                    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span class="text-13-medium text-text-strong">
                        {index() === 0
                          ? language.t("session.anchor.current")
                          : language.t("session.anchor.epoch", { epoch: anchor.epoch })}
                      </span>
                      <Show when={anchor.degraded}>
                        <span class="text-12-regular text-text-critical flex items-center gap-x-1">
                          <Icon name="circle-ban-sign" class="text-icon-critical-base" />
                          {language.t("session.anchor.degraded")}
                        </span>
                      </Show>
                    </div>

                    <Show when={text(tree().objective) ?? tree().objective?.ref}>
                      {(objective) => (
                        <div class="flex flex-col gap-1">
                          <div class="text-13-medium text-text-weak">
                            {language.t("session.anchor.objective")}
                          </div>
                          <div class="text-14-regular text-text-base">{objective()}</div>
                        </div>
                      )}
                    </Show>

                    <Show when={text(tree().status) ?? tree().status?.ref}>
                      {(status) => (
                        <div class="flex flex-col gap-1">
                          <div class="text-13-medium text-text-weak">{language.t("session.anchor.status")}</div>
                          <div class="text-14-regular text-text-base">{status()}</div>
                        </div>
                      )}
                    </Show>

                    <div class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                      <Section title={language.t("session.anchor.decisions")} entries={list(tree().decisions)} count />
                      <Section title={language.t("session.anchor.files")} entries={list(tree().files)} count />
                      <Section
                        title={language.t("session.anchor.openQuestions")}
                        entries={list(tree().open_questions)}
                        count
                      />
                      <Section
                        title={language.t("session.anchor.openTodos")}
                        entries={todos(tree().open_todos)}
                        count
                      />
                    </div>
                  </div>
                )
              }}
            </For>
          </Match>
        </Switch>
      </div>
    </Dialog>
  )
}

export * as SessionAnchorDialog from "./dialog-session-anchor"
