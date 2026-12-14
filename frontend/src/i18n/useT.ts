import { useStore } from '../store/useStore';
import { t as translate, type LangCode } from './locales';
import { TEMPORAL_EN, TEMPORAL_RU } from './temporalStrings';
import { LANG_EXTRA } from './locales-extra';

export function useT() {
  const lang = useStore((s) => s.appearance.language) as LangCode;
  return (key: string) => {
    const code = (lang || 'en') as LangCode;
    const pack = LANG_EXTRA[code];
    if (pack?.[key]) return pack[key];
    if (code === 'en') {
      return translate('en', key) || TEMPORAL_EN[key] || key;
    }
    const own = translate(code, key);
    if (own && own !== key) return own;
    if (code === 'ru') return TEMPORAL_RU[key] || key;
    const ru = translate('ru', key);
    if (ru && ru !== key) return ru;
    return TEMPORAL_RU[key] || key;
  };
}

export function useLang() {
  return useStore((s) => s.appearance.language) as LangCode;
}
