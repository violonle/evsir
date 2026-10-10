const LATIN_NUMERIC_RUN = /([A-Za-z0-9]+(?:[.,:/+-][A-Za-z0-9]+)*%?)/g;
const IS_LATIN_NUMERIC_RUN = /^[A-Za-z0-9]+(?:[.,:/+-][A-Za-z0-9]+)*%?$/;

/** Keeps Latin letters and digits at regular weight inside a heavier Chinese headline. */
export function RegularLatinNumeric({ text }: { text: string }) {
  return text.split(LATIN_NUMERIC_RUN).map((part, index) =>
    IS_LATIN_NUMERIC_RUN.test(part) ? <span key={index} className="font-normal">{part}</span> : part,
  );
}
