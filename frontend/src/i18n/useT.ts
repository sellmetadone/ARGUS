import { useStore } from '../store/useStore';
import { t as translate, type LangCode } from './locales';
import { TEMPORAL_EN, TEMPORAL_RU } from './temporalStrings';
import { LANG_EXTRA } from './locales-extra';

export function useT() {
  const lang = useStore((s) => s.appearance.language) as LangCode;
  return (key: string) => {
    const code = lang || 'en';
    const pack = LANG_EXTRA[code];
    if (pack?.[key]) return pack[key];
    if (code === 'ru') {
      const ru = translate('ru', key);
      if (ru !== key) return ru;
    }
    const temporal = code === 'ru' ? TEMPORAL_RU : TEMPORAL_EN;
    return translate(code, key) || temporal[key] || key;
  };
}

export function useLang() {
  return useStore((s) => s.appearance.language) as LangCode;
}
