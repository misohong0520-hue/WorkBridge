/*
 * integrations/ai는 공고에서 허용한 기능과 작업량을 추린다.
 * 이 파일은 기능명 주변의 제외 표현과 수량을 읽고 사람이 다시 확인할 항목을 구분한다.
 */

// ‘기능은 제외’와 ‘기능은 제외하지 마세요’의 뜻이 반대이므로 뒤따르는 부정 표현도 살핀다.
const exclusion =
  /^(?:제외(?!\s*하지\s*(?:않|마|말))|불필요|필요[가는]?\s*(?:없|하지\s*않)|미포함|없이|빼고|빼\s*주세요|포함하지\s*않)/;
const connector = /^(?:(?:기능|작업|항목)\s*)?(?:와|과|및|하고|랑|이랑|[,·/])\s*/;
const featureSuffix = /^[은는을를이가]?\s*(?:(?:기능|작업|항목)\s*[은는을를이가]?\s*)?(?::\s*)?/;
// 앞 기능과 조사만 담을 만큼 읽어 수량이 반복될 때마다 전체 문장을 다시 검사하지 않는다.
const PREVIOUS_FEATURE_CONTEXT = 64;

// ‘3~5개’에서 마지막 5만 읽거나 ‘개월’을 ‘개’로 잘라서 자동 확정하지 않도록 한 번에 읽는다.
const amount =
  /([+-]?\d[\d,.]*(?:\s*[-~–—]\s*\d[\d,.]*)?)\s*(?:개\s*)?(지점|화면|페이지|종|건|개월|개|시간|일)/;
const afterName = new RegExp('^' + amount.source);
const beforeName = new RegExp(
  /(?<!\d[,.]?)/.source + amount.source + /(?:에서|에|의|별|용)?\s*$/.source,
);

/** ‘로그인과 결제는 제외’에서 연결된 기능만 따라간다. 다른 문장이나 ‘필요’ 같은 말이 나오면 멈춘다. */
export function isExcluded(pattern: RegExp, text: string, featureAtStart: RegExp) {
  return Array.from(text.matchAll(new RegExp(pattern, 'gi'))).some((match) => {
    let rest = text.slice(match.index + match[0].length).trimStart();
    // 연결어 뒤에 실제 기능명이 있을 때만 그 뒤의 제외 조건을 앞 항목에도 적용한다.
    for (let count = 0; count < 16 && connector.test(rest); count++) {
      const next = rest.replace(connector, '');
      const label = featureAtStart.exec(next);
      if (!label) break;
      rest = next.slice(label[0].length).trimStart();
    }
    return exclusion.test(rest.replace(featureSuffix, ''));
  });
}

/** 숫자에 천 단위 쉼표만 허용한다. 범위 밖의 수와 소수는 임의로 반올림하지 않는다. */
function readQuantity(match: RegExpExecArray) {
  const [, number, unit] = match;
  const quantity = Number(number.replaceAll(',', ''));
  if (unit === '개월' || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(number) || quantity < 1 || quantity > 1000)
    return null;
  return { quantity, unit };
}

/** 한 줄에서 기능명 앞뒤의 수량을 찾는다. ‘예약 3건 결제 2건’의 3건을 결제에 중복 사용하지 않는다. */
function* quantityMatches(pattern: RegExp, text: string, previousFeature: RegExp) {
  for (const match of text.matchAll(new RegExp(pattern, 'gi'))) {
    const prefix = text.slice(0, match.index);
    const suffix = text
      .slice(match.index + match[0].length)
      .trimStart()
      .replace(featureSuffix, '');
    const before = beforeName.exec(prefix);
    const after = afterName.exec(suffix);
    if (before) {
      const start = Math.max(0, before.index - PREVIOUS_FEATURE_CONTEXT);
      if (!previousFeature.test(prefix.slice(start, before.index))) yield before;
    }
    if (after) yield after;
  }
}

/** ‘예약 2지점’과 ‘2개 지점에 예약’을 모두 읽는다. ‘2개 지점에 예약 5건’처럼 단위가 다르면 직접 확인한다. */
export function findQuantity(pattern: RegExp, texts: string[], previousFeature: RegExp) {
  let found;
  for (const text of texts) {
    for (const quantity of quantityMatches(pattern, text, previousFeature)) {
      const current = readQuantity(quantity);
      if (!current || (found && (found.quantity !== current.quantity || found.unit !== current.unit)))
        return null;
      found = current;
    }
  }
  return found;
}
