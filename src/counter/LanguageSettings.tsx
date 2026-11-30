/**
 * The two language pickers. They are separate: changing the screen language
 * never changes what the owner is understood to be speaking.
 */
import { useSyncExternalStore } from 'react'
import { languageName, t } from '../i18n'
import { setShopLang, setUiLang, shopLang, subscribe, uiLang } from '../settings/language'
import { LANG_CODES, type LangCode } from '../shared/languages'

function Picker({
  label,
  value,
  disabled = false,
  onChange,
}: {
  label: string
  value: LangCode
  disabled?: boolean
  onChange: (lang: LangCode) => void
}) {
  return (
    <label>
      {label}
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const lang = LANG_CODES.find((code) => code === event.target.value)
          if (lang) onChange(lang)
        }}
      >
        {LANG_CODES.map((lang) => (
          // Each in its own script, so that a wrong choice can be undone.
          <option key={lang} value={lang} lang={lang}>
            {languageName(lang)}
          </option>
        ))}
      </select>
    </label>
  )
}

interface Props {
  /** True while something spoken or typed has not been parsed yet. */
  speechLocked: boolean
}

export function LanguageSettings({ speechLocked }: Props) {
  const speech = useSyncExternalStore(subscribe, shopLang)

  return (
    <div className="languages">
      <Picker label={t('language.ui')} value={uiLang()} onChange={setUiLang} />
      <Picker
        label={t('language.shop')}
        value={speech}
        disabled={speechLocked}
        onChange={setShopLang}
      />
    </div>
  )
}
