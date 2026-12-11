import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import type { ValidationResult } from '../../store/gbfs-validator-reducer';
import { distinctFiles, type GbfsFile } from './errorGrouping';

/** The languages a result's files come in, sorted. */
export function reportLanguages(files: GbfsFile[]): string[] {
  return Array.from(
    new Set(files.map((f) => f.language).filter((l): l is string => l != null)),
  ).sort();
}

/**
 * The language the report shows: the one in the URL, else the page's
 * language, then English, then whatever the feed has first. '' when the
 * files are not per language (GBFS v3).
 */
export function pickReportLanguage(
  languages: string[],
  urlLanguage: string,
  locale: string,
): string {
  if (languages.includes(urlLanguage)) return urlLanguage;
  return (
    languages.find((l) => l.toLowerCase().startsWith(locale)) ??
    languages.find((l) => l.toLowerCase().startsWith('en')) ??
    languages[0] ??
    ''
  );
}

/** Whether `file` is part of the report in `language`. */
export function isInLanguage(file: GbfsFile, language: string): boolean {
  return file.language == null || language === '' || file.language === language;
}

/**
 * The report's language (see pickReportLanguage). The map loads the same
 * language, so the records errors point at are the ones it draws.
 */
export function useReportLanguage(
  validationResult: ValidationResult | null | undefined,
): { languages: string[]; selectedLanguage: string } {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const urlLanguage = searchParams.get('lang') ?? '';
  const languages = useMemo(
    () =>
      reportLanguages(distinctFiles(validationResult?.summary?.files ?? [])),
    [validationResult],
  );
  return {
    languages,
    selectedLanguage: pickReportLanguage(languages, urlLanguage, locale),
  };
}
