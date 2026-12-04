// packages/app/src/components/settings-v2/voice.tsx
//
// Voice mode settings — new tab in the settings dialog (v2 design). Three
// sections like the rest of the app: normal listening/speaking settings,
// advanced engine choice, and developer references.

import { Component, createMemo } from "solid-js"
import { SelectV2 } from "@diveeoi/ui/v2/select-v2"
import { Switch } from "@diveeoi/ui/v2/switch-v2"
import { useLanguage } from "@/context/language"
import { useSettings } from "@/context/settings"
import { SettingsListV2 } from "./parts/list"
import { SettingsRowV2 } from "./parts/row"
import "./settings-v2.css"

type LangOption = { value: "auto" | "en" | "ar"; label: string }
type EngineOption = { value: "whisper" | "local" | "cloud"; label: string }
type SpeedOption = { value: string; label: string }

export const SettingsVoiceV2: Component = () => {
  const language = useLanguage()
  const settings = useSettings()

  const langOptions: LangOption[] = [
    { value: "auto", label: language.t("settings.voice.listening.title") + " — Auto (AR + EN)" },
    { value: "en", label: "English" },
    { value: "ar", label: "العربية (Arabic)" },
  ]
  const engineOptions: EngineOption[] = [
    { value: "whisper", label: "Whisper — accurate finals (recommended)" },
    { value: "local", label: "On-device vosk — lightest" },
    { value: "cloud", label: "Cloud API — OpenAI-compatible" },
  ]
  const speedOptions: SpeedOption[] = [
    { value: "0.8", label: "0.8× — slow" },
    { value: "0.9", label: "0.9×" },
    { value: "1", label: "1× — normal" },
    { value: "1.05", label: "1.05×" },
    { value: "1.2", label: "1.2× — fast" },
    { value: "1.5", label: "1.5× — fastest" },
  ]
  const currentSpeed = createMemo(
    () => speedOptions.find((o) => Number(o.value) === settings.voice.ttsSpeed()) ?? speedOptions[2],
  )

  return (
    <div>
      <h2 class="settings-v2-tab-title">{language.t("settings.tab.voice")}</h2>

      <h3 class="settings-v2-section-title">Listening</h3>
      <SettingsListV2>
        <SettingsRowV2
          title={language.t("settings.voice.listening.title")}
          description={language.t("settings.voice.listening.desc")}
        >
          <SelectV2
            appearance="inline"
            data-action="settings-voice-lang"
            options={langOptions}
            current={langOptions.find((o) => o.value === settings.voice.sttLang())}
            value={(o) => o.value}
            label={(o) => o.label}
            onSelect={(option) => option && settings.voice.setSttLang(option.value)}
            placement="bottom-end"
            gutter={6}
          />
        </SettingsRowV2>
        <SettingsRowV2
          title={language.t("settings.voice.liveDraft.title")}
          description={language.t("settings.voice.liveDraft.desc")}
        >
          <Switch checked={settings.voice.liveDraft()} onChange={(v) => settings.voice.setLiveDraft(v)} />
        </SettingsRowV2>
        <SettingsRowV2
          title={language.t("settings.voice.autoCorrect.title")}
          description={language.t("settings.voice.autoCorrect.desc")}
        >
          <Switch checked={settings.voice.autoCorrect()} onChange={(v) => settings.voice.setAutoCorrect(v)} />
        </SettingsRowV2>
      </SettingsListV2>

      <h3 class="settings-v2-section-title">Speaking</h3>
      <SettingsListV2>
        <SettingsRowV2
          title={language.t("settings.voice.autoSpeak.title")}
          description={language.t("settings.voice.autoSpeak.desc")}
        >
          <Switch checked={settings.voice.autoSpeak()} onChange={(v) => settings.voice.setAutoSpeak(v)} />
        </SettingsRowV2>
        <SettingsRowV2
          title={language.t("settings.voice.ttsSpeed.title")}
          description={language.t("settings.voice.ttsSpeed.desc")}
        >
          <SelectV2
            appearance="inline"
            data-action="settings-voice-speed"
            options={speedOptions}
            current={currentSpeed()}
            value={(o) => o.value}
            label={(o) => o.label}
            onSelect={(option) => option && settings.voice.setTtsSpeed(Number(option.value))}
            placement="bottom-end"
            gutter={6}
          />
        </SettingsRowV2>
      </SettingsListV2>

      <h3 class="settings-v2-section-title">Performance</h3>
      <SettingsListV2>
        <SettingsRowV2
          title={language.t("settings.voice.gpu.title")}
          description={language.t("settings.voice.gpu.desc")}
        >
          <Switch checked={settings.voice.gpu()} onChange={(v) => settings.voice.setGpu(v)} />
        </SettingsRowV2>
      </SettingsListV2>

      <h3 class="settings-v2-section-title">Advanced</h3>
      <SettingsListV2>
        <SettingsRowV2
          title={language.t("settings.voice.sttEngine.title")}
          description={language.t("settings.voice.sttEngine.desc")}
        >
          <SelectV2
            appearance="inline"
            data-action="settings-voice-engine"
            options={engineOptions}
            current={engineOptions.find((o) => o.value === settings.voice.sttEngine())}
            value={(o) => o.value}
            label={(o) => o.label}
            onSelect={(option) => option && settings.voice.setSttEngine(option.value)}
            placement="bottom-end"
            gutter={6}
          />
        </SettingsRowV2>
      </SettingsListV2>

      <h3 class="settings-v2-section-title">Developer</h3>
      <SettingsListV2>
        <SettingsRowV2
          title={language.t("settings.voice.gateway.title")}
          description={language.t("settings.voice.gateway.desc")}
        >
          <span class="text-12-regular text-text-weak">/voice/ws · :4747</span>
        </SettingsRowV2>
        <SettingsRowV2
          title={language.t("settings.voice.models.title")}
          description={language.t("settings.voice.models.desc")}
        >
          <span class="text-12-regular text-text-weak">en + ar</span>
        </SettingsRowV2>
        <SettingsRowV2
          title={language.t("settings.voice.qa.title")}
          description={language.t("settings.voice.qa.desc")}
        >
          <span class="text-12-regular text-text-weak">__voice</span>
        </SettingsRowV2>
      </SettingsListV2>
    </div>
  )
}
