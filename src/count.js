// A mesma normalização é usada nas palavras solicitadas e nas linhas recebidas.
export const normalize = (text) => text.normalize('NFKC').toLocaleLowerCase('pt-BR');
export const tokenize = (text) => normalize(text).match(/[\p{L}\p{M}\p{N}_]+/gu) ?? [];

export function keywordsFrom(input) {
  if (typeof input !== 'string') {
    throw new Error('Informe as palavras separadas por vírgula.');
  }
  const words = [
    ...new Set(
      input
        .split(',')
        .map((word) => normalize(word.trim()))
        .filter(Boolean),
    ),
  ];
  if (!words.length || words.length > 50) {
    throw new Error('Informe de 1 a 50 palavras diferentes.');
  }
  if (
    words.some(
      (word) => word.length > 80 || tokenize(word).length !== 1 || tokenize(word)[0] !== word,
    )
  ) {
    throw new Error('Use palavras inteiras, sem espaços ou pontuação (até 80 caracteres cada).');
  }
  return words;
}

export function countWords(line, keywords) {
  const counts = Object.fromEntries(keywords.map((word) => [word, 0]));
  for (const token of tokenize(line)) {
    if (Object.hasOwn(counts, token)) {
      counts[token]++;
    }
  }
  return counts;
}
