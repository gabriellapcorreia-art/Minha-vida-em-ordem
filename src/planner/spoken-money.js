import { normalize } from '../domain.js';

const belowTwenty = ['zero','um','dois','tres','quatro','cinco','seis','sete','oito','nove','dez','onze','doze',
  'treze','quatorze','quinze','dezesseis','dezessete','dezoito','dezenove'];
const tens = ['', '', 'vinte','trinta','quarenta','cinquenta','sessenta','setenta','oitenta','noventa'];
const hundreds = ['', 'cento','duzentos','trezentos','quatrocentos','quinhentos','seiscentos','setecentos','oitocentos','novecentos'];

function underThousand(words) {
  let phrase = normalize(words).replace(/\bcatorze\b/g,'quatorze').replace(/\buma\b/g,'um').replace(/\bduas\b/g,'dois');
  if (phrase === 'cem') return 100;
  const [first,...rest] = phrase.split(' e ');
  const hundred = hundreds.indexOf(first);
  if (hundred > 0) {
    if (!rest.length) return hundred === 1 ? undefined : hundred * 100;
    phrase = rest.join(' e ');
  }
  const below = belowTwenty.indexOf(phrase);
  if (below >= 0) return (hundred > 0 ? hundred * 100 : 0) + below;
  const [decade,unit,...extra] = phrase.split(' e ');
  const decimal = tens.indexOf(decade);
  const single = unit ? belowTwenty.indexOf(unit) : 0;
  if (decimal < 2 || extra.length || single < 0 || single > 9 || unit && single === 0) return undefined;
  return (hundred > 0 ? hundred * 100 : 0) + decimal * 10 + single;
}

function integerWords(words) {
  const phrase = normalize(words);
  const match = /^(?:(.+) )?mil(?: (?:e )?(.+))?$/.exec(phrase);
  if (!match) return underThousand(phrase);
  const thousands = match[1] ? underThousand(match[1]) : 1;
  const remainder = match[2] ? underThousand(match[2]) : 0;
  if (!thousands || remainder === undefined || match[2] && remainder === 0) return undefined;
  return thousands * 1000 + remainder;
}

export function normalizeSpokenMoney(command) {
  const match = /^(gastei|paguei|recebi)\s+([\p{L} ]+?)\s+(?:real|reais)(?:\s+e\s+([\p{L} ]+?)\s+centavos?)?\s+((?:em|no|na|com|de|por)\s+.+)$/iu.exec(command);
  if (!match) return command;
  const value = integerWords(match[2]);
  const cents = match[3] ? integerWords(match[3]) : 0;
  if (value === undefined || cents === undefined || cents >= 100 || match[3] && /\bmil\b/i.test(match[3])) return command;
  return match[1] + ' ' + value + ',' + String(cents).padStart(2,'0') + ' reais ' + match[4];
}
